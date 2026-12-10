import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { PublicBooking } from '@/components/os/PublicBooking';
import { CRP } from '@/lib/constants';

export const metadata: Metadata = {
  title: 'Agendar sessão de diagnóstico | Matheus Morari',
  description: 'Escolha um horário livre para a sua sessão de diagnóstico com Matheus Morari.',
};

export default function AgendarPage() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <Image src="/assets/images/Hero.jpeg" alt="" fill priority sizes="100vw" className="object-cover object-[62%_center] opacity-40" />
      <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--color-background)_0%,rgba(10,10,10,0.92)_55%,rgba(10,10,10,0.6)_100%)]" />
      <main className="relative z-10 mx-auto grid min-h-screen w-full max-w-5xl items-center gap-10 px-6 py-16 lg:grid-cols-2">
        <div>
          <Link href="/">
            <Image src="/assets/branding/Logo Horizontal-nobg.png" alt="Matheus Morari" width={200} height={75} className="h-14 w-auto object-contain" />
          </Link>
          <h1 className="mt-8 font-display text-4xl leading-tight text-ice sm:text-5xl">
            Sessão de <span className="text-gradient-gold">diagnóstico</span>
          </h1>
          <p className="mt-4 max-w-md text-muted-light">
            Escolha um horário livre. A sessão é online e dura cerca de 50 minutos. Você recebe a confirmação e o link pelo WhatsApp.
          </p>
          <p className="mt-6 text-xs text-muted">Psicólogo · {CRP}</p>
        </div>
        <PublicBooking />
      </main>
    </div>
  );
}
