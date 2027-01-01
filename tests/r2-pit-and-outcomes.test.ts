import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const {
  getPitFactsAsOf,
  getHistoricalOutcomes,
  getCapitalStructureInstruments,
  getEconomicRightsEvidence,
} = require("../lib/pit-db.ts");

const pitDb = path.join(process.cwd(), "database", "pit.sqlite");

test("dual backtest modes enforce zero look-ahead bias", () => {
  if (!existsSync(pitDb)) return;
  // Historical pre-capture date: SYSTEM_KNOWLEDGE_AS_OF MUST return 0 rows (no future knowledge leak!)
  const sys = getPitFactsAsOf("GILD", "2022-06-01", pitDb, "SYSTEM_KNOWLEDGE_AS_OF");
  assert.equal(sys.available, true);
  assert.equal(sys.facts.length, 0);
  assert.equal(sys.historicalCoverageGap, true);
  assert.equal(sys.backtestMode, "SYSTEM_KNOWLEDGE_AS_OF");

  // PUBLIC_INFORMATION_AS_OF on future-free date 2022-06-01 never returns facts filed after 2022-06-01
  const pub = getPitFactsAsOf("GILD", "2022-06-01", pitDb, "PUBLIC_INFORMATION_AS_OF");
  assert.equal(pub.available, true);
  for (const f of pub.facts) {
    if (f.sourcePublishedAt) {
      assert.ok(f.sourcePublishedAt.slice(0, 10) <= "2022-06-01", `Leak: ${f.sourcePublishedAt}`);
    }
    assert.ok(f.effectiveAt.slice(0, 10) <= "2022-06-01");
  }
});

test("historical outcomes strictly distinguish FDA approvals from CT.gov completion", () => {
  if (!existsSync(pitDb)) return;
  const out = getHistoricalOutcomes(undefined, 200, pitDb);
  assert.equal(out.available, true);
  assert.ok(out.outcomes.length > 0);
  for (const o of out.outcomes) {
    if (o.outcomeType === "registry_status_completed") {
      assert.ok(o.labelDefinition.toLowerCase().includes("never implies positive"));
    }
    assert.notEqual(o.outcomeType, "clinical_efficacy_success_inferred");
  }
});

test("capital structure instruments and economic rights evidence readers work read-only", () => {
  if (!existsSync(pitDb)) return;
  const inst = getCapitalStructureInstruments("TEVA", pitDb);
  assert.equal(inst.available, true);
  const ev = getEconomicRightsEvidence("JNJ", pitDb);
  assert.equal(ev.available, true);
  assert.ok(ev.evidence.some((e: { verificationTier: string }) => e.verificationTier === "TIER_A_EXECUTED_VERIFIED"));
});
