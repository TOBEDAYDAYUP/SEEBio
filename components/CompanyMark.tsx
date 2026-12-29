"use client";

const PALETTE = [
  ["#e7eeea", "#245b45"],
  ["#ebe9f2", "#4e467a"],
  ["#e6eff0", "#22666b"],
  ["#f2e9e6", "#8c3d32"],
  ["#edf0e6", "#4b6136"],
  ["#e8ecf2", "#355175"],
];

function hashTicker(ticker: string): number {
  let h = 0;
  for (let i = 0; i < ticker.length; i++) h = (h * 31 + ticker.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * Understated minimalist company mark for watchlist rows and search results.
 * Zero external image dependencies; adapts cleanly to both light and dark modes.
 */
export function CompanyMark({
  ticker,
  size = 28,
}: {
  ticker: string;
  size?: number;
}) {
  const up = (ticker || "").toUpperCase();

  if (up === "JNJ") {
    return (
      <span className="ws-co-mark ws-co-mark-jnj" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 32 32" width={size} height={size} fill="none">
          <text
            x="16"
            y="21"
            textAnchor="middle"
            fontFamily="var(--font-editorial)"
            fontStyle="italic"
            fontWeight="600"
            fontSize="14.5"
            fill="currentColor"
            letterSpacing="-0.5"
          >
            J&amp;J
          </text>
        </svg>
      </span>
    );
  }

  if (up === "BMY") {
    return (
      <span className="ws-co-mark ws-co-mark-bmy" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 32 32" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M9 12v10M13 8v12M17 11v8M21 13v7M25 17v3" />
          <path d="M9 22c3.5-2.8 7.5-3 11.5-2" strokeWidth="1.9" />
        </svg>
      </span>
    );
  }

  if (up === "MRK") {
    return (
      <span className="ws-co-mark ws-co-mark-mrk" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 32 32" width={size} height={size} fill="currentColor">
          <circle cx="16" cy="9.5" r="4.1" />
          <circle cx="16" cy="22.5" r="4.1" />
          <circle cx="9.5" cy="16" r="4.1" />
          <circle cx="22.5" cy="16" r="4.1" />
          <circle cx="16" cy="16" r="2.6" fill="var(--canvas)" />
        </svg>
      </span>
    );
  }

  if (up === "LLY") {
    return (
      <span className="ws-co-mark ws-co-mark-lly" style={{ width: size, height: size }} aria-hidden="true">
        <svg viewBox="0 0 32 32" width={size} height={size} fill="none">
          <text
            x="16"
            y="21"
            textAnchor="middle"
            fontFamily="var(--font-editorial)"
            fontStyle="italic"
            fontWeight="600"
            fontSize="13.5"
            fill="currentColor"
          >
            Lilly
          </text>
        </svg>
      </span>
    );
  }

  const [bg, fg] = PALETTE[hashTicker(up) % PALETTE.length];
  const abbr = up.slice(0, 2) || "·";
  return (
    <span
      className="ws-co-mark ws-co-mark-mono"
      style={{
        width: size,
        height: size,
        ["--mark-bg" as string]: bg,
        ["--mark-fg" as string]: fg,
      }}
      aria-hidden="true"
    >
      {abbr}
    </span>
  );
}
