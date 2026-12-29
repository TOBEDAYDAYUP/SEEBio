import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { RegistryTrial } from "../lib/coverage-types";
import type { PublicCompany } from "../lib/public-types";

const {
  CASH_STALE_THRESHOLD_DAYS,
  MODEL_VERSION,
  assessCashFreshness,
  computeRdBudget,
  runCompanyMcts,
  stepLedgerOnce,
} = createRequire(import.meta.url)(
  "../lib/valuation.ts",
) as typeof import("../lib/valuation");

function makeCompany(cashUsd: number | null, cashDate: string | null): PublicCompany {
  return {
    id: "test",
    ticker: "TEST",
    name: "Test Bio Inc.",
    exchange: "NASDAQ",
    source: "https://example.com",
    financials: {
      cik: 123456,
      period: "CY2026",
      revenueUsd: 100e6,
      operatingIncomeUsd: -20e6,
      netIncomeUsd: -25e6,
      rdUsd: 40e6,
      cashUsd,
      cashDate,
      cashPeriod: "CY2026Q3",
      cashFiledDate: null,
      currency: "USD",
      fetchedAt: "2026-12-22T00:00:00Z",
      shortTermInvUsd: null,
      shortTermInvDate: null,
      ocfQUsd: null,
      ocfQPeriod: null,
      ocf4qAvgUsd: null,
      sharesOutstanding: null,
      sharesDate: null,
      sharesKind: null,
      source: "https://data.sec.gov",
    },
    drugs: [],
    filings: [],
  };
}

function makeVerifiedAudit(
  name: string,
  canonicalAsset: string,
  economicShare = 1,
  costShare = 1,
) {
  const sel = {
    name,
    armRole: "experimental",
    canonicalAsset,
    ownershipStatus:
      economicShare === 1 ? "verified_wholly_owned" : "co_developed_verified",
    rightsEvidenceTier: "verified_economic_rights" as const,
    evidenceStatus: "verified",
    economicShare,
    costShare,
    territory: "Worldwide",
    eligibleForValuation: true,
    basis: "Synthetic verified SEC filing test fixture.",
    sourceUrl:
      "https://www.sec.gov/Archives/edgar/data/1/000000000126000001/test-20260930.htm",
    accessionNumber: "0000000001-26-000001",
    disclosureDate: "2026-11-01",
    relevantSection: "Note 3 (Collaborations)",
  };
  return {
    eligibleForValuation: true,
    selected: sel,
    trialRightsTier: "verified_economic_rights" as const,
    exclusionReason: null,
    exclusionNote: null,
    interventions: [sel],
  };
}

function makeActiveTrial(id = "NCT00000001"): RegistryTrial {
  return {
    id,
    ticker: "TEST",
    sponsor: "Test Bio Inc.",
    title: "Phase 3 study in solid tumor oncology",
    status: "RECRUITING",
    phase: "PHASE3",
    date: "2026-12-01",
    source: `https://clinicaltrials.gov/study/${id}`,
    completion: "2027-12-01",
    certainty: "ESTIMATED",
    conditions: ["Solid Tumor"],
    interventions: ["TB-101"],
    ownershipAudit: makeVerifiedAudit("TB-101", "tb-101"),
  };
}

test("Task 01: computeRdBudget removes synthetic floors, caps, and fallbacks", () => {
  const base50m = computeRdBudget(50e6, { allocationRatio: 0.45 });
  assert.equal(base50m.status, "ok");
  assert.equal(base50m.budgetUsd, 22.5e6);
  assert.ok(base50m.budgetUsd! <= 50e6);

  const tight50m = computeRdBudget(50e6, {
    allocationRatio: 0.45,
    tightMultiplier: 0.5,
  });
  assert.equal(tight50m.budgetUsd, 11.25e6);

  const huge = computeRdBudget(20e9, { allocationRatio: 0.45 });
  assert.equal(huge.budgetUsd, 9e9); // No $4.5B cap

  const tiny = computeRdBudget(284_000, { allocationRatio: 0.45 });
  assert.equal(tiny.budgetUsd, 127_800); // No $180M floor

  const zero = computeRdBudget(0, { allocationRatio: 0.45 });
  assert.equal(zero.status, "ok");
  assert.equal(zero.budgetUsd, 0);

  const missing = computeRdBudget(null, {
    allocationRatio: 0.45,
    tightMultiplier: 0.5,
  });
  assert.equal(missing.status, "unavailable_cash");
  assert.equal(missing.budgetUsd, null);

  const negative = computeRdBudget(-10e6, { allocationRatio: 0.45 });
  assert.equal(negative.status, "data_anomaly");
  assert.equal(negative.budgetUsd, null);

  const withFinancing = computeRdBudget(10e6, {
    allocationRatio: 0.45,
    externalFinancingUsd: 20e6,
  });
  assert.equal(withFinancing.budgetUsd, 24.5e6);
});

