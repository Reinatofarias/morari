// Coluna desenhada em SVG com uma trinca que se abre quando a seção entra na tela.
// Sem JavaScript: usa animation-timeline: view() onde há suporte; nos demais navegadores a trinca aparece parada.
const FLUTES = [62, 80, 98, 116, 134, 152, 170];

export function PillarCrack() {
  return (
    <figure className="mx-auto w-full max-w-[300px]">
      <svg viewBox="0 0 240 560" role="img" aria-label="Coluna de pedra com uma trinca subindo pelo meio" className="h-auto w-full">
        <defs>
          <linearGradient id="pc-stone" x1="0" x2="1">
            <stop offset="0" stopColor="#151515" />
            <stop offset="0.45" stopColor="#2E2B26" />
            <stop offset="1" stopColor="#121212" />
          </linearGradient>
          <linearGradient id="pc-glow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#E7C873" />
            <stop offset="1" stopColor="#C9A84C" />
          </linearGradient>
        </defs>
        <style>{`
          .pc-crack{stroke-dasharray:1;stroke-dashoffset:1}
          @supports (animation-timeline: view()){
            .pc-crack{animation:pc-open linear both;animation-timeline:view();animation-range:entry 30% cover 55%}
          }
          @supports not (animation-timeline: view()){.pc-crack{stroke-dashoffset:0}}
          @media (prefers-reduced-motion: reduce){.pc-crack{animation:none;stroke-dashoffset:0}}
          @keyframes pc-open{to{stroke-dashoffset:0}}
        `}</style>

        {/* sombra no chão */}
        <ellipse cx="120" cy="545" rx="110" ry="9" fill="#000" opacity="0.6" />

        {/* capitel */}
        <rect x="22" y="14" width="196" height="22" fill="url(#pc-stone)" stroke="#C9A84C" strokeWidth="1.5" />
        <path d="M40 36 H200 L186 62 H54 Z" fill="url(#pc-stone)" stroke="#C9A84C" strokeWidth="1.5" />

        {/* fuste */}
        <rect x="54" y="62" width="132" height="426" fill="url(#pc-stone)" stroke="#C9A84C" strokeWidth="1.5" />
        {FLUTES.map((x) => (
          <line key={x} x1={x} y1="70" x2={x} y2="480" stroke="#C9A84C" strokeOpacity="0.28" strokeWidth="1" />
        ))}
        <rect x="54" y="62" width="34" height="426" fill="#F5F0EB" opacity="0.035" />

        {/* base */}
        <path d="M54 488 H186 L200 512 H40 Z" fill="url(#pc-stone)" stroke="#C9A84C" strokeWidth="1.5" />
        <rect x="22" y="512" width="196" height="24" fill="url(#pc-stone)" stroke="#C9A84C" strokeWidth="1.5" />

        {/* trinca */}
        <path
          className="pc-crack"
          pathLength={1}
          d="M128 488 L121 452 L133 418 L117 381 L126 349 L110 318 L124 284 L113 251 L129 222 L118 190 L127 166 M117 381 L98 366 L92 342 M124 284 L146 266 L151 241"
          fill="none"
          stroke="url(#pc-glow)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <figcaption className="mt-4 text-center font-display text-lg italic text-white/55">
        Por fora, tudo em ordem. Por dentro, a trinca já começou.
      </figcaption>
    </figure>
  );
}
