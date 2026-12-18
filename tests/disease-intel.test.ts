import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { Coverage } from "../lib/coverage-types";

const require = createRequire(import.meta.url);
const {
  buildDiseaseDetail,
  buildDiseaseDirectory,
  classifyTreatmentDirection,
  projectPatients,
} = require("../lib/disease-intel.ts") as typeof import("../lib/disease-intel");
const { modelCompanyProducts } = require("../lib/valuation.ts") as typeof import("../lib/valuation");

const sampleCoverage: Coverage = {
  asOf: "2026-12-16",
  prices: {
    lly: [
      { date: "2026-12-03", close: 1390, currency: "USD", source: "https://example.com" },
      { date: "2026-12-04", close: 1424, currency: "USD", source: "https://example.com" },
    ],
  },
  companies: [
    {
      id: "lly",
      ticker: "LLY",
      name: "Eli Lilly and Company",
      exchange: "NYSE",
      source: "https://example.com",
      filings: [],
      financials: {
        cik: 1,
        period: "CY2025",
        revenueUsd: 45_000_000_000,
        operatingIncomeUsd: 16_000_000_000,
        netIncomeUsd: 12_000_000_000,
        rdUsd: 10_000_000_000,
        cashUsd: 5_000_000_000,
        cashDate: "2025-12-31",
        source: "https://sec.gov",
      },
      drugs: [
        {
          name: "ZEPBOUND",
          applicant: "ELI LILLY AND CO",
          application: "217806",
          applType: "NDA",
          ingredient: "TIRZEPATIDE",
          status: "Rx",
          approvalDate: "2023-11-08",
          protectionExpiry: "2036-01-01",
          protectionKind: "Orange Book",
          source: "https://fda.gov",
        },
      ],
    },
  ],
  trials: [
    {
      id: "NCT10000001",
      ticker: "lly",
      sponsor: "Eli Lilly",
      title: "Phase 3 Study of Retatrutide in Obesity",
      date: "2026-12-01",
      status: "RECRUITING",
      phase: "PHASE3",
      source: "https://clinicaltrials.gov/study/NCT10000001",
      conditions: ["Obesity", "Healthy Volunteers"],
      interventions: ["Retatrutide", "Placebo"],
      completion: "2027-06-01",
      certainty: "ESTIMATED",
    },
    {
      id: "NCT10000002",
      ticker: "lly",
      sponsor: "Eli Lilly",
      title: "Phase 2 Study in NSCLC",
      date: "2026-12-02",
      status: "RECRUITING",
      phase: "PHASE2",
      source: "https://clinicaltrials.gov/study/NCT10000002",
      conditions: ["NSCLC", "Non-Small Cell Lung Cancer"],
      interventions: ["Osimertinib"],
      completion: "2028-01-01",
      certainty: "ESTIMATED",
    },
  ],
};

test("classifyTreatmentDirection distinguishes GLP-1, ADC/Bispecific, Cell/Gene/RNA, and Small Molecule", () => {
  assert.equal(classifyTreatmentDirection("Tirzepatide oral GLP-1"), "glp1-incretin");
  assert.equal(classifyTreatmentDirection("Amivantamab bispecific ADC", "BLA"), "adc-bispecific");
  assert.equal(classifyTreatmentDirection("Osimertinib EGFR inhibitor tablet", "NDA"), "small-molecule");
  assert.equal(classifyTreatmentDirection("Eteplirsen antisense RNA", "NDA"), "cell-gene-rna");
});

test("buildDiseaseDirectory filters Healthy Volunteers and merges NSCLC aliases", () => {
  const dir = buildDiseaseDirectory(sampleCoverage);
  assert.equal(dir.some((d) => /healthy/i.test(d.name)), false);
  const nsclc = dir.find((d) => d.slug === "non-small-cell-lung-cancer");
  assert.ok(nsclc);
  assert.equal(nsclc.trialCount, 1);

  const obesity = dir.find((d) => d.slug === "obesity");
  assert.ok(obesity);
  assert.equal(obesity.approvedDrugCount, 1);
  assert.ok(obesity.estAnnualMarketUsd > 0);
});

test("buildDiseaseDetail returns epidemiology projections, matched drugs, and competitors", () => {
  const detail = buildDiseaseDetail(sampleCoverage, "obesity", modelCompanyProducts);
  assert.ok(detail);
  assert.equal(detail.group.name, "Obesity & Weight Management");
  assert.ok(detail.projected10YPatients > detail.group.usPrevalence);
  assert.equal(detail.matchedProducts.length, 1);
  assert.equal(detail.matchedProducts[0].modeled.drug.name, "ZEPBOUND");
  assert.ok(detail.matchedProducts[0].modeled.estSalesUsd > 0);
  assert.equal(detail.competitors[0].company.ticker, "LLY");
  assert.equal(
    projectPatients(1_000_000, 2, 10, 1) > 1_200_000,
    true,
  );
});
