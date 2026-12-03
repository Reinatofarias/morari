// Coluna grega jônica desenhada em SVG (capitel com volutas, fuste canelado com leve êntase e base com toros).
// Usada como elemento de fundo da LP Comunidade Pilares.
const FLUTES = Array.from({ length: 9 }, (_, i) => i);

export function GreekColumn({ className = '', strokeOpacity = 1 }: { className?: string; strokeOpacity?: number }) {
  const top = { l: 42, r: 158 };
  const bottom = { l: 34, r: 166 };
  return (
    <svg
      viewBox="0 0 200 720"
      aria-hidden
      className={className}
      preserveAspectRatio="xMidYMax meet"
      fill="none"
      stroke="#C9A84C"
      strokeOpacity={strokeOpacity}
      strokeWidth={1.4}
    >
      <defs>
        <linearGradient id="gc-shade" x1="0" x2="1">
          <stop offset="0" stopColor="#C9A84C" stopOpacity="0.10" />
          <stop offset="0.35" stopColor="#C9A84C" stopOpacity="0.02" />
          <stop offset="1" stopColor="#C9A84C" stopOpacity="0.12" />
        </linearGradient>
      </defs>

      {/* ábaco */}
      <rect x="8" y="2" width="184" height="14" />
      {/* capitel jônico: almofada e volutas */}
      <path d="M22 16 H178 C178 30 170 40 158 44 H42 C30 40 22 30 22 16 Z" />
      <path d="M40 30 Q100 22 160 30" />
      {[
        { cx: 30, dir: 1 },
        { cx: 170, dir: -1 },
      ].map(({ cx, dir }) => (
        <g key={cx}>
          <circle cx={cx} cy={46} r={20} />
          <path
            d={`M${cx} ${46 - 14} A14 14 0 1 ${dir > 0 ? 1 : 0} ${cx + dir * 0.1} ${46 + 14} A9 9 0 1 ${dir > 0 ? 1 : 0} ${cx} ${46 - 4} A4 4 0 1 ${dir > 0 ? 1 : 0} ${cx} ${46 + 4}`}
          />
          <circle cx={cx} cy={46} r={2.5} fill="#C9A84C" fillOpacity={strokeOpacity} />
        </g>
      ))}
      {/* colarinho */}
      <rect x="40" y="66" width="120" height="8" />
      <path d="M44 74 H156" strokeOpacity={strokeOpacity * 0.6} />

      {/* fuste com êntase */}
      <path
        d={`M${top.l} 82 C${top.l - 4} 300 ${bottom.l + 1} 500 ${bottom.l} 640 H${bottom.r} C${bottom.r - 1} 500 ${top.r + 4} 300 ${top.r} 82 Z`}
        fill="url(#gc-shade)"
      />
      {FLUTES.map((i) => {
        const t = (i + 1) / (FLUTES.length + 1);
        const x1 = top.l + (top.r - top.l) * t;
        const x2 = bottom.l + (bottom.r - bottom.l) * t;
        return <path key={i} d={`M${x1} 90 L${x2} 632`} strokeOpacity={strokeOpacity * 0.45} strokeWidth={1} />;
      })}

      {/* base ática: toros e plinto */}
      <path d="M30 640 H170 C178 640 180 652 170 652 H30 C20 652 22 640 30 640 Z" />
      <path d="M36 652 H164 L160 662 H40 Z" strokeOpacity={strokeOpacity * 0.7} />
      <path d="M24 662 H176 C186 662 188 678 176 678 H24 C12 678 14 662 24 662 Z" />
      <rect x="8" y="680" width="184" height="36" />
    </svg>
  );
}
