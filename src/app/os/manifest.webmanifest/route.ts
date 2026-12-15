import { BRAND } from '@/lib/os/brand';

// Manifesto do app instalável. Gerado aqui para seguir a marca (white label).
export function GET() {
  const manifest = {
  "id": "/os",
  "name": BRAND.name,
  "short_name": BRAND.name,
  "description": `Agenda, pacientes, financeiro e conversas de ${BRAND.professional}.`,
  "lang": "pt-BR",
  "start_url": "/os?origem=app",
  "scope": "/os",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#0A0A0A",
  "theme_color": "#0c0d0f",
  "icons": [
    {
      "src": "/os/icon-192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/os/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/os/icon-maskable-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ],
  "shortcuts": [
    {
      "name": "Hoje",
      "url": "/os",
      "icons": [
        {
          "src": "/os/icon-192.png",
          "sizes": "192x192"
        }
      ]
    },
    {
      "name": "Agenda",
      "url": "/os/agenda",
      "icons": [
        {
          "src": "/os/icon-192.png",
          "sizes": "192x192"
        }
      ]
    },
    {
      "name": "Conversas",
      "url": "/os/conversas",
      "icons": [
        {
          "src": "/os/icon-192.png",
          "sizes": "192x192"
        }
      ]
    }
  ]
};
  return new Response(JSON.stringify(manifest), {
    headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
}
