// Configuração do adaptador OpenNext para rodar o site no Cloudflare Workers.
// Sem cache incremental em R2 por enquanto: o site não usa ISR e assim o custo fica em zero.
// Se um dia usar revalidate/ISR, trocar por r2IncrementalCache (ver docs/CLOUDFLARE.md).
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig();
