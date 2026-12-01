import React from 'react';

interface QuestionDiagramProps {
  diagramKey?: string | null;
}

export const QuestionDiagram: React.FC<QuestionDiagramProps> = ({ diagramKey }) => {
  if (!diagramKey) return null;

  if (diagramKey === 'incline_cylinder') {
    return (
      <figure className="my-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4">
        <svg
          viewBox="0 0 360 175"
          className="w-full max-w-sm mx-auto h-auto text-slate-800 dark:text-slate-200"
          role="img"
          aria-label="Solid cylinder rolling down a rough inclined plane at angle theta"
        >
          {/* Incline triangle */}
          <polygon
            points="40,150 320,150 320,42"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          {/* Angle arc */}
          <path d="M 92,150 A 52,52 0 0 0 88,132" fill="none" stroke="#2563EB" strokeWidth="1.8" />
          <text x="102" y="143" fontSize="13" fill="#2563EB" fontFamily="serif" fontStyle="italic">
            θ = 30°
          </text>
          {/* Rolling solid cylinder */}
          <g transform="translate(198, 66) rotate(-21)">
            <circle cx="0" cy="0" r="24" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="2.2" />
            <circle cx="0" cy="0" r="2.5" fill="currentColor" />
            <line x1="0" y1="0" x2="22" y2="-8" stroke="#2563EB" strokeWidth="1.6" />
            <text x="4" y="-7" fontSize="11" fill="#2563EB" fontStyle="italic">R</text>
            {/* Friction vector up incline */}
            <line x1="0" y1="24" x2="36" y2="24" stroke="#DC2626" strokeWidth="2" />
            <polygon points="36,24 29,20 29,28" fill="#DC2626" />
            <text x="16" y="40" fontSize="11" fill="#DC2626" fontStyle="italic">f_s</text>
          </g>
          {/* Gravity vector */}
          <line x1="198" y1="66" x2="198" y2="118" stroke="#16A34A" strokeWidth="1.8" strokeDasharray="4 2" />
          <polygon points="198,120 194,112 202,112" fill="#16A34A" />
          <text x="204" y="114" fontSize="12" fill="#16A34A" fontStyle="italic">Mg</text>
        </svg>
        <figcaption className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
          Schematic: Solid cylinder (M, R) rolling without slipping on rough incline θ = 30°
        </figcaption>
      </figure>
    );
  }

  if (diagramKey === 'rc_circuit') {
    return (
      <figure className="my-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4">
        <svg
          viewBox="0 0 360 150"
          className="w-full max-w-sm mx-auto h-auto text-slate-800 dark:text-slate-200"
          role="img"
          aria-label="Series RC charging circuit with battery E, resistor R, and capacitor C"
        >
          {/* Outer wires */}
          <path d="M 60,115 L 60,35 L 130,35" fill="none" stroke="currentColor" strokeWidth="2" />
          {/* Resistor zigzag */}
          <path
            d="M 130,35 L 138,25 L 148,45 L 158,25 L 168,45 L 178,25 L 188,45 L 195,35 L 295,35 L 295,62"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          <text x="148" y="18" fontSize="12" fill="currentColor">R = 5 Ω</text>
          {/* Capacitor plates */}
          <line x1="276" y1="62" x2="314" y2="62" stroke="#2563EB" strokeWidth="2.8" />
          <line x1="276" y1="74" x2="314" y2="74" stroke="#2563EB" strokeWidth="2.8" />
          <text x="242" y="96" fontSize="12" fill="#2563EB">C = 4 μF</text>
          <path d="M 295,74 L 295,115 L 185,115" fill="none" stroke="currentColor" strokeWidth="2" />
          {/* Switch */}
          <circle cx="185" cy="115" r="3" fill="currentColor" />
          <circle cx="145" cy="115" r="3" fill="currentColor" />
          <line x1="145" y1="115" x2="180" y2="100" stroke="#D97706" strokeWidth="2" />
          <text x="155" y="135" fontSize="11" fill="#D97706">Switch S</text>
          <line x1="145" y1="115" x2="60" y2="115" stroke="currentColor" strokeWidth="2" />
          {/* Battery */}
          <line x1="46" y1="68" x2="74" y2="68" stroke="currentColor" strokeWidth="2.5" />
          <line x1="53" y1="78" x2="67" y2="78" stroke="currentColor" strokeWidth="3.5" />
          <text x="16" y="77" fontSize="12" fill="currentColor">10 V</text>
        </svg>
        <figcaption className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
          Schematic: Series RC charging loop (ε = 10 V, R = 5 Ω, C = 4 μF)
        </figcaption>
      </figure>
    );
  }

  if (diagramKey === 'eccentric_cavity') {
    return (
      <figure className="my-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4">
        <svg
          viewBox="0 0 360 175"
          className="w-full max-w-sm mx-auto h-auto text-slate-800 dark:text-slate-200"
          role="img"
          aria-label="Isolated conducting sphere with an eccentric spherical cavity holding point charge +q"
        >
          {/* Outer conductor */}
          <circle cx="165" cy="88" r="66" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="2" />
          {/* Eccentric cavity */}
          <circle cx="192" cy="78" r="24" fill="#FFFFFF" className="dark:fill-slate-950" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="192" cy="78" r="3" fill="#DC2626" />
          <text x="198" y="82" fontSize="12" fill="#DC2626" fontWeight="600">+q</text>
          {/* Outer center */}
          <circle cx="165" cy="88" r="2.5" fill="#2563EB" />
          <text x="152" y="102" fontSize="11" fill="#2563EB">O</text>
          {/* Radius r to external point P */}
          <line x1="165" y1="88" x2="305" y2="88" stroke="#2563EB" strokeWidth="1.6" strokeDasharray="4 3" />
          <circle cx="305" cy="88" r="3.5" fill="#2563EB" />
          <text x="298" y="77" fontSize="12" fill="#2563EB">P (r &gt; b)</text>
          <text x="112" y="34" fontSize="11" fill="currentColor">Outer radius b</text>
        </svg>
        <figcaption className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
          Schematic: Eccentric cavity (radius a) inside isolated neutral conducting sphere (radius b)
        </figcaption>
      </figure>
    );
  }

  return null;
};
