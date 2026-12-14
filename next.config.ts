import type { NextConfig } from "next";

// Domínios que abrem o Matheus OS na raiz (os.matheusmorari.com.br/ → /os).
// os.localhost serve para testar no computador: http://os.localhost:3000
const OS_HOSTS = "(os\\.matheusmorari\\.com\\.br|os\\.localhost)";

const nextConfig: NextConfig = {
  // A entrada do painel antigo (/admin) abre o Matheus OS. As telas internas do
  // painel antigo (Meta, performance, Google) continuam no ar; o CRM foi para o OS.
  // Redirecionamento temporário (307) para poder voltar atrás sem cache preso.
  async redirects() {
    return [
      { source: "/admin", destination: "/os", permanent: false },
      { source: "/admin/login", destination: "/os/entrar", permanent: false },
      // O CRM antigo foi incorporado ao OS (Leads).
      { source: "/admin/crm", destination: "/os/leads", permanent: false },
      { source: "/admin/crm/importar", destination: "/os/leads/importar", permanent: false },
      { source: "/admin/crm/etapas", destination: "/os/leads/etapas", permanent: false },
      { source: "/admin/crm/leads", destination: "/os/leads/lista", permanent: false },
      { source: "/admin/crm/leads/:id", destination: "/os/leads/:id", permanent: false },
      { source: "/admin/crm/:path*", destination: "/os/leads", permanent: false },
    ];
  },
  // Service worker do app do OS (notificações): sempre a versão mais nova, e pode
  // controlar /os inteiro (não só /os/...).
  async headers() {
    return [
      {
        source: "/os/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      { source: "/os/manifest.webmanifest", headers: [{ key: "Content-Type", value: "application/manifest+json" }] },
    ];
  },
  async rewrites() {
    return {
      // Antes de arquivos e páginas: no subdomínio do OS, toda rota vira /os/...
      // Ficam de fora os arquivos do Next, a API e o que já começa com /os.
      // Feito aqui (e não em proxy/middleware) porque o adaptador do Cloudflare
      // ainda não roda middleware em Node.js.
      beforeFiles: [
        {
          source: "/:path((?!_next/|api/|os(?:/|$)|favicon\\.ico|icon\\.png|robots\\.txt).*)",
          has: [{ type: "host", value: OS_HOSTS }],
          destination: "/os/:path",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
