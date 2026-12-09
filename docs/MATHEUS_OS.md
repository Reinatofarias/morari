# Matheus OS

Área interna do Matheus para administrar a prática: agenda, pacientes, conversas, leads e financeiro. Fica no mesmo repositório e no mesmo deploy do site, no diretório `src/app/os`, e abre na raiz de `os.matheusmorari.com.br`. No domínio principal, responde em `/os`.

Plano completo, fases e critérios de aceite: documento "Plano de ação — Matheus OS".

## Estrutura

```
src/app/os/
  layout.tsx              metadados (noindex) e fundo
  entrar/page.tsx         login (mesmo e-mail e senha do /admin)
  (painel)/layout.tsx     menu: Hoje, Conversas, Agenda, Pacientes, Leads + Configurações
  (painel)/page.tsx       Hoje: sessões do dia, quem espera resposta, o que precisa de decisão
  (painel)/*/page.tsx     demais telas
src/components/os/        menu, login e blocos de tela
src/lib/os/
  config.ts               fuso do consultório, prefixo de rotas, conversão de horários
  server.ts               requireOsSession / assertOsSession
  today.ts                leitura das sessões de hoje (só dados administrativos)
```

## Regras do código

- **Login em toda página.** No Next 16, layout e página renderizam em paralelo: um `redirect` só no layout não impede que o conteúdo da página vá na resposta. Toda página chama `requireOsSession()` e toda leitura de dados chama `assertOsSession()`.
- **Links com prefixo.** Use `osHref(base, '/caminho')`. No subdomínio o prefixo é vazio; no domínio principal é `/os`.
- **Fuso.** O consultório é America/Porto_Velho (UTC-4), configurável por `OS_TIMEZONE`. A agenda atual ainda grava horário de Brasília; a Fase 1 passa tudo para UTC.
- **Dados mínimos.** Telas e agentes recebem só o que é administrativo. Anotação clínica não fica no OS.
- **Interface calma.** Cinco itens fixos no menu, mesmos nomes em todo lugar, mensagens literais, sem contadores piscando.

## Testar localmente

```bash
cp .dev.vars.example .dev.vars   # preencha ADMIN_PASSWORD e ADMIN_SESSION_SECRET
npm run dev                      # http://os.localhost:3000 abre o OS na raiz
```

## Fases

| Fase | Situação |
| --- | --- |
| 0. Base do OS e migração para o Cloudflare | Em andamento (branch `feat/os`) |
| 1. Agenda sincronizada com o Google | A fazer |
| 2. Secretária pelo WhatsApp | A fazer |
| 3. Pacientes, sessões, videochamada e leads | A fazer |
| 4. Financeiro | A fazer |
| 5. Copiloto clínico (só estudo de viabilidade) | A fazer |
