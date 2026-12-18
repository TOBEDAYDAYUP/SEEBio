export const keys = {
  watchlist: "seebio-watchlist",
  holdings: "seebio-holdings",
  screener_presets: "seebio-public-screens",
  chart_drawings: "seebio-drawings",
  valuation_overrides: "seebio-valuations",
};
export const prefs = {
  theme: "seebio-theme",
  density: "seebio-density",
  chartStyle: "seebio-chart-style",
  overviewMode: "seebio-overview-mode",
  overviewTicker: "seebio-overview-ticker",
};
type Dict = Record<string, unknown>;
export type Snapshot = {
  watchlist: string[];
  holdings: Dict;
  screener_presets: Dict;
  chart_drawings: Dict;
  valuation_overrides: Dict;
  preferences: Dict;
};
function object(x: unknown): x is Dict {
  return (
    !!x &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.keys(x).every(
      (k) => !["constructor", "prototype", "__proto__"].includes(k),
    )
  );
}
function point(x: unknown) {
  return object(x) && Number.isInteger(x.index) && Number.isFinite(x.price);
}
export function valid(x: unknown): x is Snapshot {
  if (
    !object(x) ||
    Object.keys(x).sort().join() !==
      [...Object.keys(keys), "preferences"].sort().join()
  )
    return false;
  return (
    Array.isArray(x.watchlist) &&
    x.watchlist.every((v) => typeof v === "string") &&
    object(x.holdings) &&
    Object.values(x.holdings).every(
      (v) => typeof v === "number" && Number.isFinite(v) && v >= 0,
    ) &&
    object(x.screener_presets) &&
    Object.values(x.screener_presets).every((v) => {
      try {
        return typeof v === "string" && object(JSON.parse(v));
      } catch {
        return false;
      }
    }) &&
    object(x.chart_drawings) &&
    Object.values(x.chart_drawings).every(
      (a) =>
        Array.isArray(a) &&
        a.every(
          (d) =>
            object(d) &&
            typeof d.id === "string" &&
            (d.kind === "hline"
              ? Number.isFinite(d.price)
              : (d.kind === "range" || d.kind === "trendline") &&
                point(d.a) &&
                point(d.b)),
        ),
    ) &&
    object(x.valuation_overrides) &&
    Object.values(x.valuation_overrides).every(
      (a) =>
        object(a) &&
        Object.values(a).every(
          (v) => typeof v === "string" && Number.isFinite(Number(v)),
        ),
    ) &&
    object(x.preferences) &&
    Object.entries(x.preferences).every(
      ([k, v]) =>
        (k === "chartStyle" && (v === "line" || v === "candles")) ||
        (k === "theme" && (v === "dark" || v === "light" || v === "system")) ||
        (k === "density" && (v === "compact" || v === "standard")) ||
        (k === "overviewMode" && (v === "auto" || v === "custom")) ||
        (k === "overviewTicker" &&
          typeof v === "string" &&
          /^[a-z0-9.-]{0,16}$/i.test(v)),
    )
  );
}
export function merge(local: Snapshot, remote: Snapshot): Snapshot {
  return {
    watchlist: [...new Set([...remote.watchlist, ...local.watchlist])],
    holdings: { ...local.holdings, ...remote.holdings },
    screener_presets: { ...local.screener_presets, ...remote.screener_presets },
    chart_drawings: { ...local.chart_drawings, ...remote.chart_drawings },
    valuation_overrides: {
      ...local.valuation_overrides,
      ...remote.valuation_overrides,
    },
    preferences: { ...local.preferences, ...remote.preferences },
  };
}
