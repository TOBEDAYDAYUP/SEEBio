export type WatchSnapshotItem = {
  id: string;
  ticker: string;
  title: string;
  date: string;
  status?: string;
  kind: "trial" | "filing";
  sourceUrl: string;
};

export type WatchChangeDiff = {
  id: string;
  ticker: string;
  kind: "trial" | "filing";
  changeType: "new" | "date_changed" | "status_changed";
  title: string;
  oldDate?: string | null;
  newDate?: string | null;
  oldStatus?: string | null;
  newStatus?: string | null;
  sourceUrl: string;
};

/**
 * Deduplicate announcements by source URL or normalized ticker+date+title stem.
 */
export function deduplicateAnnouncements(
  items: WatchSnapshotItem[],
): WatchSnapshotItem[] {
  const seenUrl = new Set<string>();
  const seenKey = new Set<string>();
  const out: WatchSnapshotItem[] = [];
  for (const item of items) {
    const cleanUrl = (item.sourceUrl || "").trim().toLowerCase();
    const stem = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .slice(0, 60);
    const key = `${item.ticker.toLowerCase()}|${item.date}|${stem}`;
    if ((cleanUrl && seenUrl.has(cleanUrl)) || seenKey.has(key)) continue;
    if (cleanUrl) seenUrl.add(cleanUrl);
    seenKey.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Compare current announcements against a saved baseline snapshot and return
 * actionable old -> new date or status diffs plus newly observed items.
 */
export function computeWatchDiffs(
  previous: WatchSnapshotItem[],
  current: WatchSnapshotItem[],
): WatchChangeDiff[] {
  const dedupPrev = deduplicateAnnouncements(previous);
  const dedupCurr = deduplicateAnnouncements(current);
  const prevById = new Map(dedupPrev.map((p) => [p.id, p]));
  const diffs: WatchChangeDiff[] = [];

  for (const item of dedupCurr) {
    const old = prevById.get(item.id);
    if (!old) {
      diffs.push({
        id: item.id,
        ticker: item.ticker,
        kind: item.kind,
        changeType: "new",
        title: item.title,
        oldDate: null,
        newDate: item.date,
        sourceUrl: item.sourceUrl,
      });
      continue;
    }
    if (old.date !== item.date) {
      diffs.push({
        id: item.id,
        ticker: item.ticker,
        kind: item.kind,
        changeType: "date_changed",
        title: item.title,
        oldDate: old.date,
        newDate: item.date,
        oldStatus: old.status ?? null,
        newStatus: item.status ?? null,
        sourceUrl: item.sourceUrl,
      });
    } else if (old.status && item.status && old.status !== item.status) {
      diffs.push({
        id: item.id,
        ticker: item.ticker,
        kind: item.kind,
        changeType: "status_changed",
        title: item.title,
        oldDate: old.date,
        newDate: item.date,
        oldStatus: old.status,
        newStatus: item.status,
        sourceUrl: item.sourceUrl,
      });
    }
  }
  return diffs;
}
