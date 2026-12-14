// Emissão e acompanhamento das cobranças no Asaas. Só roda no servidor.
// Regra: nada é emitido sem uma cobrança aprovada no OS e um clique explícito de "Emitir".
import {
  asaasState,
  createCustomer,
  createPayment,
  deletePayment,
  findCustomer,
  findPaymentByReference,
  getPayment,
  invoiceStatusFromAsaas,
  nextInvoiceStatus,
  normalizeCpfCnpj,
  type AsaasConfig,
  type AsaasPayment,
} from './asaas';
import { audit, getDb } from './db';

export const invoiceReference = (invoiceId: string) => `os-invoice:${invoiceId}`;
const patientReference = (patientId: string) => `os-patient:${patientId}`;

function requireConfig(): AsaasConfig {
  const state = asaasState();
  if (!state.ok) throw new Error(state.reason);
  return state.config;
}

/** Emite no Asaas uma cobrança já aprovada. Idempotente: repetir não cria outra. */
export async function emitInvoice(invoiceId: string, dueDate: string): Promise<AsaasPayment> {
  const config = requireConfig();
  const db = getDb();
  const { data: invoice } = await db
    .from('os_invoices')
    .select('id, patient_id, competence, status, total_cents, asaas_payment_id')
    .eq('id', invoiceId)
    .single();
  if (!invoice) throw new Error('Cobrança não encontrada.');
  if (invoice.asaas_payment_id) throw new Error('Esta cobrança já foi emitida no Asaas.');
  if (invoice.status !== 'aprovada') throw new Error('Só dá para emitir uma cobrança aprovada.');
  if (invoice.total_cents <= 0) throw new Error('Cobrança com valor zero não é emitida.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new Error('Informe o vencimento.');

  const { data: patient } = await db.from('os_patients').select('id, name, email, whatsapp, cpf_cnpj').eq('id', invoice.patient_id).single();
  const cpfCnpj = normalizeCpfCnpj(patient?.cpf_cnpj);
  if (!patient || !cpfCnpj) throw new Error('Cadastre o CPF do paciente antes de emitir (ficha do paciente → Dados).');

  // Trava: só um clique emite. Uma trava esquecida há mais de 2 minutos pode ser retomada.
  const stale = new Date(Date.now() - 2 * 60_000).toISOString();
  const { data: claimed } = await db
    .from('os_invoices')
    .update({ asaas_emitting_at: new Date().toISOString(), asaas_error: null })
    .eq('id', invoiceId)
    .is('asaas_payment_id', null)
    .or(`asaas_emitting_at.is.null,asaas_emitting_at.lt.${stale}`)
    .select('id');
  if (!claimed?.length) throw new Error('A emissão desta cobrança já está em andamento. Aguarde e atualize a página.');

  const reference = invoiceReference(invoiceId);
  try {
    // Se uma tentativa anterior criou a cobrança e caiu antes de gravar, reaproveita
    let payment = await findPaymentByReference(config, reference);
    if (!payment) {
      const customer =
        (await findCustomer(config, patientReference(patient.id))) ??
        (await createCustomer(config, {
          name: patient.name,
          cpfCnpj,
          email: patient.email,
          mobilePhone: patient.whatsapp,
          externalReference: patientReference(patient.id),
        }));
      const month = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${invoice.competence}T12:00:00Z`));
      payment = await createPayment(config, {
        customer,
        valueCents: invoice.total_cents,
        dueDate,
        description: `Atendimentos de ${month}`,
        externalReference: reference,
      });
    }
    await db
      .from('os_invoices')
      .update({
        asaas_payment_id: payment.id,
        asaas_status: payment.status,
        asaas_environment: config.environment,
        payment_link: payment.invoiceUrl ?? null,
        due_date: payment.dueDate ?? dueDate,
        status: invoiceStatusFromAsaas(payment.status) ?? 'enviada',
        sent_at: new Date().toISOString(),
        asaas_emitting_at: null,
      })
      .eq('id', invoiceId);
    await audit('matheus', 'emitiu_cobranca_asaas', 'cobranca', invoiceId, { ambiente: config.environment, valor: invoice.total_cents });
    return payment;
  } catch (error) {
    const message = (error as Error).message;
    await db.from('os_invoices').update({ asaas_emitting_at: null, asaas_error: message.slice(0, 500) }).eq('id', invoiceId);
    throw error;
  }
}

type InvoiceRow = { id: string; status: string; asaas_payment_id: string | null; asaas_environment: string | null };

function sameEnvironment(invoice: InvoiceRow, config: AsaasConfig) {
  if (invoice.asaas_environment && invoice.asaas_environment !== config.environment) {
    throw new Error(`Esta cobrança foi emitida no ${invoice.asaas_environment === 'sandbox' ? 'sandbox' : 'Asaas de produção'}, não no ambiente atual.`);
  }
}

type OsStatus = 'enviada' | 'paga' | 'vencida' | 'cancelada';

/** Aplica a situação vinda do Asaas (webhook ou consulta). Devolve se mudou algo. */
export async function applyAsaasPayment(
  invoice: InvoiceRow,
  update: { incoming: OsStatus | null; asaasStatus: string; deleted?: boolean },
  source: string,
) {
  const next = nextInvoiceStatus(invoice.status as never, update.incoming);
  const patch: Record<string, unknown> = { asaas_status: update.deleted ? 'DELETED' : update.asaasStatus };
  if (next) {
    patch.status = next;
    if (next === 'paga') patch.paid_at = new Date().toISOString();
    if (next === 'cancelada') {
      patch.cancelled_at = new Date().toISOString();
      patch.cancel_reason = update.deleted ? 'removida no Asaas' : 'estornada no Asaas';
    }
  }
  await getDb().from('os_invoices').update(patch).eq('id', invoice.id);
  if (next) await audit('sistema', `cobranca_${next}`, 'cobranca', invoice.id, { origem: source, asaas: update.asaasStatus });
  return Boolean(next);
}

/** Consulta a cobrança no Asaas e atualiza o OS (útil quando o webhook ainda não está ligado). */
export async function refreshInvoice(invoiceId: string) {
  const config = requireConfig();
  const { data: invoice } = await getDb().from('os_invoices').select('id, status, asaas_payment_id, asaas_environment').eq('id', invoiceId).single();
  if (!invoice?.asaas_payment_id) throw new Error('Esta cobrança não foi emitida no Asaas.');
  sameEnvironment(invoice, config);
  const payment = await getPayment(config, invoice.asaas_payment_id);
  return applyAsaasPayment(
    invoice,
    { incoming: invoiceStatusFromAsaas(payment.status, payment.deleted), asaasStatus: payment.status, deleted: payment.deleted },
    'consulta',
  );
}

/** Antes de cancelar no OS, remove a cobrança no Asaas (se ainda não foi paga). */
export async function cancelInAsaas(invoiceId: string) {
  const { data: invoice } = await getDb().from('os_invoices').select('id, status, asaas_payment_id, asaas_environment').eq('id', invoiceId).single();
  if (!invoice?.asaas_payment_id) return false;
  if (invoice.status === 'paga') throw new Error('Cobrança já paga: estorne pelo Asaas, se for o caso.');
  const config = requireConfig();
  sameEnvironment(invoice, config);
  await deletePayment(config, invoice.asaas_payment_id);
  await getDb().from('os_invoices').update({ asaas_status: 'DELETED' }).eq('id', invoiceId);
  return true;
}
