import type { NextConfig } from "next";

// Domínios que abrem o Matheus OS na raiz (os.matheusmorari.com.br/ → /os).
// os.localhost serve para testar no computador: http://os.localhost:3000
const OS_HOSTS = "(os\\.matheusmorari\\.com\\.br|os\\.localhost)";

const nextConfig: NextConfig = {
  // O painel antigo (/admin) foi substituído pelo Matheus OS.
  // Redirecionamento temporário (307) para poder voltar atrás sem cache preso.
  async redirects() {
    return [
      { source: "/admin", destination: "/os", permanent: false },
      { source: "/admin/:path*", destination: "/os", permanent: false },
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
