# Matheus OS

Área interna do Matheus para administrar a prática: agenda, pacientes, conversas, leads e financeiro. Fica no mesmo repositório e no mesmo deploy do site, no diretório `src/app/os`, e abre na raiz de `os.matheusmorari.com.br`. No domínio principal, responde em `/os`.

Plano completo, fases e critérios de aceite: documento "Plano de ação — Matheus OS".

## Telas

| Tela | Para quê |
| --- | --- |
| **Hoje** | Sessões do dia, quem espera resposta, pendências para decidir (aprovar mensagem, remarcar, crise, conflito de agenda). Ponto de partida do dia. |
| **Agenda** | Semana em grade: sessões, bloqueios, ocupados do Google e agenda antiga. Marcar sessão, bloquear período, sincronizar, link público. Cada sessão abre uma ficha com confirmar, realizada, falta, cancelar e remarcar. |
| **Pacientes** | Lista com próxima sessão e frequência. Ficha com histórico por mês, frequência (semanal, quinzenal, 2x ou 4x por mês, avulso), valores com vigência e "Propor horários do mês". |
| **Conversas** | Caixa do WhatsApp em duas colunas, rascunhos da secretária, ligar e desligar a secretária por conversa, aviso da janela de 24h. |
| **Leads** | Funil do CRM (mesmas etapas de `/admin`) com o botão "Transformar em paciente" na ficha do lead e aba Prospecção (roteiro × canal × taxa de resposta). |
| **Financeiro** | Fechamento do mês por paciente: prévia calculada, pendências, aprovar, enviada, recebido, cancelar para corrigir. |
| **Configurações** | Modo da secretária, número pessoal do Matheus, regras da agenda, horários de atendimento, situação das integrações. |
| **Como usar** (`/os/ajuda`) | Guia passo a passo dentro das telas reais. Textos e destaques em `src/lib/os/guide.ts`; não altera dados. |
| `/agendar` (site) | Página pública da sessão de diagnóstico. Mostra só horários livres e vira lead no CRM. |

## Estrutura

```
src/app/os/(painel)/      telas acima
src/app/os/actions.ts     ações do servidor (todas conferem o login)
src/app/api/os/           webhooks (Google, WhatsApp), cron, rotas públicas de horários e reserva
src/app/agendar/          página pública de agendamento
src/lib/os/
  time.ts availability.ts recurrence.ts finance.ts intent.ts   regras puras, com testes
  db.ts queries.ts booking.ts google.ts whatsapp.ts secretary.ts
supabase/migrations/20261210090000_create_os_schema.sql
```

## Regras do código

- **Login em toda página e em toda leitura.** No Next 16, layout e página renderizam em paralelo. Toda página chama `requireOsSession()`, toda consulta e ação chama `assertOsSession()`.
- **Horários em UTC no banco**, exibidos no fuso do consultório (America/Porto_Velho, `OS_TIMEZONE`). A agenda antiga grava horário de Brasília e é lida como tal.
- **Reserva segura.** Toda marcação passa pela função `os_book_session` (trava, revalida bloqueios, Google e agenda antiga, chave de idempotência e restrição de sobreposição no banco).
- **Secretária nunca decide o clínico.** Modo assistido por padrão. Mensagem de crise (CVV 188, SAMU 192) sai sempre e abre pendência urgente.
- **Dados mínimos.** Nada clínico no OS. A trilha de auditoria não guarda conteúdo de mensagem.

## Colocar no ar (passos manuais)

1. **Banco:** abrir o SQL Editor do Supabase e rodar `supabase/migrations/20261210090000_create_os_schema.sql` inteiro. Pode rodar de novo sem estragar nada.
2. **Variáveis** (Vercel agora; Cloudflare depois, com `wrangler secret put`):
   - `CRON_SECRET`: texto aleatório longo.
   - `OS_PUBLIC_URL`: `https://os.matheusmorari.com.br` (ou a URL do preview, para testar).
   - `OS_TIMEZONE`: opcional, padrão `America/Porto_Velho`.
   - WhatsApp, quando o número estiver na Cloud API: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`.
   - Google: as mesmas da agenda antiga (`GOOGLE_CALENDAR_ID` e credenciais).
3. **Cron a cada 5 minutos** chamando `GET /api/os/cron` com o cabeçalho `Authorization: Bearer <CRON_SECRET>`. Opções: Vercel Schedules, Cloudflare Cron Trigger, ou `pg_cron` + `pg_net` no Supabase. Ele sincroniza o Google, renova o aviso de mudanças, expira propostas e prepara lembretes.
4. **Webhook do WhatsApp** no painel da Meta: URL `https://<domínio>/api/os/whatsapp/webhook`, token de verificação = `WHATSAPP_VERIFY_TOKEN`, assinar o campo `messages`.
5. **Modelos da Meta** (categoria utilidade, pt_BR) com estes nomes: `lembrete_sessao`, `proposta_horarios`, `retomar_contato`. Textos em `src/lib/os/whatsapp.ts`.
6. **Asaas (cobrança):** rodar `supabase/migrations/20261215090000_os_asaas.sql` no Supabase. Variáveis: `ASAAS_API_KEY` (o ambiente vem do prefixo: `$aact_hmlg_` = sandbox, `$aact_prod_` = produção; chave de produção só emite no deploy de produção) e `ASAAS_WEBHOOK_TOKEN` (texto aleatório de 32+ caracteres, sem espaços). No Asaas, em Integrações → Webhooks, criar um webhook de cobranças com URL `https://www.matheusmorari.com.br/api/os/asaas/webhook` e o mesmo token. Cadastrar o CPF de cada paciente na ficha. Depois rodar `supabase/migrations/20261215100000_os_asaas_events.sql`: registra todos os eventos do webhook (cobranças, notas fiscais, transferências, pague contas, antecipações), guarda a nota fiscal na cobrança e abre pendência quando algo falha (transferência, nota, antecipação negada, chargeback).
7. Em **Configurações**, preencher o WhatsApp pessoal do Matheus e revisar horários de atendimento.

## Testar localmente

```bash
cp .dev.vars.example .dev.vars   # preencha ADMIN_EMAIL, ADMIN_PASSWORD e ADMIN_SESSION_SECRET
npm test                         # regras e migração (Postgres em memória)
npm run dev                      # http://os.localhost:3000 abre o OS na raiz
npm run cf:build && npm run cf:preview   # mesmo build que vai para o Cloudflare
```

## Fases

| Fase | Situação |
| --- | --- |
| 0. Base do OS e migração para o Cloudflare | Pronta (branch `feat/os`) |
| 1. Agenda sincronizada com o Google | Pronta no código; falta migração, cron e teste com a agenda real |
| 2. Secretária pelo WhatsApp | Pronta no código, modo assistido; falta número na Cloud API e modelos aprovados |
| 3. Pacientes, sessões, videochamada e leads | Pronta no código |
| 4. Financeiro | Fechamento, pacote de sessões, emissão no Asaas com prévia e confirmação, webhook e painel (faturado, recebido, a receber, inadimplência, por forma) |
| 5. Copiloto clínico | Só estudo de viabilidade. Nada é gravado sem validação ética e jurídica (CFP, LGPD, consentimento) |
