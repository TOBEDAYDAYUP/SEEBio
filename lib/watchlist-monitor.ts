export type WatchSnapshotItem = {
  id: string;
  ticker: string;
  title: string;
  date: string;
  status?: string | null;
  kind: "trial" | "filing";
  sourceUrl: string;
};

export type WatchFieldChange = {
  field: "date" | "status";
  oldValue: string | null;
  newValue: string | null;
};

export type WatchChangeDiff = {
  id: string;
  ticker: string;
  kind: "trial" | "filing";
  changeType: "new" | "date_changed" | "status_changed" | "date_and_status_changed";
  title: string;
  changes: WatchFieldChange[];
  oldDate?: string | null;
  newDate?: string | null;
  oldStatus?: string | null;
  newStatus?: string | null;
  sourceUrl: string;
};

export type WatchBaselineSnapshot = {
  version: 2;
  savedAt: string;
  scope: "browser-local";
  companyIds: string[];
  companyCount: number;
  itemCount: number;
  items: WatchSnapshotItem[];
};

export type ParsedWatchBaseline =
  | { status: "unsaved"; snapshot: null; error: null }
  | { status: "corrupted"; snapshot: null; error: string }
  | { status: "saved"; snapshot: WatchBaselineSnapshot; error: null };

export const WATCH_SNAPSHOT_KEY = "seebio-watch-snapshot";

function normNullable(v: string | null | undefined): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t : null;
}

export function isValidWatchSnapshotItem(x: unknown): x is WatchSnapshotItem {
  if (!x || typeof x !== "object" || Array.isArray(x)) return false;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || !o.id.trim()) return false;
  if (typeof o.ticker !== "string" || !o.ticker.trim()) return false;
  if (typeof o.title !== "string" || !o.title.trim()) return false;
  if (typeof o.date !== "string") return false;
  if (o.kind !== "trial" && o.kind !== "filing") return false;
  if (typeof o.sourceUrl !== "string") return false;
  if (o.status !== undefined && o.status !== null && typeof o.status !== "string") {
    return false;
  }
  return true;
}

/**
 * Parse stored baseline snapshot supporting both v2 envelope and legacy array format.
 * Strictly validates EVERY item element so corrupted payloads like `{"version":2,"items":[null]}`
 * return `corrupted` rather than crashing downstream consumers (Round 3 Task 5).
 */
export function parseWatchBaseline(
  raw: string | null | undefined,
): ParsedWatchBaseline {
  if (!raw || !raw.trim()) {
    return { status: "unsaved", snapshot: null, error: null };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      if (!parsed.every(isValidWatchSnapshotItem)) {
        return {
          status: "corrupted",
          snapshot: null,
          error: "Legacy snapshot array contains invalid item entries.",
        };
      }
      const companyIds = [...new Set(parsed.map((x) => x.ticker.toLowerCase()))];
      return {
        status: "saved",
        snapshot: {
          version: 2,
          savedAt: "legacy",
          scope: "browser-local",
          companyIds,
          companyCount: companyIds.length,
          itemCount: parsed.length,
          items: parsed,
        },
        error: null,
      };
    }
    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      (parsed as Record<string, unknown>).version === 2 &&
      Array.isArray((parsed as Record<string, unknown>).items)
    ) {
      const obj = parsed as Record<string, unknown>;
      const rawItems = obj.items as unknown[];
      if (!rawItems.every(isValidWatchSnapshotItem)) {
        return {
          status: "corrupted",
          snapshot: null,
          error: "Stored v2 snapshot contains malformed or null items.",
        };
      }
      if (obj.savedAt !== undefined && (typeof obj.savedAt !== "string" || !obj.savedAt.trim())) {
        return {
          status: "corrupted",
          snapshot: null,
          error: "Stored v2 snapshot has invalid savedAt timestamp.",
        };
      }
      if (obj.scope !== undefined && obj.scope !== "browser-local") {
        return {
          status: "corrupted",
          snapshot: null,
          error: "Stored v2 snapshot has unrecognized scope.",
        };
      }
      if (
        obj.companyIds !== undefined &&
        (!Array.isArray(obj.companyIds) ||
          !obj.companyIds.every((x: unknown) => typeof x === "string" && x.trim().length > 0))
      ) {
        return {
          status: "corrupted",
          snapshot: null,
          error: "Stored v2 snapshot has invalid companyIds.",
        };
      }
      if (
        obj.companyCount !== undefined &&
        (typeof obj.companyCount !== "number" || !Number.isInteger(obj.companyCount) || obj.companyCount < 0)
      ) {
        return {
          status: "corrupted",
          snapshot: null,
          error: "Stored v2 snapshot has invalid companyCount.",
        };
      }
      if (
        obj.itemCount !== undefined &&
        (typeof obj.itemCount !== "number" || !Number.isInteger(obj.itemCount) || obj.itemCount < 0)
      ) {
        return {
          status: "corrupted",
          snapshot: null,
          error: "Stored v2 snapshot has invalid itemCount.",
        };
      }
      const companyIds = Array.isArray(obj.companyIds)
        ? (obj.companyIds as string[]).map((x) => x.trim().toLowerCase())
        : [...new Set(rawItems.map((x) => x.ticker.toLowerCase()))];
      return {
        status: "saved",
        snapshot: {
          version: 2,
          savedAt: typeof obj.savedAt === "string" ? obj.savedAt : "unknown",
          scope: "browser-local",
          companyIds,
          companyCount: companyIds.length,
          itemCount: rawItems.length,
          items: rawItems,
        },
        error: null,
      };
    }
    return {
      status: "corrupted",
      snapshot: null,
      error: "Stored snapshot format is unrecognized.",
    };
  } catch (err) {
    return {
      status: "corrupted",
      snapshot: null,
      error: err instanceof Error ? err.message : "Invalid JSON in stored snapshot.",
    };
  }
}

