import Image from 'next/image';
import { BookOpen, Users, ClipboardList, Shield } from 'lucide-react';
import { GreekColumn } from './GreekColumn';

// Painel-capa da Comunidade Pilares (faz o papel do mockup nas LPs de produto).
const CHIPS = [
  { icon: BookOpen, label: 'Formação semanal' },
  { icon: Users, label: 'Partilha entre homens' },
  { icon: ClipboardList, label: 'Mapeamento individual' },
  { icon: Shield, label: 'Irmandade fechada' },
];

export function KeyArt() {
  return (
    <div className="relative mx-auto mt-12 max-w-5xl overflow-hidden rounded-2xl border border-[#C9A84C]/25 bg-[radial-gradient(ellipse_at_70%_60%,#2a2216_0%,#121212_45%,#0A0A0A_100%)] shadow-[0_50px_140px_-40px_rgba(201,168,76,0.55)]">
      <div className="grid grid-cols-1 md:grid-cols-[1.1fr_1fr]">
        {/* lado esquerdo: marca */}
        <div className="relative z-10 flex flex-col justify-center px-7 pb-4 pt-10 text-left md:px-12 md:py-14">
          <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.42em] text-[#C9A84C]">
            <span className="h-px w-8 bg-[#C9A84C]" /> Toda semana, ao vivo
          </p>
          <p className="mt-4 font-display text-4xl font-bold leading-[1.05] text-[#F5F0EB] sm:text-5xl">
            Ferro se afia com ferro.
          </p>
          <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-white/70">
            Formação e partilha para homens que sustentam uma casa, uma família e uma empresa.
          </p>
          <ul className="mt-8 grid max-w-md grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10">
            {CHIPS.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3 bg-[#0F0F0F]/90 px-4 py-3.5 text-[13px] font-medium text-white/80">
                <Icon size={18} className="shrink-0 text-[#C9A84C]" strokeWidth={1.6} />
                {label}
              </li>
            ))}
          </ul>
        </div>

        {/* lado direito: retrato com coluna grega ao fundo */}
        <div className="relative h-[380px] overflow-hidden md:h-auto md:min-h-[480px]">
          <Image
            src="/assets/images/pilares/reflexo.jpg"
            alt="Dr. Matheus Morari de terno escuro, entre espelhos que refletem sua imagem"
            fill
            priority
            sizes="(max-width: 768px) 100vw, 480px"
            className="object-cover object-[60%_30%]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-transparent to-transparent md:bg-gradient-to-r md:from-[#121212] md:via-[#121212]/30 md:to-transparent" />
          <GreekColumn className="pointer-events-none absolute bottom-0 right-[4%] h-[92%] opacity-50" strokeOpacity={0.9} />
        </div>
      </div>
    </div>
  );
}
