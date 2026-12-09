# Hospedagem no Cloudflare Workers

O site e o Matheus OS saem do plano Hobby da Vercel, que não permite uso comercial, e passam a rodar no Cloudflare Workers pelo adaptador [OpenNext](https://opennext.js.org/cloudflare). É o mesmo código Next.js; só muda onde ele é publicado.

Enquanto a virada não acontece, a Vercel continua servindo o site normalmente (`vercel.json` não foi alterado).

## Arquivos

| Arquivo | Para quê |
| --- | --- |
| `wrangler.jsonc` | Configuração do worker `morari`: assets, Cloudflare Images (`IMAGES`) e logs |
| `open-next.config.ts` | Configuração do adaptador. Sem cache incremental em R2 (o site não usa ISR) |
| `.dev.vars.example` | Variáveis para rodar o worker localmente. Copie para `.dev.vars` |
| `next.config.ts` | Reescrita por domínio que abre o OS em `os.matheusmorari.com.br` |

## Comandos

```bash
npm run dev          # desenvolvimento normal do Next.js (http://localhost:3000 e http://os.localhost:3000)
npm run cf:preview   # gera o worker e roda localmente no runtime do Cloudflare (http://localhost:8787)
npm run cf:deploy    # gera e publica no Cloudflare (precisa de login: npx wrangler login)
```

O Next.js precisa ser 16.4.5 ou mais novo por exigência do adaptador. O projeto está no 16.5.1.

## Variáveis de ambiente

- Segredos (senha, chaves do Supabase e do Google) vão como **secrets** do worker: `npx wrangler secret put NOME`, ou no painel em Workers > morari > Settings > Variables and Secrets.
- Variáveis `NEXT_PUBLIC_*` são embutidas no build. Elas precisam estar definidas **no ambiente de build** (Workers Builds > Build variables), não só no worker.
- A lista completa está em `.dev.vars.example`. As variáveis de Meta e Google Ads do painel `/admin` também precisam ser copiadas da Vercel.

## Virada de domínio (fazer só depois de testar no endereço `*.workers.dev`)

1. Colocar o domínio `matheusmorari.com.br` como zona no Cloudflare (trocar os nameservers no registro do domínio).
2. Publicar com `npm run cf:deploy` e testar no endereço `morari.<conta>.workers.dev`.
3. Em Workers > morari > Settings > Domains & Routes, adicionar os domínios personalizados: `matheusmorari.com.br`, `www.matheusmorari.com.br` e `os.matheusmorari.com.br`.
4. Conferir formulários, agenda pública e login do `/admin`.
5. Só então remover o domínio do projeto na Vercel.

## Limitações conhecidas

- O adaptador ainda não roda middleware/proxy em Node.js. Por isso o subdomínio do OS é resolvido por `rewrites` no `next.config.ts`, e o login é checado em cada página.
- O build com Turbopack precisa baixar as fontes do Google Fonts. Em ambientes sem acesso à internet, use `next build --webpack` com a variável `NEXT_FONT_GOOGLE_MOCKED_RESPONSES` só para teste.
