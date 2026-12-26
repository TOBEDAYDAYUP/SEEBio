import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const req = createRequire(import.meta.url);
const wm = req("../lib/watchlist-monitor.ts") as Record<string, any>;
const cat = req("../lib/catalysts.ts") as Record<string, any>;

function makeScopedStorage(backing: Map<string, string>, prefix: string) {
  return {
    getItem: (k: string) => backing.get(prefix + k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(prefix + k, v);
    },
  };
}

test("R04: sliceGroupItems handles 0, 1, 12, 13, and 58 items without truncation or duplicates", () => {
  for (const n of [0, 1, 12]) {
    const items = Array.from({ length: n }, (_, i) => ({ id: `NCT${i}` }));
    const s = cat.sliceGroupItems(items, 12, 25, 12);
    assert.equal(s.visibleCount, n);
    assert.equal(s.remaining, 0);
    assert.equal(s.canExpand, false);
    assert.equal(s.canCollapse, false);
  }

  const items13 = Array.from({ length: 13 }, (_, i) => ({ id: `NCT${i}` }));
  const s13 = cat.sliceGroupItems(items13, 12, 25, 12);
  assert.equal(s13.visibleCount, 12);
  assert.equal(s13.remaining, 1);
  assert.equal(s13.canExpand, true);
  assert.equal(s13.nextLimit, 13);

  const items58 = Array.from({ length: 58 }, (_, i) => ({ id: `NVO-${i + 1}` }));
  const sInit = cat.sliceGroupItems(items58, 12, 25, 12);
  assert.equal(sInit.visibleCount, 12);
  assert.equal(sInit.remaining, 46);
  assert.equal(sInit.canExpand, true);
  assert.equal(sInit.canCollapse, false);

  const sMore = cat.sliceGroupItems(items58, sInit.nextLimit, 25, 12);
  assert.equal(sMore.visibleCount, 37);
  assert.equal(sMore.remaining, 21);
  assert.equal(sMore.canCollapse, true);

  const sAll = cat.sliceGroupItems(items58, 58, 25, 12);
  assert.equal(sAll.visibleCount, 58);
  assert.equal(sAll.remaining, 0);
  assert.equal(sAll.canExpand, false);
  assert.equal(sAll.canCollapse, true);
  assert.equal(new Set(sAll.visibleItems.map((x: any) => x.id)).size, 58);

  const sCollapsed = cat.sliceGroupItems(items58, 12, 25, 12);
  assert.equal(sCollapsed.visibleCount, 12);
});

test("R05: snapshot parser handles v2, legacy array, corrupted JSON, empty save rejection, storage error, and account isolation", () => {
  assert.equal(wm.parseWatchBaseline(null).status, "unsaved");
  assert.equal(wm.parseWatchBaseline("{not-json").status, "corrupted");

  // Empty save MUST be refused even on first visit (no prior baseline)
  const freshBacking = new Map<string, string>();
  const freshGuest = makeScopedStorage(freshBacking, "");
  assert.equal(wm.saveWatchBaseline(freshGuest, [], []).ok, false);
  assert.equal(freshGuest.getItem("seebio-watch-snapshot"), null);

  // Legacy array compatibility
  const legacy = wm.parseWatchBaseline(
    JSON.stringify([
      {
        id: "trial:NCT1",
        ticker: "NVO",
        title: "Legacy trial",
        date: "2027-01-01",
        status: "RECRUITING",
        kind: "trial",
        sourceUrl: "https://clinicaltrials.gov/study/NCT1",
      },
    ]),
  );
  assert.equal(legacy.status, "saved");
  assert.equal(legacy.snapshot.itemCount, 1);
  assert.equal(legacy.snapshot.companyCount, 1);

  // Storage failure preserves previous baseline
  const data = new Map<string, string>();
  const guest = makeScopedStorage(data, "");
  const saved = wm.saveWatchBaseline(
    guest,
    ["nvo", "teva"],
    [
      {
        id: "trial:NCT1",
        ticker: "NVO",
        title: "T1",
        date: "2027-03-01",
        status: "RECRUITING",
        kind: "trial",
        sourceUrl: "https://clinicaltrials.gov/study/NCT1",
      },
    ],
  );
  assert.equal(saved.ok, true);
  assert.equal(saved.snapshot.version, 2);
  assert.equal(saved.snapshot.scope, "browser-local");

  // Empty overwrite MUST be rejected when existing baseline is non-empty
  const emptyAttempt = wm.saveWatchBaseline(guest, [], []);
  assert.equal(emptyAttempt.ok, false);
  assert.equal(
    wm.parseWatchBaseline(guest.getItem("seebio-watch-snapshot")).snapshot.itemCount,
    1,
  );

  // Failing storage MUST return ok:false without claiming success
  const brokenStorage = {
    getItem: () => guest.getItem("seebio-watch-snapshot"),
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  };
  const failAttempt = wm.saveWatchBaseline(brokenStorage, ["nvo"], [
    {
      id: "trial:NCT2",
      ticker: "NVO",
      title: "T2",
      date: "2027-04-01",
      status: "RECRUITING",
      kind: "trial",
      sourceUrl: "https://clinicaltrials.gov/study/NCT2",
    },
  ]);
  assert.equal(failAttempt.ok, false);

  // Account isolation across guest, userA, and userB prefixes
  const userA = makeScopedStorage(data, "seebio:userA:");
  const userB = makeScopedStorage(data, "seebio:userB:");
  wm.saveWatchBaseline(userA, ["srpt"], [
    {
      id: "trial:NCT-A",
      ticker: "SRPT",
      title: "User A trial",
      date: "2027-05-01",
      status: "RECRUITING",
      kind: "trial",
      sourceUrl: "https://clinicaltrials.gov/study/NCT-A",
    },
  ]);
  assert.equal(wm.parseWatchBaseline(userA.getItem("seebio-watch-snapshot")).status, "saved");
  assert.equal(wm.parseWatchBaseline(userB.getItem("seebio-watch-snapshot")).status, "unsaved");
  assert.notEqual(
    wm.parseWatchBaseline(userA.getItem("seebio-watch-snapshot")).snapshot.companyIds[0],
    wm.parseWatchBaseline(guest.getItem("seebio-watch-snapshot")).snapshot.companyIds[0],
  );
});

