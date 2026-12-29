const paths: Record<string, string> = {
  home: "M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-4.25v-5.25h-4.5v5.25H5.5A1.5 1.5 0 0 1 4 19z",
  companiesBar:
    "M5 20V11.5a1 1 0 0 1 1-1h2.5a1 1 0 0 1 1 1V20 M10.25 20V5.5a1 1 0 0 1 1-1h2.5a1 1 0 0 1 1 1V20 M15.5 20V13.5a1 1 0 0 1 1-1H19a1 1 0 0 1 1 1V20 M3.5 20h17",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9.6 9.3a2.45 2.45 0 0 1 4.75.8c0 1.6-2.35 2.1-2.35 3.4 M12 16.7h.01",
  bell: "M6 9.5a6 6 0 0 1 12 0c0 5 1.8 6.5 2.2 7H3.8c.4-.5 2.2-2 2.2-7z M10 19.5a2.1 2.1 0 0 0 4 0",
  chevronsLeft: "m11.5 7-5 5 5 5 M17.5 7l-5 5 5 5",
  chevronsRight: "m6.5 7 5 5-5 5 M12.5 7l5 5-5 5",
  chevronDown: "m6.5 9.5 5.5 5 5.5-5",
  arrowUpRight: "M7 17 17 7 M8.5 7H17v8.5",
  plus: "M12 5v14 M5 12h14",
  overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  companies:
    "M3 21h18 M5 21V7l9-4v18 M14 10h5v11 M8 9v1m3-2v1m-3 4v1m3-2v1m-3 4v1m3-2v1",
  drugs: "M5 19a5 5 0 0 1 0-7l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7 0z M8 9l7 7",
  diseases: "M2 12h5l3-7 4 14 3-7h5",
  trials: "M8 3h8m-6 0v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3 M7 15h10",
  catalysts: "M3 6h18v15H3z M7 3v6m10-6v6M3 11h18",
  screener: "M3 6h18M3 12h18M3 18h18 M8 3v6m8 0v6m-7 0v6",
  opportunity: "M3 20V5m0 15h18M6 15l5-5 4 2 6-8",
  compare: "M3 20h18M5 17v-6h3v6zm6 0V4h3v13zm6 0V8h3v9z",
  mcts: "M5 5h4v4H5zm10 1h4v4h-4zM10 16h4v4h-4zM9 7h6M7 9l4 7m6-6-4 6",
  ai: "m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z",
  watchlist:
    "m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3L3 9.7l6.3-.9z",
  saved: "M6 3h12v18l-6-4-6 4z",
  alerts: "M4 17h16l-2-3V9a6 6 0 0 0-12 0v5z M10 20q2 3 4 0",
  methodology: "M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 0-4-2-9 0z M12 6v13",
  sources:
    "M4 6c0-4 16-4 16 0s-16 4-16 0zm0 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0",
  settings: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4",
  gear: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
  search: "M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  menu: "M3 5h18M3 12h18M3 19h18",
  chevron: "m9 6 6 6-6 6",
  play: "m8 5 11 7-11 7z",
  layers: "m12 3 10 5-10 5L2 8z M2 12l10 5 10-5M2 16l10 5 10-5",
  globe:
    "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2c6 5 6 15 0 20-6-5-6-15 0-20",
  close: "m5 5 14 14M19 5 5 19",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 8 0 1 1 16 0",
  chart: "M3 4v16h18M6 15l4-5 4 2 6-7",
  network: "M5 5h4v4H5zm10 1h4v4h-4zM10 16h4v4h-4zM9 7h6M7 9l4 7m6-6-4 6",
  target:
    "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0",
  panel: "M3 4h18v16H3z M9 4v16",
  check: "m4 12 5 5L20 6",
};
export default function Icon({
  name,
  size = 18,
}: {
  name: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.layers} />
    </svg>
  );
}
