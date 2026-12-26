export type MoverRow = {
  ticker: string;
  companyId: string;
  date: string;
  close: number;
  prevClose: number;
  changePct: number;
  volume: number | null;
  avg20Volume: number | null;
  avgVolumeDays: number;
  isPartialVolumeWindow: boolean;
  avgVolumeLabel: string;
  relativeVolume: number | null;
};

export type MoversResult = {
  label: "Close-based Movers";
  timestamp: string | null;
  delayNote: string;
  denominatorLabel: string;
  excludedMismatchedTimestamp: number;
  topGainers: MoverRow[];
  topLosers: MoverRow[];
  unusualVolume: MoverRow[];
};

/**
 * Compute same-timestamp close-based movers and unusual volume screener.
 * Never mixes tickers across different close dates in the same ranking.
 */
export function computeCloseBasedMovers(
  pricesByCompany: Record<string, { date: string; close: number; volume?: number }[]>,
  tickerById: Record<string, string>,
  limit = 10,
): MoversResult {
  const latestDates = new Map<string, number>();
  for (const bars of Object.values(pricesByCompany)) {
    const last = bars.at(-1);
    if (!last?.date) continue;
    latestDates.set(last.date, (latestDates.get(last.date) || 0) + 1);
  }
  const canonicalEntry = [...latestDates.entries()].sort(
    (a, b) => b[1] - a[1] || b[0].localeCompare(a[0]),
  )[0];
  if (!canonicalEntry) {
    return {
      label: "Close-based Movers",
      timestamp: null,
      delayNote: "Daily closes only (not real-time intraday movers).",
      denominatorLabel:
        "20-day trailing average volume (excluding <= 0); windows with 5–19 observations are explicitly labeled partial",
      excludedMismatchedTimestamp: 0,
      topGainers: [],
      topLosers: [],
      unusualVolume: [],
    };
  }
  const canonicalDate = canonicalEntry[0];
  let excludedMismatchedTimestamp = 0;
  const rows: MoverRow[] = [];

  for (const [companyId, bars] of Object.entries(pricesByCompany)) {
    if (bars.length < 2) continue;
    const last = bars.at(-1)!;
    const prev = bars.at(-2)!;
    if (last.date !== canonicalDate) {
      excludedMismatchedTimestamp++;
      continue;
    }
    if (!Number.isFinite(last.close) || !Number.isFinite(prev.close) || prev.close <= 0) {
      continue;
    }
    const changePct = ((last.close - prev.close) / prev.close) * 100;
    const trail = bars
      .slice(Math.max(0, bars.length - 21), bars.length - 1)
      .map((b) => b.volume ?? 0)
      .filter((v) => v > 0);
    const avgVolumeDays = trail.length;
    const isPartialVolumeWindow = avgVolumeDays < 20;
    const avgVolumeLabel =
      avgVolumeDays >= 20
        ? "20D avg vol"
        : avgVolumeDays >= 5
          ? `${avgVolumeDays}D partial avg vol (<20 obs)`
          : "Insufficient volume history (<5 obs)";
    const avg20Volume =
      avgVolumeDays >= 5
        ? trail.reduce((s, v) => s + v, 0) / avgVolumeDays
        : null;
    const volume = last.volume && last.volume > 0 ? last.volume : null;
    const relativeVolume =
      volume !== null && avg20Volume !== null && avg20Volume > 0
        ? volume / avg20Volume
        : null;

    rows.push({
      ticker: tickerById[companyId] || companyId.toUpperCase(),
      companyId,
      date: last.date,
      close: last.close,
      prevClose: prev.close,
      changePct,
      volume,
      avg20Volume,
      avgVolumeDays,
      isPartialVolumeWindow,
      avgVolumeLabel,
      relativeVolume,
    });
  }

  return {
    label: "Close-based Movers",
    timestamp: canonicalDate,
    delayNote: "Daily closes only (end-of-day, not real-time intraday).",
    denominatorLabel:
      "20-day trailing average volume (excluding <= 0); windows with 5–19 observations are explicitly labeled partial",
    excludedMismatchedTimestamp,
    topGainers: rows
      .slice()
      .sort((a, b) => b.changePct - a.changePct)
      .slice(0, limit),
    topLosers: rows
      .slice()
      .sort((a, b) => a.changePct - b.changePct)
      .slice(0, limit),
    unusualVolume: rows
      .filter((r) => r.relativeVolume !== null)
      .slice()
      .sort((a, b) => (b.relativeVolume ?? 0) - (a.relativeVolume ?? 0))
      .slice(0, limit),
  };
}