test("R06: date+status dual diff, date-only, status-only, unchanged, duplicate, same-day distinct, and cross-company URL", () => {
  const base = {
    id: "trial:NCT999",
    ticker: "SRPT",
    title: "Phase 3 DMD Study",
    date: "2027-03-15",
    status: "RECRUITING",
    kind: "trial" as const,
    sourceUrl: "https://clinicaltrials.gov/study/NCT999",
  };

  // Both date AND status changed
  const both = wm.computeWatchDiffs([base], [{ ...base, date: "2027-06-30", status: "SUSPENDED" }]);
  assert.equal(both.length, 1);
  assert.equal(both[0].changeType, "date_and_status_changed");
  assert.deepEqual(both[0].changes, [
    { field: "date", oldValue: "2027-03-15", newValue: "2027-06-30" },
    { field: "status", oldValue: "RECRUITING", newValue: "SUSPENDED" },
  ]);

  // Date-only change
  const dateOnly = wm.computeWatchDiffs([base], [{ ...base, date: "2027-04-01" }]);
  assert.equal(dateOnly.length, 1);
  assert.equal(dateOnly[0].changeType, "date_changed");
  assert.equal(dateOnly[0].changes.length, 1);

  // Status-only change
  const statusOnly = wm.computeWatchDiffs([base], [{ ...base, status: "COMPLETED" }]);
  assert.equal(statusOnly.length, 1);
  assert.equal(statusOnly[0].changeType, "status_changed");
  assert.equal(statusOnly[0].changes.length, 1);

  // Unchanged
  assert.equal(wm.computeWatchDiffs([base], [base]).length, 0);

  // Duplicate announcement collapsed
  assert.equal(wm.deduplicateAnnouncements([base, base]).length, 1);

  // Two distinct trials on exact same date kept
  const sameDay = wm.deduplicateAnnouncements([
    base,
    {
      ...base,
      id: "trial:NCT1000",
      title: "Separate Phase 2 Study",
      sourceUrl: "https://clinicaltrials.gov/study/NCT1000",
    },
  ]);
  assert.equal(sameDay.length, 2);

  // Cross-company identical source URL must NOT be dropped
  const crossCo = wm.deduplicateAnnouncements([
    {
      id: "filing:a:1",
      ticker: "AAA",
      title: "Joint Release",
      date: "2026-12-01",
      kind: "filing",
      sourceUrl: "https://sec.gov/shared-doc",
    },
    {
      id: "filing:b:1",
      ticker: "BBB",
      title: "Joint Release",
      date: "2026-12-01",
      kind: "filing",
      sourceUrl: "https://sec.gov/shared-doc",
    },
  ]);
  assert.equal(crossCo.length, 2);
});
