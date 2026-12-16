import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { PublicCompany } from "../lib/public-types";
import type { RegistryTrial } from "../lib/coverage-types";

const require = createRequire(import.meta.url);
const {
  classifyArchetype,
  matchesHorizon,
  modelCompanyProducts,
  runCompanyMcts,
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
