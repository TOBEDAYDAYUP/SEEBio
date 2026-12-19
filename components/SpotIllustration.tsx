// Small editorial illustrations. Keep the silhouettes readable at 72px.
const ink = "currentColor";
const paper = "var(--surface)";
const mint = "color-mix(in srgb, var(--accent-mark) 21%, var(--surface))";
const green = "var(--accent-mark)";
const amber = "#f5b449";
const white = "#fff";

function Capsule({ transform }: { transform: string }) {
  return (
    <g transform={transform}>
      <rect x="-14" y="-33" width="28" height="66" rx="14" fill={paper} />
      <path d="M-14 0v-19a14 14 0 0 1 28 0V0Z" fill={green} />
      <path
        d="M-8 -11v-7q0-7 7-9"
        stroke={white}
        opacity=".8"
        strokeWidth="2.6"
      />
      <path d="M-8 6v12q0 7 7 9" stroke={green} opacity=".4" strokeWidth="3" />
    </g>
  );
}

function Candle({
  x,
  y,
  h,
  down = false,
}: {
  x: number;
  y: number;
  h: number;
  down?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d={`M0 -5V${h + 5}`} />
      <rect x="-3" width="6" height={h} rx="1" fill={down ? amber : green} />
    </g>
  );
}

function Coin({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-16 0v6a16 5 0 0 0 32 0V0" fill={amber} />
      <ellipse rx="16" ry="5" fill="#ffe4a3" />
      <path d="M7 5v4m4-5v4" strokeWidth="1.3" />
    </g>
  );
}

function Flask({ x, level }: { x: number; level: number }) {
  const halfWidth = 18 - level;
  return (
    <g transform={`translate(${x} 0)`}>
      <path d="M-8 28v17l-14 25q-4 8 5 8h34q9 0 5-8L8 45V28" fill={paper} />
      <path
        d={`M${-halfWidth} ${73 - level * 1.8}q3-3 ${halfWidth} 0t${halfWidth} 0L18 71q1 3-2 3h-32q-3 0-2-3Z`}
        stroke="none"
        fill={level > 8 ? green : amber}
      />
      <rect x="-11" y="22" width="22" height="6" rx="3" fill={mint} />
      <path d="M-8 45h6m-10 7h6m-10 7h6" strokeWidth="1.6" />
      <circle cx="6" cy="67" r="2" stroke="none" fill={white} />
    </g>
  );
}

