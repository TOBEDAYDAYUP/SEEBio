import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { PublicCompany } from "../lib/public-types";
import type { RegistryTrial } from "../lib/coverage-types";

const req = createRequire(import.meta.url);
const valuation = req("../lib/valuation.ts") as typeof import("../lib/valuation");
const finance = req("../lib/biotech-finance.ts") as typeof import("../lib/biotech-finance");

const {
  MODEL_VERSION,
  evaluateTrialOwnershipEligibility,
  isValidSpecificSourceUrl,
  runCompanyMcts,
} = valuation;

const VALID_URL =
  "https://www.sec.gov/Archives/edgar/data/1551152/000155115226000008/abbv-20251231.htm";

function makeCompany(id = "teva", ticker = "TEVA", cashUsd = 2e9): PublicCompany {
  return {
    id,
    ticker,
    name: `${ticker} Corp`,
    exchange: "NYSE",
    source: "https://example.com",
    drugs: [],
    filings: [],
    financials: {
      cik: 818686,
      period: "CY2026",
      revenueUsd: 16e9,
      operatingIncomeUsd: 2e9,
      netIncomeUsd: 1e9,
      rdUsd: 1e9,
      cashUsd,
      cashAvailableUsd: cashUsd,
      cashBasis: "unrestricted_reported",
      cashBasisUncertain: false,
      cashDate: "2026-09-30",
      source: "https://example.com",
    },
  };
}

function makeSelected(overrides: Record<string, unknown> = {}) {
  return {
    name: "Ibrutinib",
    armRole: "experimental",
    canonicalAsset: "ibrutinib",
    ownershipStatus: "co_commercialized_verified",
    rightsEvidenceTier: "verified_economic_rights" as const,
    evidenceStatus: "verified",
    economicShare: 0.5,
    costShare: 0.6,
    territory: "Worldwide",
    eligibleForValuation: true,
    basis: "ABBV FY2025 Form 10-K Note 6",
    partner: "AbbVie",
    sourceUrl: VALID_URL,
    accessionNumber: "0001551152-26-000008",
    disclosureDate: "2026-02-20",
    relevantSection: "Note 6",
    ...overrides,
  };
}

test("R4.2-01: evaluateTrialOwnershipEligibility fails closed on every missing/invalid field", () => {
  assert.equal(MODEL_VERSION, "p0-v4");

  const miss = evaluateTrialOwnershipEligibility({ id: "NCT1", ownershipAudit: null });
  assert.equal(miss.eligible, false);
  assert.equal(miss.reason, "ownership:missing_audit");

  const badSel = evaluateTrialOwnershipEligibility({
    id: "NCT2",
    ownershipAudit: { eligibleForValuation: true, selected: null, exclusionReason: null, interventions: [] },
  });
  assert.equal(badSel.eligible, false);
  assert.equal(badSel.reason, "ownership:missing_or_invalid_selected");

  const assoc = evaluateTrialOwnershipEligibility({
    id: "NCT3",
    ownershipAudit: {
      eligibleForValuation: true,
      selected: makeSelected({ rightsEvidenceTier: "verified_asset_association" }) as never,
      exclusionReason: null,
      interventions: [],
    },
  });
  assert.equal(assoc.eligible, false);
  assert.equal(assoc.category, "verified_asset_association");

  const homepage = evaluateTrialOwnershipEligibility({
    id: "NCT4",
    ownershipAudit: {
      eligibleForValuation: true,
      selected: makeSelected({ sourceUrl: "https://www.sec.gov/edgar/browse/?CIK=0000200406" }) as never,
      exclusionReason: null,
      interventions: [],
    },
  });
  assert.equal(homepage.eligible, false);
  assert.equal(homepage.reason, "ownership:invalid_source_url");

  const nullEcon = evaluateTrialOwnershipEligibility({
    id: "NCT5",
    ownershipAudit: {
      eligibleForValuation: true,
      selected: makeSelected({ economicShare: null }) as never,
      exclusionReason: null,
      interventions: [],
    },
  });
  assert.equal(nullEcon.eligible, false);
  assert.equal(nullEcon.reason, "ownership:invalid_economic_share");

  const nullCost = evaluateTrialOwnershipEligibility({
    id: "NCT6",
    ownershipAudit: {
      eligibleForValuation: true,
      selected: makeSelected({ costShare: null }) as never,
      exclusionReason: null,
      interventions: [],
    },
  });
  assert.equal(nullCost.eligible, false);
  assert.equal(nullCost.reason, "ownership:invalid_cost_share");

  const ok = evaluateTrialOwnershipEligibility({
    id: "NCT7",
    ownershipAudit: {
      eligibleForValuation: true,
      selected: makeSelected() as never,
      exclusionReason: null,
      interventions: [],
    },
  });
  assert.equal(ok.eligible, true);
  if (ok.eligible) {
    assert.equal(ok.economicShare, 0.5);
    assert.equal(ok.costShare, 0.6);
    assert.equal(ok.isHypotheticalAssumption, false);
  }
});

