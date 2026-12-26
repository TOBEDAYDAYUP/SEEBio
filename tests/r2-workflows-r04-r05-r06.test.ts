import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const req = createRequire(import.meta.url);
const wm = req("../lib/watchlist-monitor.ts") as Record<string, any>;

test("R05: snapshot parser handles v2, legacy array, corrupted JSON, and refuses empty overwrite", () => {
  assert.equal(wm.parseWatchBaseline(null).status, "unsaved");
  assert.equal(wm.parseWatchBaseline("{not-json").status, "corrupted");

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
  const okStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
  const saved = wm.saveWatchBaseline(
    okStorage,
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
  const emptyAttempt = wm.saveWatchBaseline(okStorage, [], []);
  assert.equal(emptyAttempt.ok, false);
  assert.equal(wm.parseWatchBaseline(okStorage.getItem("seebio-watch-snapshot")).snapshot.itemCount, 1);

  // Failing storage MUST return ok:false without claiming success
  const brokenStorage = {
    getItem: () => okStorage.getItem("seebio-watch-snapshot"),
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
});

test("R06: same NCT changing BOTH date AND status emits BOTH changes, never dropping one", () => {
  const prev = [
    {
      id: "trial:NCT999",
      ticker: "SRPT",
      title: "Phase 3 DMD Study",
      date: "2027-03-15",
      status: "RECRUITING",
      kind: "trial",
      sourceUrl: "https://clinicaltrials.gov/study/NCT999",
    },
  ];
  const curr = [
    {
      id: "trial:NCT999",
      ticker: "SRPT",
      title: "Phase 3 DMD Study",
      date: "2027-06-30",
      status: "SUSPENDED",
      kind: "trial",
      sourceUrl: "https://clinicaltrials.gov/study/NCT999",
    },
  ];
  const diffs = wm.computeWatchDiffs(prev, curr);
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].changeType, "date_and_status_changed");
  assert.equal(diffs[0].changes.length, 2);
  assert.deepEqual(diffs[0].changes[0], {
    field: "date",
    oldValue: "2027-03-15",
    newValue: "2027-06-30",
  });
  assert.deepEqual(diffs[0].changes[1], {
    field: "status",
    oldValue: "RECRUITING",
    newValue: "SUSPENDED",
  });

  // Cross-company identical source URL must NOT be dropped
  const dedup = wm.deduplicateAnnouncements([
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
  assert.equal(dedup.length, 2);
});