const artwork = {
  market: () => (
    <>
      <path d="M46 79h43M57 68l-3 11h27l-3-11" fill={mint} />
      <rect x="19" y="15" width="96" height="54" rx="6" fill={paper} />
      <path
        d="M28 29h78M28 42h78M28 55h78"
        stroke={green}
        strokeDasharray="2 4"
        opacity=".32"
        strokeWidth="1.3"
      />
      <Candle x={34} y={46} h={9} />
      <Candle x={46} y={36} h={11} />
      <Candle x={58} y={39} h={10} down />
      <Candle x={70} y={32} h={12} />
      <Candle x={82} y={25} h={9} />
      <g transform="translate(104 57) rotate(31)">
        <path
          d="M-12-26Q-12-11 0 0T12 26M12-26Q12-11 0 0T-12 26"
          stroke={paper}
          strokeWidth="9"
        />
        <path
          d="M-12-23h24m-22 7h20M-7-8H7M-7 8H7m-17 8h20m-22 7h24"
          stroke={ink}
          strokeWidth="1.7"
        />
        <path d="M-12-26Q-12-11 0 0T12 26" stroke={green} strokeWidth="5" />
        <path d="M12-26Q12-11 0 0T-12 26" stroke={ink} strokeWidth="4" />
      </g>
    </>
  ),
  drug: () => (
    <>
      <path
        d="M23 34l15-9 15 9v17l-15 9-15-9zM38 25V12m15 22 14-8M28 37v11m10 6 9-5"
        fill={mint}
      />
      <circle cx="38" cy="12" r="4" fill={amber} />
      <circle cx="67" cy="26" r="4" fill={green} />
      <Capsule transform="translate(72 48) rotate(41)" />
      <g transform="translate(100 69) rotate(-14)">
        <rect x="-16" y="-4" width="32" height="15" rx="7" fill={mint} />
        <ellipse rx="16" ry="8" cy="-3" fill={paper} />
        <path d="M-5-10 5 4" />
      </g>
    </>
  ),
  trials: () => (
    <>
      <g transform="rotate(-8 57 47)">
        <rect x="29" y="15" width="56" height="65" rx="5" fill={mint} />
        <rect
          x="34"
          y="20"
          width="46"
          height="55"
          rx="2"
          fill={paper}
          strokeWidth="1.4"
        />
        <path d="M45 22v-8h6a6 6 0 0 1 12 0h6v8z" fill={green} />
        {[32, 46, 60].map((y) => (
          <g key={y} transform={`translate(41 ${y})`}>
            <path d="m0 3 3 3 6-7" stroke={green} strokeWidth="3" />
            <path d="M15 2h16m-16 5h10" strokeWidth="1.6" />
          </g>
        ))}
      </g>
      <path d="M84 36v7l-5 6v26q0 5 5 5h18q5 0 5-5V49l-5-6v-7" fill={paper} />
      <rect x="81" y="30" width="24" height="8" rx="2" fill={amber} />
      <path d="M79 53h28v20H79z" fill={mint} />
      <path d="M93 58v10m-5-5h10" stroke={green} strokeWidth="4" />
    </>
  ),
  disease: () => (
    <>
      <path
        d="M70 28C108 27 110 74 74 76H56V66H74C94 65 98 38 70 38Z"
        fill={green}
      />
      <g transform="translate(61 33) rotate(33)">
        <path d="M-5-23H5v14h-10z" fill={paper} />
        <rect x="-9" y="-25" width="18" height="5" rx="2" fill={green} />
        <rect x="-10" y="-14" width="20" height="30" rx="3" fill={paper} />
        <path d="M-10 8H10v7H-10Z" fill={mint} />
        <path d="M-5 16H5v8H-5z" fill={amber} />
      </g>
      <path d="M29 58h39v5H29zM46 64v10" fill={paper} />
      <circle cx="74" cy="34" r="8" fill={mint} />
      <circle cx="74" cy="34" r="3" fill={ink} />
      <path d="M30 82q1-9 9-9h53q7 0 9 9Z" fill={paper} />
      <circle cx="95" cy="19" r="7" fill={mint} stroke={green} />
      <circle cx="96" cy="18" r="2" fill={green} stroke="none" />
      <circle cx="108" cy="29" r="3" fill={amber} />
    </>
  ),
  compare: () => (
    <>
      <Flask x={40} level={6} />
      <Flask x={96} level={12} />
      <path d="M56 36h24l-5-5m5 15H56l5 5" />
      <circle cx="92" cy="13" r="3" fill={green} />
      <circle cx="104" cy="8" r="2" fill={mint} />
    </>
  ),

  milestones: () => (
    <>
      <rect x="23" y="18" width="80" height="60" rx="7" fill={paper} />
      <path d="M23 35V25q0-7 7-7h66q7 0 7 7v10z" fill={green} />
      {[39, 63, 87].map((x) => (
        <rect
          key={x}
          x={x - 3}
          y="11"
          width="6"
          height="15"
          rx="3"
          fill={paper}
        />
      ))}
      {[34, 49, 64].map((x) => (
        <g key={x} fill={mint}>
          <rect x={x} y="44" width="7" height="7" rx="1" />
          <rect x={x} y="60" width="7" height="7" rx="1" />
        </g>
      ))}
      <circle cx="97" cy="64" r="19" fill={paper} />
      <circle cx="97" cy="64" r="15" fill={mint} stroke="none" />
      <path d="M97 52v12l8 5" strokeWidth="3" />
      <circle cx="97" cy="64" r="3" fill={amber} />
    </>
  ),
  valuation: () => (
    <>
      <path
        d="M28 19V73h85M29 60h73M29 43h73M29 26h73"
        strokeDasharray="2 5"
        opacity=".36"
        strokeWidth="1"
      />
      <path
        d="M29 73V60C52 59 53 31 72 25Q85 20 92 21V73Z"
        fill={mint}
        stroke="none"
      />
      <path
        d="M29 60C52 59 53 31 72 25Q85 20 92 21"
        stroke={green}
        strokeWidth="3"
      />
      <path d="M92 21Q98 48 112 54" strokeDasharray="3 5" strokeWidth="2.5" />
      <circle cx="92" cy="21" r="4" fill={amber} />
      <path d="M28 15V73h86" />
      <Coin x={73} y={69} />
      <Coin x={73} y={61} />
      <Coin x={73} y={53} />
      <Capsule transform="translate(42 66) rotate(45) scale(.6)" />
    </>
  ),
  watchlist: () => (
    <>
      <g transform="translate(58 42) rotate(-48)">
        <path d="M-4 27H4V44H-4z" fill={mint} />
        <rect x="-7" y="37" width="14" height="32" rx="5" fill={green} />
        <path d="M-7 44H7" />
      </g>
      <circle cx="58" cy="42" r="32" fill={mint} />
      <circle cx="58" cy="42" r="26" fill={paper} />
      <Candle x={45} y={41} h={9} />
      <Candle x={58} y={36} h={12} down />
      <Candle x={71} y={31} h={9} />
      <path d="m103 14 3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill={amber} />
    </>
  ),
  companies: () => (
    <>
      <path d="M34 76V30L69 12l19 9v55" fill={mint} />
      <path d="M34 76V30L69 12v64z" fill={paper} />
      {[35, 45, 55, 65].map((y) => (
        <path key={y} d={`M42 ${y}l18 -9`} stroke={green} strokeWidth="4" />
      ))}
      <path d="M68 78V46l32-10 11 6v36Z" fill={green} />
      <path d="M68 78V46l32-10v42Z" fill={paper} />
      <path d="M84 50v14m-7-7h14" stroke={green} strokeWidth="5" />
      <path d="M79 78v-8h10v8" fill={mint} />
      <path d="M18 78h102M24 77V62" />
      <ellipse cx="24" cy="58" rx="7" ry="12" fill={mint} />
      <circle cx="102" cy="22" r="6" fill={amber} />
    </>
  ),
  filings: () => (
    <>
      <rect
        x="29"
        y="19"
        width="54"
        height="62"
        rx="4"
        fill={green}
        transform="rotate(-12 56 50)"
      />
      <path d="M43 11h43l15 15v50q0 4-4 4H43Z" fill={paper} />
      <path d="M86 11v15h15" fill={mint} />
      <path d="M53 24h19M53 32h11M53 66h25M53 72h13" />
      <path d="M54 58V48h6v10zM66 58V41h6v17zM78 58V45h6v13z" fill={mint} />
      <circle cx="98" cy="65" r="16" fill={green} />
      <path d="m90 65 5 5 10-11" stroke={white} strokeWidth="3.5" />
    </>
  ),
};

export type IllustrationName = keyof typeof artwork;

export function SpotIllustration({
  name,
  className = "spot-art",
}: {
  name: IllustrationName;
  className?: string;
}) {
  const Scene = artwork[name];
  return (
    <svg
      className={className}
      viewBox="0 0 136 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="68" cy="82" rx="49" ry="4" fill={green} opacity=".14" />
      <g
        stroke={ink}
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Scene />
      </g>
    </svg>
  );
}
