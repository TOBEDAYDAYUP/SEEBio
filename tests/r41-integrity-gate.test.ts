import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { PriceBar } from "../lib/event-study";
import type { PublicCompany } from "../lib/public-types";
import type { RegistryTrial } from "../lib/coverage-types";

const req = createRequire(import.meta.url);
const finance = req("../lib/biotech-finance.ts") as typeof import("../lib/biotech-finance");
const es = req("../lib/event-study.ts") as typeof import("../lib/event-study");
const valuation = req("../lib/valuation.ts") as typeof import("../lib/valuation");

const {
  computeCashRunway,
  computePerShareBridge,
  resolveAvailableCashForValuation,
  resolveDebtForValuation,
} = finance;
const { computeEventWindowStudy, serializeEventStudyRow } = es;
const { MODEL_VERSION, modelCompanyProducts, runCompanyMcts } = valuation;

// --- 1. Debt Completeness (partial_component_only) ---

test("R4.1 Debt: partial_component_only excluded from default valuation while preserving LT/ST", () => {
  const res = resolveDebtForValuation({
    totalDebtUsd: null,
    debtDate: "2026-09-30",
    debtLtUsd: 838_884_000,
    debtStUsd: 40_000_000,
    debtCompleteness: "partial_component_only",
    debtIsStale: false,
    asOf: "2026-12-22",
  });
  assert.equal(res.completeness, "partial_component_only");
  assert.equal(res.eligibility, "partial_excluded");
  assert.equal(res.valuationEligible, false);
  assert.equal(res.valuationDebtUsd, null);
  assert.equal(res.historicalLtUsd, 838_884_000);
  assert.equal(res.historicalStUsd, 40_000_000);
  assert.match(res.exclusionReason || "", /partial_component_only/);
});

// --- 2. Restricted Cash Integrity & Cash Basis ---

test("R4.1 Cash: unrestricted_reported never double-deducts separate restricted cash (APUS/JNJ)", () => {
  const res = resolveAvailableCashForValuation({
    cashUsd: 17_912,
    cashDate: "2026-09-30",
    cashBasis: "unrestricted_reported",
    restrictedCashUsd: 8_000_000,
    restrictedCashDate: "2026-09-30",
  });
  assert.equal(res.uncertain, false);
  assert.equal(res.availableCashUsd, 17_912);
  assert.equal(res.restrictedDeductedUsd, 0);
  assert.equal(res.provenance, "verified");
});

test("R4.1 Cash: includes_restricted rejects cross-period restricted cash subtraction", () => {
  const res = resolveAvailableCashForValuation({
    cashUsd: 100_000_000,
    cashDate: "2026-09-30",
    cashBasis: "includes_restricted",
    restrictedCashUsd: 25_000_000,
    restrictedCashDate: "2025-12-31",
  });
  assert.equal(res.uncertain, true);
  assert.equal(res.availableCashUsd, null);
  assert.match(res.reason || "", /does not match/);
});

test("R4.1 Cash: includes_restricted with missing restricted cash never defaults to 0", () => {
  const runway = computeCashRunway({
    cashUsd: 50_000_000,
    cashDate: "2026-09-30",
    cashBasis: "includes_restricted",
    restrictedCashUsd: null,
    ocfLatestQUsd: -10_000_000,
    ocfQPeriod: "2026-09-30",
    asOf: "2026-12-22",
  });
  assert.equal(runway.status, "uncertain_cash_basis");
  assert.equal(runway.effectiveLiquidityUsd, null);
  assert.equal(runway.runwayMonthsLatest, null);
  assert.equal(runway.cashBasisUncertain, true);

  const bridge = computePerShareBridge({
    valuationDate: "2026-12-22",
    marketedPvUsd: 100e6,
    riskAdjustedPipelineUsd: 50e6,
    netCashUsd: null,
    cashBasisUncertain: true,
    cashUncertaintyReason: runway.note,
    debtUsd: 10e6,
    debtProvenance: "verified",
    dilutedShares: 10e6,
    sharesKind: "DilutedWeightedAvg",
  });
  assert.equal(bridge.status, "suppressed");
  assert.equal(bridge.perShareUsd, null);
});

test("R4.1 Cash: uncertain_cash_basis pauses runCompanyMcts", () => {
  const company: PublicCompany = {
    id: "tst",
    ticker: "TST",
    name: "Test Co",
    exchange: "NASDAQ",
    source: "https://example.com",
    drugs: [],
    filings: [],
    financials: {
      cik: 1,
      period: "CY2026",
      revenueUsd: null,
      operatingIncomeUsd: null,
      netIncomeUsd: null,
      rdUsd: null,
      cashUsd: 100e6,
      cashDate: "2026-09-30",
      cashBasis: "includes_restricted",
      cashAvailableUsd: null,
      cashBasisUncertain: true,
      source: "https://example.com",
    },
  };
  const mcts = runCompanyMcts(company, [], [], { asOf: "2026-12-22", paths: 20, budget: 32 });
  assert.equal(mcts.modelVersion, MODEL_VERSION);
  assert.equal(MODEL_VERSION, "p0-v4");
  assert.equal(mcts.modelStatus, "uncertain_cash_basis");
  assert.equal(mcts.cashBudgetUsd, null);
  assert.equal(mcts.cashDepletionRatePct, null);
});

