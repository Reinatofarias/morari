// Regras puras do CRM: temperatura do lead, funil de negócios e duplicados.
// Sem acesso ao banco, para poder testar.

export const TEMPERATURES = [
  { key: 'novo', label: 'Novo', dot: 'bg-sky-400', hint: 'Acabou de chegar, ninguém falou ainda.' },
  { key: 'curioso', label: 'Curioso', dot: 'bg-violet-400', hint: 'Respondeu ou perguntou, sem compromisso.' },
  { key: 'engajado', label: 'Engajado', dot: 'bg-emerald-400', hint: 'Conversa andando, mostrou interesse real.' },
  { key: 'decidido', label: 'Decidido', dot: 'bg-gold', hint: 'Quer começar, falta marcar ou fechar.' },
  { key: 'indeciso', label: 'Indeciso', dot: 'bg-amber-400', hint: 'Travou em valor, horário ou dúvida.' },
  { key: 'desinteressado', label: 'Desinteressado', dot: 'bg-rose-400', hint: 'Disse que não ou sumiu.' },
  { key: 'atendimento', label: 'Atendimento', dot: 'bg-cyan-400', hint: 'Virou cliente e está sendo atendido.' },
  { key: 'satisfeito', label: 'Satisfeito', dot: 'bg-lime-400', hint: 'Elogiou ou indicaria.' },
  { key: 'frustrado', label: 'Frustrado', dot: 'bg-red-500', hint: 'Reclamou: merece atenção pessoal.' },
] as const;

export type Temperature = (typeof TEMPERATURES)[number]['key'];
export const TEMPERATURE_KEYS = new Set<string>(TEMPERATURES.map((t) => t.key));

export function isTemperature(v: unknown): v is Temperature {
  return typeof v === 'string' && TEMPERATURE_KEYS.has(v);
}

/** Chance efetiva de um negócio: a do lead, se definida, senão a da etapa. */
export function chanceOf(lead: { probability?: number | null }, stage?: { probability?: number | null } | null): number | null {
  if (typeof lead.probability === 'number') return lead.probability;
  if (stage && typeof stage.probability === 'number') return stage.probability;
  return null;
}

/** Total e total ponderado (valor × chance) de uma coluna do funil. */
export function columnTotals(
  leads: { value?: number | string | null; probability?: number | null }[],
  stage?: { probability?: number | null } | null,
): { total: number; weighted: number } {
  let total = 0;
  let weighted = 0;
  for (const l of leads) {
    const v = Number(l.value ?? 0);
    if (!Number.isFinite(v) || v <= 0) continue;
    total += v;
    const c = chanceOf(l, stage);
    weighted += c === null ? 0 : (v * c) / 100;
  }
  return { total, weighted: Math.round(weighted * 100) / 100 };
}

export function digitsOnly(v: string | null | undefined): string {
  return (v ?? '').replace(/\D/g, '');
}

/** Chave de telefone que ignora +55 e o 9 extra dos celulares (11 x 10 dígitos). */
export function phoneKey(v: string | null | undefined): string | null {
  let d = digitsOnly(v);
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (d.length === 11 && d[2] === '9') d = d.slice(0, 2) + d.slice(3);
  return d.length >= 10 ? d : null;
}

export function emailKey(v: string | null | undefined): string | null {
  const e = (v ?? '').trim().toLowerCase();
  return e.includes('@') ? e : null;
}

type Dupable = { id: string; name: string; phone?: string | null; email?: string | null; created_at?: string | null };

/**
 * Agrupa contatos com o mesmo telefone ou e-mail. Grupos ligados por qualquer um dos dois
 * viram um só (union-find). O mais antigo vem primeiro: é ele que fica numa junção.
 */
export function findDuplicates<T extends Dupable>(rows: T[]): { reason: string; items: T[] }[] {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p === x) return x;
    const r = find(p);
    parent.set(x, r);
    return r;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  const byKey = new Map<string, string>();
  const reasons = new Map<string, Set<string>>();
  for (const r of rows) {
    parent.set(r.id, r.id);
  }
  for (const r of rows) {
    for (const [kind, key] of [
      ['telefone', phoneKey(r.phone)],
      ['e-mail', emailKey(r.email)],
    ] as const) {
      if (!key) continue;
      const k = `${kind}:${key}`;
      const first = byKey.get(k);
      if (first) {
        union(first, r.id);
        const root = find(first);
        reasons.set(root, (reasons.get(root) ?? new Set()).add(kind));
      } else byKey.set(k, r.id);
    }
  }
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const root = find(r.id);
    groups.set(root, [...(groups.get(root) ?? []), r]);
  }
  const out: { reason: string; items: T[] }[] = [];
  for (const [root, items] of groups) {
    if (items.length < 2) continue;
    items.sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
    const why = new Set<string>();
    for (const [r, set] of reasons) if (find(r) === root) set.forEach((s) => why.add(s));
    out.push({ reason: [...why].join(' e ') || 'telefone', items });
  }
  return out.sort((a, b) => b.items.length - a.items.length);
}
