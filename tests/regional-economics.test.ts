import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import type { RegionalRightSpec } from "../lib/regional-economics";

const require = createRequire(import.meta.url);
const {
  ALL_CANONICAL_REGIONS,
  computeProgressiveTieredRoyalties,
  computeRegionalWaterfall,
  expandTerritory,
  isScalarCompatibilityAllowed,
  resolveTerritories,
} = require("../lib/regional-economics.ts");

test("expandTerritory handles Worldwide ex-US, Greater China, Europe, and North America", () => {
  const exUs = expandTerritory("WORLDWIDE_EX_US");
  assert.equal(exUs.includes("US"), false);
  assert.equal(exUs.length, ALL_CANONICAL_REGIONS.length - 1);
  assert.deepEqual(expandTerritory("GREATER_CHINA"), ["CN", "HK_MO_TW"]);
  assert.deepEqual(expandTerritory("EUROPE"), ["EU", "UK", "OTHER_EUROPE"]);
  assert.deepEqual(expandTerritory("NORTH_AMERICA"), ["US", "CA"]);
});

test("resolveTerritories prevents double-counting US vs North America & China vs Greater China", () => {
  const rights: RegionalRightSpec[] = [
    {
      rightId: "r-na",
      agreementId: "a1",
      drugId: "drug-x",
      indicationId: "ALL",
      territoryCode: "NORTH_AMERICA",
      rightsHolder: "CO1",
      counterparty: "BIG",
      interestType: "sales_based_royalty",
      royaltyTiers: [{ salesFloorUsd: 0, salesCeilingUsd: null, rateLowPct: 10, rateHighPct: 10, disclosureStatus: "CONTRACT_DISCLOSED" }],
      verificationStatus: "VERIFIED",
      disclosureStatus: "CONTRACT_DISCLOSED",
    },
    {
      rightId: "r-us",
      agreementId: "a2",
      drugId: "drug-x",
      indicationId: "ALL",
      territoryCode: "US",
      rightsHolder: "CO1",
      counterparty: "BIG",
      interestType: "profit_sharing",
      profitSharePct: 50,
      verificationStatus: "VERIFIED",
      disclosureStatus: "CONTRACT_DISCLOSED",
    },
  ];
  const res = resolveTerritories({ drugId: "drug-x", asOf: "2026-12-31", rights });
  // More specific US (span=1) beats North America (span=2); CA keeps North America!
  assert.equal(res.byRegion.US?.rightId, "r-us");
  assert.equal(res.byRegion.CA?.rightId, "r-na");
  assert.ok(res.issues.some((i: { code: string; region?: string }) => i.code === "DOUBLE_COUNTING_PREVENTED" && i.region === "US"));
  assert.ok(res.uncoveredRegions.includes("EU"));
  assert.ok(res.issues.some((i: { code: string }) => i.code === "MISSING_TERRITORY"));
});

test("resolveTerritories flags equal-rank ownership conflicts without guessing", () => {
  const rBase: RegionalRightSpec = {
    rightId: "r1",
    agreementId: "a1",
    drugId: "d1",
    indicationId: "ALL",
    territoryCode: "EU",
    rightsHolder: "CO1",
    counterparty: "P1",
    interestType: "profit_sharing",
    profitSharePct: 50,
    effectiveDate: "2025-01-01",
    precedenceRank: 10,
    verificationStatus: "VERIFIED",
    disclosureStatus: "CONTRACT_DISCLOSED",
  };
  const res = resolveTerritories({
    drugId: "d1",
    asOf: "2026-12-31",
    rights: [rBase, { ...rBase, rightId: "r2", counterparty: "P2" }],
  });
  assert.equal(res.byRegion.EU, null);
  assert.equal(res.conflicts.EU.length, 2);
  assert.ok(res.issues.some((i: { code: string; region?: string }) => i.code === "OWNERSHIP_CONFLICT" && i.region === "EU"));
});