// --- 3. Pipeline Ownership Integrity (TS mirror) ---

test("R4.1 Ownership: excludes comparator/third-party/unverified trials and applies economicShare", () => {
  const company: PublicCompany = {
    id: "jnj",
    ticker: "JNJ",
    name: "Johnson & Johnson",
    exchange: "NYSE",
    source: "https://example.com",
    drugs: [],
    filings: [],
    financials: {
      cik: 200406,
      period: "CY2025",
      revenueUsd: 90e9,
      operatingIncomeUsd: 25e9,
      netIncomeUsd: 20e9,
      rdUsd: 15e9,
      cashUsd: 16.91e9,
      cashAvailableUsd: 16.91e9,
      cashBasis: "unrestricted_reported",
      cashBasisUncertain: false,
      cashDate: "2026-09-27",
      source: "https://example.com",
    },
  };
  const trials: RegistryTrial[] = [
    {
      id: "NCT1",
      ticker: "jnj",
      sponsor: "Janssen",
      title: "Active comparator study",
      date: "2026-12-01",
      status: "RECRUITING",
      phase: "PHASE3",
      source: "https://clinicaltrials.gov/study/NCT1",
      conditions: ["Psoriasis"],
      interventions: ["Etanercept"],
      completion: "2028-01-01",
      certainty: "ESTIMATED",
      ownershipAudit: {
        eligibleForValuation: false,
        selected: null,
        exclusionReason: "comparator_or_background_only",
        interventions: [],
      },
    },
    {
      id: "NCT2",
      ticker: "jnj",
      sponsor: "Janssen",
      title: "Co-dev study",
      date: "2026-12-01",
      status: "RECRUITING",
      phase: "PHASE3",
      source: "https://clinicaltrials.gov/study/NCT2",
      conditions: ["Multiple Myeloma"],
      interventions: ["Cilta-cel"],
      completion: "2028-01-01",
      certainty: "ESTIMATED",
      ownershipAudit: {
        eligibleForValuation: true,
        selected: {
          name: "Cilta-cel",
          armRole: "experimental",
          canonicalAsset: "cilta-cel",
          ownershipStatus: "co_developed_verified",
          rightsEvidenceTier: "verified_economic_rights",
          evidenceStatus: "verified",
          economicShare: 0.5,
          costShare: 0.5,
          territory: "Worldwide ex-Greater China",
          eligibleForValuation: true,
          basis: "50/50 split with Legend Biotech",
          partner: "Legend Biotech",
          sourceUrl:
            "https://www.sec.gov/Archives/edgar/data/1801198/000180119826000008/legn-20251231.htm",
          accessionNumber: "0001801198-26-000008",
          disclosureDate: "2026-03-10",
          relevantSection: "Item 4.B (Janssen Collaboration)",
        },
        exclusionReason: null,
        interventions: [],
      },
    },
    {
      id: "NCT3",
      ticker: "jnj",
      sponsor: "Janssen",
      title: "Duplicate canonical alias study",
      date: "2026-11-01",
      status: "RECRUITING",
      phase: "PHASE2",
      source: "https://clinicaltrials.gov/study/NCT3",
      conditions: ["Multiple Myeloma"],
      interventions: ["JNJ-68284528"],
      completion: "2029-01-01",
      certainty: "ESTIMATED",
      ownershipAudit: {
        eligibleForValuation: true,
        selected: {
          name: "JNJ-68284528",
          armRole: "experimental",
          canonicalAsset: "cilta-cel",
          ownershipStatus: "co_developed_verified",
          rightsEvidenceTier: "verified_economic_rights",
          evidenceStatus: "verified",
          economicShare: 0.5,
          costShare: 0.5,
          territory: "Worldwide ex-Greater China",
          eligibleForValuation: true,
          basis: "50/50 split with Legend Biotech",
          sourceUrl:
            "https://www.sec.gov/Archives/edgar/data/1801198/000180119826000008/legn-20251231.htm",
          accessionNumber: "0001801198-26-000008",
          disclosureDate: "2026-03-10",
          relevantSection: "Item 4.B (Janssen Collaboration)",
        },
        exclusionReason: null,
        interventions: [],
      },
    },
  ];
  const prods = modelCompanyProducts(company, "2026-12-22");
  const fullTrial: RegistryTrial = {
    ...trials[1],
    id: "NCT2_FULL",
    ownershipAudit: {
      ...trials[1].ownershipAudit!,
      selected: { ...trials[1].ownershipAudit!.selected!, economicShare: 1.0, costShare: 1.0 },
    },
  };
  const mctsSplit = runCompanyMcts(company, trials, prods, { asOf: "2026-12-22", paths: 20, budget: 32 });
  const mctsFull = runCompanyMcts(company, [fullTrial], prods, { asOf: "2026-12-22", paths: 20, budget: 32 });
  assert.equal(mctsSplit.programs.length, 1);
  assert.equal(mctsSplit.excludedPrograms.excludedComparatorOrBackground, 1);
  assert.equal(mctsSplit.excludedPrograms.excludedDuplicateStem, 1);
  assert.equal(mctsSplit.programs[0].canonicalAsset, "cilta-cel");
  assert.equal(mctsSplit.programs[0].economicShare, 0.5);
  assert.ok(Math.abs(mctsSplit.programs[0].peakSalesUsd - 0.5 * mctsFull.programs[0].peakSalesUsd) < 1);
});

