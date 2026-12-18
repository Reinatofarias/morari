import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import Script from 'next/script';
import { FloatingWhatsAppButton } from '@/components/ui/FloatingWhatsAppButton';

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
      <FloatingWhatsAppButton />
      {/* Origo Lab (painel.origoprod.com): visitas, cliques e origem por anúncio — só nas páginas públicas */}
      <Script id="origo-lab" strategy="afterInteractive" src="https://painel.origoprod.com/t.js" />
    </>
  );
}