test("profit sharing is 50% of Eligible Profit (NOT 50% of Net Sales) and avoids double cost deduction", () => {
  const rights: RegionalRightSpec[] = [
    {
      rightId: "alny-us",
      agreementId: "alny-roche",
      drugId: "zilebesiran",
      indicationId: "HYPERTENSION",
      territoryCode: "US",
      rightsHolder: "ALNY",
      counterparty: "Roche",
      interestType: "profit_sharing",
      profitSharePct: 50,
      costSharePct: 40, // dev cost split only — must NOT double-deduct commercialExpenseUsd!
      verificationStatus: "VERIFIED",
      disclosureStatus: "CONTRACT_DISCLOSED",
    },
    {
      rightId: "alny-exus",
      agreementId: "alny-roche",
      drugId: "zilebesiran",
      indicationId: "HYPERTENSION",
      territoryCode: "WORLDWIDE_EX_US",
      rightsHolder: "ALNY",
      counterparty: "Roche",
      interestType: "tiered_royalty",
      royaltyTiers: [
        { salesFloorUsd: 0, salesCeilingUsd: null, rateLowPct: 10, rateHighPct: 14, rateLabel: "low double-digit", disclosureStatus: "ESTIMATED_RANGE" },
      ],
      costSharePct: 40,
      verificationStatus: "PARTIAL",
      disclosureStatus: "ESTIMATED_RANGE",
    },
  ];
  const res = resolveTerritories({ drugId: "zilebesiran", indicationId: "HYPERTENSION", asOf: "2026-12-31", rights });
  const wf = computeRegionalWaterfall({
    resolution: res,
    salesByRegion: {
      US: {
        grossSalesUsd: 1_000_000_000,
        grossToNetPct: 20, // Net = 800M
        cogsPctOfNet: 10, // COGS = 80M
        commercialExpenseUsd: 220_000_000, // Eligible Profit = 800 - 80 - 220 = 500M
        sharedDevExpenseUsd: 100_000_000, // ALNY bears 40% = 40M
      },
      EU: {
        grossSalesUsd: 500_000_000, // Net = 500M * [10%, 14%] = [50M, 70M]
      },
    },
  });
  const us = wf.byRegion.find((r: { region: string }) => r.region === "US")!;
  assert.equal(us.netSalesUsd, 800_000_000);
  assert.equal(us.eligibleProfitUsd, 500_000_000);
  assert.equal(us.companyProfitShareLowUsd, 250_000_000); // 50% of 500M profit, NOT 400M!
  assert.equal(us.sharedDevCostBearerUsd, 40_000_000);
  assert.equal(us.netPreTaxBenefitLowUsd, 210_000_000); // 250M - 40M
  const eu = wf.byRegion.find((r: { region: string }) => r.region === "EU")!;
  assert.equal(eu.royaltyLowUsd, 50_000_000);
  assert.equal(eu.royaltyHighUsd, 70_000_000);
  assert.equal(isScalarCompatibilityAllowed(rights, "2026-12-31"), false);
});

test("progressive tiered royalty calculates each bracket accurately", () => {
  const tr = computeProgressiveTieredRoyalties(1_200_000_000, [
    { salesFloorUsd: 0, salesCeilingUsd: 500_000_000, rateLowPct: 10, rateHighPct: 10, disclosureStatus: "CONTRACT_DISCLOSED" },
    { salesFloorUsd: 500_000_000, salesCeilingUsd: 1_000_000_000, rateLowPct: 12, rateHighPct: 12, disclosureStatus: "CONTRACT_DISCLOSED" },
    { salesFloorUsd: 1_000_000_000, salesCeilingUsd: null, rateLowPct: 15, rateHighPct: 15, disclosureStatus: "CONTRACT_DISCLOSED" },
  ]);
  // 500M*10% + 500M*12% + 200M*15% = 50 + 60 + 30 = 140M
  assert.equal(tr.incomplete, false);
  assert.equal(tr.lowUsd, 140_000_000);
  assert.equal(tr.highUsd, 140_000_000);
});

test("unknown royalty rate and terminated historical agreement never silently default", () => {
  const rights: RegionalRightSpec[] = [
    {
      rightId: "old-term",
      agreementId: "a0",
      drugId: "d2",
      indicationId: "ALL",
      territoryCode: "US",
      rightsHolder: "CO",
      counterparty: "P0",
      interestType: "direct_product_sales",
      effectiveDate: "2020-01-01",
      terminationDate: "2024-01-01",
      verificationStatus: "VERIFIED",
      disclosureStatus: "HISTORICAL",
    },
    {
      rightId: "redacted-roy",
      agreementId: "a1",
      drugId: "d2",
      indicationId: "ALL",
      territoryCode: "JP",
      rightsHolder: "CO",
      counterparty: "P1",
      interestType: "sales_based_royalty",
      royaltyTiers: [{ salesFloorUsd: 0, salesCeilingUsd: null, rateLowPct: null, rateHighPct: null, disclosureStatus: "UNKNOWN" }],
      verificationStatus: "PARTIAL",
      disclosureStatus: "UNKNOWN",
    },
  ];
  const res = resolveTerritories({ drugId: "d2", asOf: "2026-12-31", rights });
  assert.equal(res.byRegion.US, null); // expired in 2024!
  const wf = computeRegionalWaterfall({
    resolution: res,
    salesByRegion: {
      US: { grossSalesUsd: 100_000_000 },
      JP: { grossSalesUsd: 200_000_000 },
    },
  });
  assert.equal(wf.unknownExposureNetSalesUsd, 300_000_000);
  assert.equal(wf.valuationClassification, "UNVERIFIED_RIGHTS");
  assert.ok(wf.issues.some((i: { code: string; region?: string }) => i.code === "UNDEFINED_ROYALTY" && i.region === "JP"));
});
