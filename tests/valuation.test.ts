import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { PublicCompany } from "../lib/public-types";
import type { RegistryTrial } from "../lib/coverage-types";

const require = createRequire(import.meta.url);
const {
  classifyArchetype,
  formatQualityUsd,
  matchesHorizon,
  modelCompanyProducts,
  runCompanyMcts,
  wilsonCi95,
} = require("../lib/valuation.ts") as typeof import("../lib/valuation");

test("classifyArchetype distinguishes oncology, immunology, rare, and ANDA generics", () => {
  assert.equal(classifyArchetype("Lung carcinoma study", "NDA").name, "Oncology");
  assert.equal(classifyArchetype("Golimumab study in Ulcerative Colitis", "BLA").name, "Immunology");
  assert.equal(classifyArchetype("Metformin generic tablet", "ANDA").name, "Generic (ANDA)");
  assert.equal(classifyArchetype("Cystic fibrosis modulator", "NDA").name, "Rare / Orphan");
});

test("matchesHorizon filters patent expiry windows accurately", () => {
  const asOf = "2026-12-16";
  const nearDrug = {
    name: "NEARDRUG",
    applicant: "TEST",
    application: "123456",
    source: "https://example.com",
    status: "Rx",
    protectionExpiry: "2027-06-01",
  };
  const midDrug = {
    ...nearDrug,
    name: "MIDDRUG",
    protectionExpiry: "2030-01-01",
  };
  const expiredDrug = {
    ...nearDrug,
    name: "OLDDRUG",
    protectionExpiry: "2020-01-01",
  };

  assert.equal(matchesHorizon(nearDrug, "exp1", asOf), true);
  assert.equal(matchesHorizon(midDrug, "exp1", asOf), false);
  assert.equal(matchesHorizon(midDrug, "exp5", asOf), true);
  assert.equal(matchesHorizon(expiredDrug, "exp5", asOf), false);
  assert.equal(matchesHorizon(expiredDrug, "protected", asOf), false);
});