test("R4.2-01/02: hypothetical override is strictly opt-in, separated, and labeled user_assumption", () => {
  const assocTrial: RegistryTrial = {
    id: "NCT06807463",
    ticker: "teva",
    sponsor: "Teva",
    title: "TEV-53408 Vitiligo Study",
    date: "2026-12-01",
    status: "RECRUITING",
    phase: "PHASE2",
    source: "https://clinicaltrials.gov/study/NCT06807463",
    conditions: ["Vitiligo"],
    interventions: ["TEV-53408"],
    completion: "2028-01-01",
    certainty: "ESTIMATED",
    ownershipAudit: {
      eligibleForValuation: false,
      selected: null,
      trialRightsTier: "verified_asset_association",
      exclusionReason: "verified_asset_association_only",
      exclusionNote: "Excluded pending verified economic rights; does not imply zero value.",
      interventions: [
        {
          name: "TEV-53408",
          armRole: "experimental",
          canonicalAsset: "tev-53408",
          ownershipStatus: "unverified_encumbered_rights",
          rightsEvidenceTier: "verified_asset_association",
          evidenceStatus: "unverified",
          economicShare: null,
          costShare: null,
          eligibleForValuation: false,
          basis: "Royalty Pharma funding",
        },
      ],
    },
  };

  // Default verified run MUST exclude TEV-53408 -> unverified_pipeline_rights (never $0!)
  const defaultRun = runCompanyMcts(makeCompany(), [assocTrial], [], {
    asOf: "2026-12-22",
    budget: 64,
    paths: 20,
    seed: 7,
  });
  assert.equal(defaultRun.modelStatus, "unverified_pipeline_rights");
  assert.equal(defaultRun.pipelineMctsMeanUsd, null);
  assert.equal(defaultRun.programs.length, 0);
  assert.equal(defaultRun.containsHypotheticalAssumptions, false);
  assert.equal(defaultRun.rightsCoverage?.verifiedAssetAssociationTrials, 1);
  assert.equal(defaultRun.rightsCoverage?.valuationCoveragePct, 0);

  // Explicit hypothetical override MUST be tagged user_assumption & separated
  const hypoRun = runCompanyMcts(makeCompany(), [assocTrial], [], {
    asOf: "2026-12-22",
    budget: 64,
    paths: 20,
    seed: 7,
    hypotheticalRightsOverrides: {
      "tev-53408": { economicShare: 0.7, costShare: 0.5, basis: "Hypothetical analyst test" },
    },
  });
  assert.equal(hypoRun.modelStatus, "completed");
  assert.equal(hypoRun.containsHypotheticalAssumptions, true);
  assert.equal(hypoRun.hypotheticalProgramCount, 1);
  assert.equal(hypoRun.programs[0].rightsEvidenceTier, "user_assumption");
  assert.equal(hypoRun.programs[0].evidenceStatus, "user_assumption");
  assert.equal(hypoRun.programs[0].isHypotheticalAssumption, true);
  assert.equal(hypoRun.programs[0].ownershipSourceUrl, null);
});

test("R4.2-03: data/verified_asset_rights.json v2.0 has zero generic SEC browse homepages", () => {
  const regPath = path.resolve(process.cwd(), "data/verified_asset_rights.json");
  const reg = JSON.parse(fs.readFileSync(regPath, "utf8"));
  assert.equal(reg.version, "2.0");
  let verifiedCount = 0;
  for (const r of reg.rights) {
    if (r.sourceUrl !== null) {
      assert.equal(
        isValidSpecificSourceUrl(r.sourceUrl),
        true,
        `Invalid/generic sourceUrl on ${r.ticker}/${r.canonicalAsset}: ${r.sourceUrl}`,
      );
    }
    if (r.evidenceStatus === "verified") {
      verifiedCount++;
      assert.equal(r.rightsEvidenceTier, "verified_economic_rights");
      assert.ok(isValidSpecificSourceUrl(r.sourceUrl));
      assert.ok(r.accessionNumber && r.disclosureDate && r.relevantSection && r.territory);
      assert.ok(r.economicShare > 0 && r.economicShare <= 1);
      assert.ok(r.costShare >= 0 && r.costShare <= 1);
    } else {
      assert.equal(r.economicShare, null);
      assert.equal(r.costShare, null);
    }
  }
  assert.equal(verifiedCount, 11);
});

test("R4.2: unverified_pipeline_rights suppresses per-share bridge (never treats unknown rights as $0)", () => {
  const bridge = finance.computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 10e9,
    marketedProvenance: "model_estimate",
    riskAdjustedPipelineUsd: null,
    pipelineProvenance: "unavailable",
    netCashUsd: 2e9,
    cashProvenance: "verified",
    debtUsd: 1e9,
    debtProvenance: "verified",
    dilutedShares: 1e9,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(bridge.status, "suppressed");
  assert.equal(bridge.perShareUsd, null);
});
