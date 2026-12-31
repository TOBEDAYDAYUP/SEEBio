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

  // Strict point-in-time: no future facts leak into 2024-01-01
  const histEarly = getPitFactsAsOf("TEVA", "2024-01-01");
  assert.equal(histEarly.available, true);
  assert.equal(histEarly.historicalCoverageGap, true);
  assert.equal(histEarly.snapshotCaptureGap, true);
  assert.equal(histEarly.facts.length, 0);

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

  // Source registry & live quarantine summary
  const reg = getSourceRegistryAndQuality();
  assert.equal(reg.available, true);
  assert.ok(reg.sources.length >= 9);
  assert.ok(reg.openQuarantineCount >= 200);
  assert.ok((reg.quarantineByRule.REVENUE_CASH_SCALE_OUTLIER ?? 0) >= 1);
  assert.ok((reg.quarantineByRule.MISSING_CASH_MAJOR_FILER ?? 0) >= 2);

  // Trial versions available
  const tv = getTrialChanges("NCT06307652");
  assert.equal(tv.available, true);
  assert.ok(tv.versions.length >= 1);
});
