import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: {
    default: 'Matheus OS',
    template: '%s · Matheus OS',
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0A0A0A',
};

export default function OsRootLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-background text-foreground font-body antialiased">{children}</div>;
}
