# ADR-007: Matheus OS no mesmo repositório e hospedagem no Cloudflare

**Status**: Aceito
**Data**: 2026-12-09
**Decisores**: Renato Farias

---

## Contexto

O Matheus precisa de um sistema interno para agenda, pacientes, secretária pelo WhatsApp e financeiro. O site já tem agenda, CRM de leads e Supabase. O projeto estava no plano Hobby da Vercel, que só permite uso pessoal e não comercial.

## Decisão

1. **O Matheus OS é um diretório do site** (`src/app/os`), não um app separado. Mesmo banco, mesmo deploy, mesmo login.
2. **O OS abre em `os.matheusmorari.com.br`** por uma reescrita por domínio no `next.config.ts` (não por middleware, que o adaptador do Cloudflare ainda não roda em Node.js).
3. **Hospedagem no Cloudflare Workers** com o adaptador OpenNext, no plano gratuito. Exige Next.js 16.4.5 ou mais novo; o projeto foi para o 16.5.1.
4. **Fuso do consultório: America/Porto_Velho**, configurável por `OS_TIMEZONE`. Horários novos passam a ser gravados em UTC a partir da Fase 1.
5. **Login checado em cada página** do OS, porque no Next 16 layout e página renderizam em paralelo.

## Consequências

- Custo fixo de hospedagem zero, com Cloudflare Images para otimizar imagens.
- A virada de domínio é um passo manual, documentado em `docs/CLOUDFLARE.md`.
- Enquanto a virada não acontece, a Vercel continua servindo o site.
