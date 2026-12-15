import { BRAND } from '@/lib/os/brand';
import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';

// Fontes operacionais do OS: Geist (texto e títulos) e Geist Mono (horários e números).
const geist = Geist({ variable: '--font-geist', subsets: ['latin'], display: 'swap' });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: {
    default: BRAND.name,
    template: `%s · ${BRAND.name}`,
  },
  robots: { index: false, follow: false },
  applicationName: BRAND.name,
  manifest: '/os/manifest.webmanifest',
  icons: {
    icon: [{ url: '/os/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/os/apple-touch-icon.png', sizes: '180x180' }],
  },
  appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0c0d0f' },
    { media: '(prefers-color-scheme: light)', color: '#f5f5f3' },
  ],
};

// Aplica o tema salvo antes da primeira pintura (sem piscar).
// Preferência em localStorage "os-theme": "light" | "dark" | "system" (padrão).
const THEME_SCRIPT = `(function(){try{var el=document.currentScript.parentElement;var p=localStorage.getItem('os-theme')||'system';var t=p==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):p;el.setAttribute('data-theme',t);el.setAttribute('data-theme-pref',p);}catch(e){}})();`;

export default function OsRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      suppressHydrationWarning
      data-theme="dark"
      className={`os-app ${geist.variable} ${geistMono.variable} min-h-screen bg-background text-foreground font-body antialiased`}
    >
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      {children}
    </div>
  );
}
