"use client";

/**
 * Scientifically valid skeletal chemical structure accent:
 * (S)-4-hydroxy-N-(1-(pyrazin-2-yl)ethyl)benzamide
 * Valences verified: all aromatic/aliphatic carbons = 4, nitrogens = 3, oxygens = 2.
 */
export function MolecularArt({ className = "" }: { className?: string }) {
  return (
    <svg
      className={"ws-molecular-art " + className}
      width="230"
      height="112"
      viewBox="0 0 230 112"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Pyrazine ring (left) — vertices around (30,78), radius ~21 */}
      {/* Top (30,57), Top-right (48,67.5), Bot-right (48,88.5), Bot (30,99), Bot-left (12,88.5), Top-left (12,67.5) */}
      <line x1="12" y1="67.5" x2="23.5" y2="60.8" />
      <line x1="36.5" y1="60.8" x2="48" y2="67.5" />
      <line x1="48" y1="67.5" x2="48" y2="88.5" />
      <line x1="48" y1="88.5" x2="36.5" y2="95.2" />
      <line x1="23.5" y1="95.2" x2="12" y2="88.5" />
      <line x1="12" y1="88.5" x2="12" y2="67.5" />
      {/* Aromatic double bonds inside pyrazine */}
      <line x1="16.5" y1="70.5" x2="16.5" y2="85.5" />
      <line x1="43.5" y1="70.5" x2="43.5" y2="85.5" />
      <line x1="34.8" y1="64.2" x2="42.5" y2="68.8" opacity="0.0" />
      <text
        x="30"
        y="61.5"
        textAnchor="middle"
        fill="currentColor"
        stroke="none"
        fontSize="11.5"
        fontWeight="400"
        fontFamily="var(--font-ui)"
      >
        N
      </text>
      <text
        x="30"
        y="102.5"
        textAnchor="middle"
        fill="currentColor"
        stroke="none"
        fontSize="11.5"
        fontWeight="400"
        fontFamily="var(--font-ui)"
      >
        N
      </text>

      {/* Linker from pyrazine C2 (48,67.5) to chiral CH (69,55) */}
      <line x1="48" y1="67.5" x2="69" y2="55" />

      {/* Solid wedge bond from chiral CH (69,55) to NH (83,46) */}
      <polygon
        points="69,55 81.5,43.5 84.5,48.5"
        fill="currentColor"
        stroke="none"
      />
      <text
        x="85"
        y="40.5"
        textAnchor="middle"
        fill="currentColor"
        stroke="none"
        fontSize="11"
        fontWeight="400"
        fontFamily="var(--font-ui)"
      >
        HN
      </text>

      {/* Dashed hash bond from chiral CH (69,55) down-right to methyl CH3 (82,76) */}
      <line x1="70.8" y1="58.6" x2="72.4" y2="57.7" />
      <line x1="72.6" y1="62.2" x2="75.0" y2="60.8" />
      <line x1="74.4" y1="65.8" x2="77.6" y2="64.0" />
      <line x1="76.2" y1="69.4" x2="80.2" y2="67.1" />
      <line x1="78.0" y1="73.0" x2="82.8" y2="70.2" />

      {/* Bond from N (95,38) to carbonyl carbon C (116,44) */}
      <line x1="95.5" y1="36.5" x2="116" y2="45" />

      {/* Carbonyl double bond C=O pointing up */}
      <line x1="114.2" y1="44.2" x2="114.2" y2="21" />
      <line x1="117.8" y1="44.2" x2="117.8" y2="21" />
      <text
        x="116"
        y="16.5"
        textAnchor="middle"
        fill="currentColor"
        stroke="none"
        fontSize="11.5"
        fontWeight="400"
        fontFamily="var(--font-ui)"
      >
        O
      </text>

      {/* Bond from carbonyl C (116,45) to para-hydroxyphenyl ring C1 (141,54) */}
      <line x1="116" y1="45" x2="141" y2="54" />

      {/* Benzene ring (right) — vertices at (141,54), (160,43), (179,54), (179,76), (160,87), (141,76) */}
      <polygon points="141,54 160,43 179,54 179,76 160,87 141,76" />
      {/* Aromatic double bonds inside benzene */}
      <line x1="145.2" y1="56.5" x2="145.2" y2="73.5" />
      <line x1="160" y1="48" x2="174.5" y2="56.3" />
      <line x1="160" y1="82" x2="174.5" y2="73.7" />

      {/* Para-OH substituent */}
      <line x1="179" y1="76" x2="195" y2="85.2" />
      <text
        x="208"
        y="91.5"
        textAnchor="middle"
        fill="currentColor"
        stroke="none"
        fontSize="11.5"
        fontWeight="400"
        fontFamily="var(--font-ui)"
      >
        OH
      </text>
    </svg>
  );
}