test("Task 02: assessCashFreshness rejects future disclosures and flags >180d stale cash", () => {
  const fresh = assessCashFreshness("2026-09-30", "2026-12-22");
  assert.equal(fresh.isStale, false);
  assert.equal(fresh.futureDisclosure, false);
  assert.equal(fresh.ageDays, 83);

  const stale = assessCashFreshness("2025-12-31", "2026-12-22");
  assert.equal(stale.isStale, true);
  assert.ok((stale.ageDays ?? 0) > CASH_STALE_THRESHOLD_DAYS);

  const future = assessCashFreshness("2026-12-31", "2026-12-22");
  assert.equal(future.isStale, true);
  assert.equal(future.futureDisclosure, true);
});

test("Task 03: stepLedgerOnce keeps 10Y commercial DCF strictly out of spendable cash", () => {
  const programs = [
    {
      stageCostUsd: [10e6, 20e6, 94e6, 10e6] as [number, number, number, number],
      stageDurationQ: [1, 1, 1, 1] as [number, number, number, number],
      stagePos: [1, 1, 1, 1] as [number, number, number, number],
      payout: 1_000e6,
    },
  ];
  const df = Array.from({ length: 10 }, (_, q) => Math.pow(1.1, -q / 4));
  // Start with $100M cash, program already in registration (k=3) with 1Q remaining
  const step1 = stepLedgerOnce(
    { q: 0, cash: 100e6, jobs: [[3, 1]], ruined: false },
    -1,
    programs,
    () => true,
    { overhead: 4e6, costMult: 1, delayAddQ: 0, df, assetSalePct: 0 },
  );
  // Spendable cash drops by overhead ($4M) and does NOT receive the $1B 10Y DCF!
  assert.equal(step1.cashInflow, 0);
  assert.equal(step1.valuationIncome, 1_000e6);
  assert.equal(step1.nextState.cash, 96e6);
  assert.equal(step1.nextState.jobs[0][0], 4); // Approved
  // Valuation reward gets discounted $1B at q+1 minus discounted overhead at q
  assert.ok(Math.abs(step1.reward - (1_000e6 * df[1] - 4e6 * df[0])) < 1);

  // Explicit 50% asset sale scenario credits only 50% to cash
  const saleStep = stepLedgerOnce(
    { q: 0, cash: 100e6, jobs: [[3, 1]], ruined: false },
    -1,
    programs,
    () => true,
    { overhead: 4e6, costMult: 1, delayAddQ: 0, df, assetSalePct: 0.5 },
  );
  assert.equal(saleStep.cashInflow, 500e6);
  assert.equal(saleStep.nextState.cash, 596e6);

  // Spending remaining cash triggers shortfall on next quarter even after approval
  const spendStep = stepLedgerOnce(
    { q: 0, cash: 100e6, jobs: [[2, 0]], ruined: false },
    0,
    programs,
    () => true,
    { overhead: 4e6, costMult: 1, delayAddQ: 0, df, assetSalePct: 0 },
  );
  assert.equal(spendStep.nextState.cash, 2e6);
  assert.equal(spendStep.shortfallTriggered, true);
  const nextStep = stepLedgerOnce(
    spendStep.nextState,
    -1,
    programs,
    () => true,
    { overhead: 4e6, costMult: 1, delayAddQ: 0, df, assetSalePct: 0 },
  );
  assert.equal(nextStep.nextState.ruined, true);
});

test("Task 05: runCompanyMcts distinguishes non-completed statuses from 0% risk", () => {
  const trials = [makeActiveTrial()];

  const missingCash = runCompanyMcts(makeCompany(null, null), trials, [], {
    asOf: "2026-12-22",
  });
  assert.equal(missingCash.modelVersion, MODEL_VERSION);
  assert.equal(missingCash.modelStatus, "unavailable_cash");
  assert.equal(missingCash.cashDepletionRatePct, null);
  assert.equal(missingCash.pipelineMctsMeanUsd, null);
  assert.equal(missingCash.cashBudgetUsd, null);

  const negCash = runCompanyMcts(makeCompany(-5e6, "2026-09-30"), trials, [], {
    asOf: "2026-12-22",
  });
  assert.equal(negCash.modelStatus, "data_anomaly");
  assert.equal(negCash.cashDepletionRatePct, null);

  const staleCash = runCompanyMcts(makeCompany(50e6, "2025-12-31"), trials, [], {
    asOf: "2026-12-22",
  });
  assert.equal(staleCash.modelStatus, "stale_cash");
  assert.equal(staleCash.cashDepletionRatePct, null);

  const overridden = runCompanyMcts(makeCompany(50e6, "2025-12-31"), trials, [], {
    asOf: "2026-12-22",
    allowStaleCash: true,
    budget: 64,
    paths: 20,
  });
  assert.equal(overridden.modelStatus, "completed");
  assert.equal(overridden.cashBudgetUsd, 22.5e6);

  const noPrograms = runCompanyMcts(makeCompany(100e6, "2026-09-30"), [], [], {
    asOf: "2026-12-22",
  });
  assert.equal(noPrograms.modelStatus, "no_active_programs");
  assert.equal(noPrograms.cashDepletionRatePct, null);
  assert.equal(noPrograms.pipelineMctsMeanUsd, null);
});
