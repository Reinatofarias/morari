import Image from 'next/image';
import { BookOpen, Users, ClipboardList, Shield } from 'lucide-react';

// Painel-capa da Comunidade Pilares (faz o papel do mockup nas LPs de produto).
const CHIPS = [
  { icon: BookOpen, label: 'Formação semanal' },
  { icon: Users, label: 'Partilha entre homens' },
  { icon: ClipboardList, label: 'Mapeamento individual' },
  { icon: Shield, label: 'Irmandade fechada' },
];

function Column({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 400" aria-hidden className={className} preserveAspectRatio="xMidYMax meet">
      <rect x="6" y="6" width="108" height="14" fill="none" stroke="#C9A84C" strokeWidth="1.2" />
      <path d="M16 20 H104 L96 36 H24 Z" fill="none" stroke="#C9A84C" strokeWidth="1.2" />
      <rect x="24" y="36" width="72" height="330" fill="none" stroke="#C9A84C" strokeWidth="1.2" />
      {[36, 48, 60, 72, 84].map((x) => (
        <line key={x} x1={x} y1="42" x2={x} y2="360" stroke="#C9A84C" strokeOpacity="0.45" strokeWidth="0.8" />
      ))}
      <path d="M24 366 H96 L104 380 H16 Z" fill="none" stroke="#C9A84C" strokeWidth="1.2" />
      <rect x="6" y="380" width="108" height="14" fill="none" stroke="#C9A84C" strokeWidth="1.2" />
    </svg>
  );
}

export function KeyArt() {
  return (
    <div className="relative mx-auto mt-12 max-w-5xl overflow-hidden rounded-2xl border border-[#C9A84C]/25 bg-[radial-gradient(ellipse_at_70%_60%,#2a2216_0%,#121212_45%,#0A0A0A_100%)] shadow-[0_50px_140px_-40px_rgba(201,168,76,0.55)]">
      <div className="grid grid-cols-1 md:grid-cols-[1.1fr_1fr]">
        {/* lado esquerdo: marca */}
        <div className="relative z-10 flex flex-col justify-center px-7 pb-4 pt-10 text-left md:px-12 md:py-14">
          <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.42em] text-[#C9A84C]">
            <span className="h-px w-8 bg-[#C9A84C]" /> Comunidade
          </p>
          <p className="mt-3 bg-[linear-gradient(110deg,#8E6F2E_0%,#C9A84C_30%,#F7E6B0_45%,#C9A84C_60%,#8E6F2E_100%)] bg-[length:250%_100%] bg-clip-text animate-[pilares-shine_7s_ease-in-out_infinite] motion-reduce:animate-none font-display text-[3.6rem] font-black leading-[0.9] tracking-tight text-transparent sm:text-7xl md:text-[5.5rem]">
            PILARES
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

        {/* lado direito: retrato entre colunas */}
        <div className="relative h-[340px] md:h-auto md:min-h-[460px]">
          <Column className="absolute bottom-0 left-[6%] h-[88%] opacity-40" />
          <Column className="absolute bottom-0 right-[6%] h-[88%] opacity-40" />
          <div className="absolute inset-x-0 bottom-0 h-[96%]">
            <Image
              src="/assets/images/Hero-nobg.png"
              alt="Dr. Matheus Morari"
              fill
              priority
              sizes="(max-width: 768px) 100vw, 480px"
              className="object-contain object-bottom drop-shadow-[0_20px_40px_rgba(0,0,0,0.8)]"
            />
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0A0A0A] to-transparent" />
        </div>
      </div>
    </div>
  );
}