// --- 4. P1 Event Calendar Boundary (Codex P2 #5081315362) ---

function makeBars(dates: string[]): PriceBar[] {
  return dates.map((d, i) => ({ date: d, close: 100 + i, volume: 1000 }));
}

test("R4.1 Event Boundary: out-of-calendar past event (2020-01-02) NEVER clipped to index 0, post-calendar event (2026-12-21) counted", () => {
  const cal = [
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
    "2026-12-10",
    "2026-12-11",
    "2026-12-14",
    "2026-12-15",
    "2026-12-16",
    "2026-12-17",
    "2026-12-18",
  ];
  const study = computeEventWindowStudy(makeBars(cal), "2026-12-09", {
    eventId: "focal",
    tradingCalendarDates: cal,
    calendarVerified: true,
    otherEvents: [
      { id: "distant_past", date: "2020-01-02" },
      { id: "just_after", date: "2026-12-21" },
      { id: "distant_future", date: "2027-06-01" },
    ],
  });
  assert.equal(study.calendarVerified, true);
  assert.equal(study.overlapCalendarCoverage, "extended_unverified_boundary");
  assert.deepEqual(study.overlappingEventIds, ["just_after"]);
  assert.equal(study.overlappingEvents, 1);
  assert.ok(study.overlapUncertainty && study.overlapUncertainty.includes("2026-12-07"));

  const serialized = serializeEventStudyRow(study);
  assert.equal(serialized.overlapCalendarCoverage, "extended_unverified_boundary");
  assert.equal(serialized.overlappingEvents, 1);
});

test("R4.1 Event Boundary: full ±20 verified calendar has full_verified coverage and no boundary uncertainty", () => {
  const cal: string[] = [];
  const cur = new Date(Date.UTC(2026, 9, 1));
  while (cal.length < 45) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) cal.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  const focalDate = cal[22];
  const study = computeEventWindowStudy(makeBars(cal), focalDate, {
    eventId: "focal",
    tradingCalendarDates: cal,
    calendarVerified: true,
    otherEvents: [
      { id: "near", date: cal[25] },
      { id: "far_past", date: "2020-01-02" },
    ],
  });
  assert.equal(study.overlapCalendarCoverage, "full_verified");
  assert.deepEqual(study.overlappingEventIds, ["near"]);
  assert.equal(study.overlapUncertainty, null);
});

test("R4.1 Event Boundary: weekend before t0-20 and after-hours on t0-21 align to t0-20 and overlap; t0-21 intraday excluded", () => {
  // Build 41 weekday trading days starting Monday 2026-11-02 (indices 0..40, t0 at 20 = 2026-11-30)
  // t0 - 20 = index 0 = 2026-11-02 (Monday); prior weekend = Sat 2026-10-31 / Sun 2026-11-01; t0 - 21 = Fri 2026-10-30
  const cal: string[] = [];
  const cur = new Date(Date.UTC(2026, 10, 2)); // 2026-11-02 (Monday)
  while (cal.length < 41) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) cal.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  const focalDate = cal[20];
  const study = computeEventWindowStudy(makeBars(cal), focalDate, {
    eventId: "focal",
    tradingCalendarDates: cal,
    calendarVerified: true,
    otherEvents: [
      { id: "sunday_before_t0_minus_20", date: "2026-11-01" }, // aligns forward -> Mon 2026-11-02 (t0-20, distance 20)
      { id: "fri_after_hours_t0_minus_21", date: "2026-10-30", afterHours: true }, // aligns forward -> Mon 2026-11-02 (t0-20, distance 20)
      { id: "fri_intraday_t0_minus_21", date: "2026-10-30", afterHours: false }, // stays at Fri 2026-10-30 (t0-21, distance 21)
    ],
  });
  assert.equal(study.overlapCalendarCoverage, "full_verified");
  assert.deepEqual(
    study.overlappingEventIds.slice().sort(),
    ["fri_after_hours_t0_minus_21", "sunday_before_t0_minus_20"],
  );
  assert.equal(study.overlappingEvents, 2);
});