/**
 * Persist baseline snapshot safely:
 * - Refuses to save an empty watchlist or zero tracked items (whether or not a prior baseline exists).
 * - Writes to storage BEFORE confirming success; preserves previous baseline on error.
 */
export function saveWatchBaseline(
  storage: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
  },
  companyIds: string[],
  items: WatchSnapshotItem[],
  nowIso = new Date().toISOString(),
): { ok: true; snapshot: WatchBaselineSnapshot } | { ok: false; error: string } {
  const cleanIds = [...new Set(companyIds.map((x) => x.toLowerCase()))];
  if (cleanIds.length === 0 || items.length === 0) {
    return {
      ok: false,
      error:
        "Refused to save baseline snapshot with an empty watchlist or zero tracked items.",
    };
  }
  const snapshot: WatchBaselineSnapshot = {
    version: 2,
    savedAt: nowIso,
    scope: "browser-local",
    companyIds: cleanIds,
    companyCount: cleanIds.length,
    itemCount: items.length,
    items,
  };
  try {
    storage.setItem(WATCH_SNAPSHOT_KEY, JSON.stringify(snapshot));
    return { ok: true, snapshot };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Storage write failed: ${err.message} (previous baseline preserved).`
          : "Storage write failed (previous baseline preserved).",
    };
  }
}

/**
 * Deduplicate announcements strictly WITHIN the same ticker so cross-company
 * identical URLs are never dropped, and same-day distinct trials are preserved.
 */
export function deduplicateAnnouncements(
  items: WatchSnapshotItem[],
): WatchSnapshotItem[] {
  if (!Array.isArray(items)) return [];
  const seenUrl = new Set<string>();
  const seenKey = new Set<string>();
  const out: WatchSnapshotItem[] = [];
  for (const item of items) {
    if (!isValidWatchSnapshotItem(item)) continue;
    const tk = item.ticker.toLowerCase();
    const cleanUrl = (item.sourceUrl || "").trim().toLowerCase();
    const scopedUrl = cleanUrl ? `${tk}|${cleanUrl}` : "";
    const stem = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .slice(0, 60);
    const key = `${tk}|${item.id}|${item.date}|${stem}`;
    if ((scopedUrl && seenUrl.has(scopedUrl)) || seenKey.has(key)) continue;
    if (scopedUrl) seenUrl.add(scopedUrl);
    seenKey.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Compare current announcements against a saved baseline snapshot using stable IDs.
 * Captures BOTH date AND status changes on the same event simultaneously (R06).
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
        changes: [
          { field: "date", oldValue: null, newValue: normNullable(item.date) },
        ],
        oldDate: null,
        newDate: normNullable(item.date),
        oldStatus: null,
        newStatus: normNullable(item.status),
        sourceUrl: item.sourceUrl,
      });
      continue;
    }

    const oldDate = normNullable(old.date);
    const newDate = normNullable(item.date);
    const oldStatus = normNullable(old.status);
    const newStatus = normNullable(item.status);
    const changes: WatchFieldChange[] = [];

    if (oldDate !== newDate && !(oldDate === null && newDate === null)) {
      changes.push({ field: "date", oldValue: oldDate, newValue: newDate });
    }
    if (oldStatus !== newStatus && !(oldStatus === null && newStatus === null)) {
      changes.push({ field: "status", oldValue: oldStatus, newValue: newStatus });
    }

    if (changes.length === 0) continue;

    const changeType: WatchChangeDiff["changeType"] =
      changes.length === 2
        ? "date_and_status_changed"
        : changes[0].field === "date"
          ? "date_changed"
          : "status_changed";

    diffs.push({
      id: item.id,
      ticker: item.ticker,
      kind: item.kind,
      changeType,
      title: item.title,
      changes,
      oldDate,
      newDate,
      oldStatus,
      newStatus,
      sourceUrl: item.sourceUrl,
    });
  }
  return diffs;
}