function makeVerifiedFixtureAudit(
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
    basis: "Synthetic verified test fixture.",
    sourceUrl:
      "https://www.sec.gov/Archives/edgar/data/1/000000000126000001/fixture-20260930.htm",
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

test("modelCompanyProducts and runCompanyMcts are finite and deterministic", () => {
  const company: PublicCompany = {
    id: "testbio",
    ticker: "TESTBIO",
    name: "Test Bio Inc",
    exchange: "NASDAQ",
    source: "https://www.nasdaq.com",
    filings: [],
    financials: {
      cik: 1,
      period: "CY2025",
      revenueUsd: 10_000_000_000,
      operatingIncomeUsd: 3_500_000_000,
      netIncomeUsd: 2_800_000_000,
      rdUsd: 1_800_000_000,
      cashUsd: 5_000_000_000,
      cashDate: "2025-09-30",
      source: "https://www.sec.gov",
    },
    drugs: [
      {
        name: "ONCOMAX",
        applicant: "TEST",
        application: "200001",
        applType: "BLA",
        ingredient: "ONCOMAB",
        status: "Rx",
        approvalDate: "2022-05-01",
        protectionExpiry: "2034-05-01",
        protectionKind: "BLA 12Y statutory",
        source: "https://example.com",
      },
      {
        name: "OLDTAB",
        applicant: "TEST",
        application: "070001",
        applType: "ANDA",
        ingredient: "GENERIC",
        status: "Rx",
        approvalDate: "2008-01-01",
        source: "https://example.com",
      },
    ],
  };
  const trials: RegistryTrial[] = [
    {
      id: "NCT09990001",
      ticker: "testbio",
      sponsor: "Test Bio Inc",
      title: "Phase 3 Oncology Study",
      date: "2026-12-01",
      status: "RECRUITING",
      phase: "PHASE3",
      source: "https://clinicaltrials.gov/study/NCT09990001",
      conditions: ["Lung Carcinoma"],
      interventions: ["TB-101"],
      completion: "2028-06-01",
      certainty: "ESTIMATED",
      ownershipAudit: makeVerifiedFixtureAudit("TB-101", "tb-101"),
    },
  ];

  const products = modelCompanyProducts(company, "2026-12-16");
  assert.equal(products.length, 2);
  const sumSales = products.reduce((s, p) => s + p.estSalesUsd, 0);
  assert.ok(Math.abs(sumSales - 10_000_000_000) < 1);

  const a = runCompanyMcts(company, trials, products, { seed: 77, paths: 30, budget: 128 });
  const b = runCompanyMcts(company, trials, products, { seed: 77, paths: 30, budget: 128 });
  assert.equal(a.pipelineMctsMeanUsd, b.pipelineMctsMeanUsd);
  assert.equal(a.mctsOptimalAction, b.mctsOptimalAction);
  assert.ok(Number.isFinite(a.commercialDcfUsd) && a.commercialDcfUsd > 0);
  assert.ok(Number.isFinite(a.cliff5ySalesUsd) && a.cliff5ySalesUsd === 0);
  assert.equal(a.rollouts, 128);
  assert.ok(a.programs[0].visitSharePct >= 0 && a.programs[0].visitSharePct <= 100);
});

test("biosimilar DEGEVMA-style drugs get Grade E when newly approved and never get false precision", () => {
  const company: PublicCompany = {
    id: "teva",
    ticker: "TEVA",
    name: "Teva",
    exchange: "NYSE",
    source: "https://example.com",
    filings: [],
    financials: {
      cik: 1,
      period: "CY2025",
      revenueUsd: 10_000_000_000,
      operatingIncomeUsd: 1_250_000_000,
      netIncomeUsd: 500_000_000,
      rdUsd: 900_000_000,
      cashUsd: 2_000_000_000,
      cashDate: "2025-09-30",
      source: "https://example.com",
    },
    drugs: [
      {
        name: "DEGEVMA",
        applicant: "TEVA",
        application: "761481",
        applType: "BLA",
        regulatoryPathway: "BLA 351(k) Interchangeable",
        referenceProduct: "Xgeva",
        status: "Rx",
        approvalDate: "2026-09-25",
        protectionExpiry: null,
        source: "https://example.com",
      },
      {
        name: "AJOVY",
        applicant: "TEVA",
        application: "761089",
        applType: "BLA",
        regulatoryPathway: "BLA 351(a)",
        status: "Rx",
        approvalDate: "2018-09-14",
        protectionExpiry: null,
        source: "https://example.com",
      },
    ],
  };

  const modeled = modelCompanyProducts(company, "2026-12-21");
  const degevma = modeled.find((m) => m.drug.name === "DEGEVMA")!;
  const ajovy = modeled.find((m) => m.drug.name === "AJOVY")!;

  assert.equal(degevma.isBiosimilar, true);
  assert.equal(degevma.qualityGrade, "E");
  assert.equal(degevma.estSalesUsd, 0);
  assert.equal(formatQualityUsd(degevma.estSalesUsd, degevma.qualityGrade), "N/A");

  assert.equal(ajovy.qualityGrade, "D");
  const formatted = formatQualityUsd(
    ajovy.estSalesUsd,
    ajovy.qualityGrade,
    ajovy.salesRangeLowUsd,
    ajovy.salesRangeHighUsd,
  );
  assert.match(formatted, /–/); // rounded range, never single 2-decimal point estimate
});

test("wilsonCi95 computes exact confidence bounds and standard error", () => {
  const ci = wilsonCi95(162, 1000);
  assert.ok(Math.abs(ci.ratePct - 16.2) < 0.01);
  assert.ok(Math.abs(ci.sePct - 1.165) < 0.02);
  assert.ok(ci.lowPct > 13.9 && ci.lowPct < 14.2);
  assert.ok(ci.highPct > 18.4 && ci.highPct < 18.7);
});

test("runCompanyMcts filters to active trials only and deduplicates sponsor compound codes", () => {
  const company: PublicCompany = {
    id: "teva",
    ticker: "TEVA",
    name: "Teva",
    exchange: "NYSE",
    source: "https://example.com",
    financials: {
      cik: 1,
      period: "CY2026",
      revenueUsd: 10e9,
      operatingIncomeUsd: 1e9,
      netIncomeUsd: 500e6,
      rdUsd: 900e6,
      cashUsd: 2_000_000_000,
      cashDate: "2026-09-30",
      source: "https://example.com",
    },
    filings: [],
    drugs: [],
  };
  const trials: RegistryTrial[] = [
    {
      id: "NCT1",
      ticker: "syn",
      sponsor: "Synthetic Bio",
      title: "Active Vitiligo Study of SYN-1001",
      date: "2026-12-01",
      status: "RECRUITING",
      phase: "PHASE2",
      source: "https://example.com",
      conditions: ["Vitiligo"],
      interventions: ["SYN-1001 Dose A"],
      completion: "2028-01-01",
      certainty: "ESTIMATED",
      ownershipAudit: makeVerifiedFixtureAudit("SYN-1001 Dose A", "syn-1001"),
    },
    {
      id: "NCT2",
      ticker: "syn",
      sponsor: "Synthetic Bio",
      title: "Another SYN-1001 Dose B Study",
      date: "2026-11-01",
      status: "ACTIVE_NOT_RECRUITING",
      phase: "PHASE2",
      source: "https://example.com",
      conditions: ["Celiac Disease"],
      interventions: ["SYN-1001"],
      completion: "2027-06-01",
      certainty: "ESTIMATED",
      ownershipAudit: makeVerifiedFixtureAudit("SYN-1001", "syn-1001"),
    },
    {
      id: "NCT3",
      ticker: "teva",
      sponsor: "Teva",
      title: "Legacy Completed Study",
      date: "2020-01-01",
      status: "COMPLETED",
      phase: "PHASE3",
      source: "https://example.com",
      conditions: ["Asthma"],
      interventions: ["OLDDRUG"],
      completion: "2019-01-01",
      certainty: "ACTUAL",
    },
    {
      id: "NCT4",
      ticker: "teva",
      sponsor: "Teva",
      title: "Healthy Volunteer PK Study",
      date: "2026-12-01",
      status: "RECRUITING",
      phase: "PHASE1",
      source: "https://example.com",
      conditions: ["Healthy"],
      interventions: ["TEV-99999"],
      completion: "2027-03-01",
      certainty: "ESTIMATED",
    },
  ];
  const res = runCompanyMcts(company, trials, [], {
    budget: 128,
    paths: 30,
    seed: 11,
    asOf: "2026-12-22",
  });
  assert.equal(res.modelStatus, "completed");
  assert.equal(res.programs.length, 1);
  assert.match(res.programs[0].label, /SYN-1001/);
  assert.equal(res.excludedPrograms.excludedInactive, 1);
  assert.equal(res.excludedPrograms.excludedHealthyPk, 1);
  assert.equal(res.excludedPrograms.excludedDuplicateStem, 1);

  // ChatGPT reproduction check: raw unverified TEV-53408 without ownershipAudit MUST be excluded
  const unverifiedRes = runCompanyMcts(
    company,
    [
      {
        id: "NCT06807463",
        ticker: "teva",
        sponsor: "Teva",
        title: "TEV-53408 Study",
        date: "2026-12-01",
        status: "RECRUITING",
        phase: "PHASE2",
        source: "https://clinicaltrials.gov/study/NCT06807463",
        conditions: ["Vitiligo"],
        interventions: ["TEV-53408"],
        completion: "2028-01-01",
        certainty: "ESTIMATED",
      },
    ],
    [],
    { budget: 128, paths: 30, seed: 11, asOf: "2026-12-22" },
  );
  assert.equal(unverifiedRes.modelStatus, "unverified_pipeline_rights");
  assert.equal(unverifiedRes.programs.length, 0);
  assert.equal(unverifiedRes.pipelineMctsMeanUsd, null);
});
