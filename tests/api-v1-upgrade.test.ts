import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);
const {
  getEntityByTicker,
  getEntityRelationshipsByTicker,
  getPitFactsAsOf,
  getSourceRegistryAndQuality,
  getTrialChanges,
} = req("../lib/pit-db.ts") as typeof import("../lib/pit-db");

test("pit-db queries real database/pit.sqlite with strict bitemporal boundaries", () => {
  const teva = getEntityByTicker("teva");
  assert.equal(teva.available, true);
  assert.equal(teva.entity?.ticker, "TEVA");
  assert.ok(teva.aliases.length >= 1);

  const histCurrent = getPitFactsAsOf("TEVA", "2026-12-31");
  assert.equal(histCurrent.available, true);
  assert.equal(histCurrent.historicalCoverageGap, false);
  assert.ok(histCurrent.facts.length >= 4);

  // Strict point-in-time (SYSTEM_KNOWLEDGE_AS_OF): zero future facts leak before live capture
  const histSysEarly = getPitFactsAsOf("TEVA", "2024-01-01", undefined, "SYSTEM_KNOWLEDGE_AS_OF");
  assert.equal(histSysEarly.available, true);
  assert.equal(histSysEarly.historicalCoverageGap, true);
  assert.equal(histSysEarly.snapshotCaptureGap, true);
  assert.equal(histSysEarly.facts.length, 0);

  // Public-information backtest mode: may include HISTORICAL_BACKFILL, NEVER filed after 2024-01-01
  const histPubEarly = getPitFactsAsOf("TEVA", "2024-01-01", undefined, "PUBLIC_INFORMATION_AS_OF");
  assert.equal(histPubEarly.available, true);
  for (const f of histPubEarly.facts) {
    assert.ok(f.effectiveAt.slice(0, 10) <= "2024-01-01");
    if (f.sourcePublishedAt) {
      assert.ok(f.sourcePublishedAt.slice(0, 10) <= "2024-01-01");
    }
  }

  // JNJ verified SEC economic rights relationships exist and have exact accession numbers
  const jnjRights = getEntityRelationshipsByTicker("JNJ", "verified_economic_rights");
  assert.equal(jnjRights.available, true);
  assert.ok(jnjRights.relationships.length >= 2);
  for (const rel of jnjRights.relationships) {
    assert.ok(rel.accessionNumber);
    assert.ok(rel.sourceUrl?.startsWith("https://www.sec.gov/Archives/edgar/data/"));
  }

  // FDA applicant relationships NEVER assign economic_share
  const jnjFda = getEntityRelationshipsByTicker("JNJ", "fda_applicant");
  assert.ok(jnjFda.relationships.length >= 1);
  for (const rel of jnjFda.relationships) {
    assert.equal(rel.economicShare, null);
  }

  // Source registry & live quarantine summary (Round 2 resolved NSRX scale typo + GILD/BIIB cash)
  const reg = getSourceRegistryAndQuality();
  assert.equal(reg.available, true);
  assert.ok(reg.sources.length >= 9);
  assert.ok(reg.openQuarantineCount >= 100);
  assert.equal(reg.quarantineByRule.REVENUE_CASH_SCALE_OUTLIER ?? 0, 0);

  // Trial versions available
  const tv = getTrialChanges("NCT06307652");
  assert.equal(tv.available, true);
  assert.ok(tv.versions.length >= 1);
});
