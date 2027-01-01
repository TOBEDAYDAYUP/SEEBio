import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import type { RegionalRightSpec } from "../lib/regional-economics";

const require = createRequire(import.meta.url);
const {
  computeRegionalWaterfall,
  formatDisclosureLabel,
  matchDrugRegionalRights,
  resolveTerritories,
} = require("../lib/regional-economics.ts");

function makeRight(overrides: Partial<RegionalRightSpec>): RegionalRightSpec {
  return {
    rightId: "r-default",
    agreementId: "agr:JNJ:default",
    companyId: "JNJ",
    drugId: "cilta-cel",
    canonicalDrugId: "ent:drug:cilta-cel",
    drugAliases: ["cilta-cel", "carvykti", "ciltacabtagene autoleucel", "jnj-68284528"],
    activeIngredients: ["ciltacabtagene autoleucel"],
    indicationId: "ALL",
    territoryCode: "US",
    rightsHolder: "JNJ",
    counterparty: "LEGN",
    interestType: "profit_sharing",
    profitSharePct: 50,
    effectiveDate: "2020-01-01",
    verificationStatus: "VERIFIED",
    disclosureStatus: "CONTRACT_DISCLOSED",
    ...overrides,
  };
}

test("1. Same company with two different contract drugs never cross-matches", () => {
  const rights: RegionalRightSpec[] = [
    makeRight({ rightId: "r-cilta", drugId: "cilta-cel" }),
    makeRight({
      rightId: "r-ibru",
      agreementId: "agr:JNJ:ibrutinib",
      drugId: "ibrutinib",
      canonicalDrugId: "ent:drug:ibrutinib",
      drugAliases: ["imbruvica", "ibrutinib"],
      activeIngredients: ["ibrutinib"],
    }),
  ];
  const m1 = matchDrugRegionalRights({
    query: { companyId: "JNJ", drugName: "IMBRUVICA", activeIngredient: "ibrutinib" },
    asOf: "2026-12-31",
    rights,
  });
  assert.equal(m1.status, "VERIFIED_RIGHTS");
  assert.equal(m1.matchedDrugId, "ibrutinib");
  assert.deepEqual(m1.matchedRights.map((r: RegionalRightSpec) => r.rightId), ["r-ibru"]);
});

test("2. Same company with only one contracted drug returns NO_MATCH for unrelated drug (ICOTYDE regression)", () => {
  const rights = [makeRight({ rightId: "r-cilta", drugId: "cilta-cel" })];
  const res = matchDrugRegionalRights({
    query: { companyId: "JNJ", drugId: "219001", drugName: "ICOTYDE", activeIngredient: "icotrokinra" },
    asOf: "2026-12-31",
    rights,
  });
  assert.equal(res.status, "NO_MATCH");
  assert.equal(res.matchedDrugId, null);
  assert.equal(res.matchedRights.length, 0);
  assert.equal(res.message, "No verified economic rights available for this drug.");
});

test("3. Non-existent Drug ID returns NO_MATCH", () => {
  const res = matchDrugRegionalRights({
    query: { companyId: "JNJ", drugId: "NONEXISTENT-9999" },
    asOf: "2026-12-31",
    rights: [makeRight({})],
  });
  assert.equal(res.status, "NO_MATCH");
  assert.equal(res.matchedRights.length, 0);
});

test("4. Multiple aliases resolve cleanly to the canonical drug ID", () => {
  const rights = [makeRight({})];
  for (const alias of ["CARVYKTI", "ciltacabtagene autoleucel", "JNJ-68284528"]) {
    const res = matchDrugRegionalRights({
      query: { companyId: "JNJ", drugName: alias },
      asOf: "2026-12-31",
      rights,
    });
    assert.equal(res.status, "VERIFIED_RIGHTS");
    assert.equal(res.matchedDrugId, "cilta-cel");
  }
});

test("5. Multiple territories narrow cleanly when territory filter is supplied", () => {
  const rights = [
    makeRight({ rightId: "r-us", drugId: "zilebesiran", companyId: "ALNY", rightsHolder: "ALNY", agreementId: "agr:ALNY:z", territoryCode: "US", drugAliases: ["zilebesiran"] }),
    makeRight({
      rightId: "r-exus",
      drugId: "zilebesiran",
      companyId: "ALNY",
      rightsHolder: "ALNY",
      agreementId: "agr:ALNY:z",
      territoryCode: "WORLDWIDE_EX_US",
      interestType: "tiered_royalty",
      royaltyTiers: [{ salesFloorUsd: 0, salesCeilingUsd: null, rateLowPct: 10, rateHighPct: 14, disclosureStatus: "ESTIMATED_RANGE" }],
      verificationStatus: "PARTIAL",
      disclosureStatus: "ESTIMATED_RANGE",
      drugAliases: ["zilebesiran"],
    }),
  ];
  const eu = matchDrugRegionalRights({
    query: { companyId: "ALNY", drugId: "zilebesiran", territory: "EU" },
    asOf: "2026-12-31",
    rights,
  });
  assert.equal(eu.status, "UNVERIFIED_RIGHTS");
  assert.deepEqual(eu.matchedRights.map((r: RegionalRightSpec) => r.rightId), ["r-exus"]);
});

test("6. Multiple indications separate properly and flag AMBIGUOUS_MATCH on colliding aliases", () => {
  const rights = [
    makeRight({ rightId: "r-onc", drugId: "drug-a", canonicalDrugId: "ent:drug:a", drugAliases: ["combo-x"], indicationId: "NSCLC" }),
    makeRight({ rightId: "r-imm", drugId: "drug-b", canonicalDrugId: "ent:drug:b", drugAliases: ["combo-x"], indicationId: "RA" }),
  ];
  const amb = matchDrugRegionalRights({
    query: { companyId: "JNJ", drugName: "combo-x" },
    asOf: "2026-12-31",
    rights,
  });
  assert.equal(amb.status, "AMBIGUOUS_MATCH");
  assert.equal(amb.matchedRights.length, 0);

  const narrowed = matchDrugRegionalRights({
    query: { companyId: "JNJ", drugName: "combo-x", indication: "NSCLC" },
    asOf: "2026-12-31",
    rights,
  });
  assert.equal(narrowed.status, "VERIFIED_RIGHTS");
  assert.equal(narrowed.matchedDrugId, "drug-a");
});

test("7. Company switch strictly isolates rights (no cross-company bleed)", () => {
  const rights = [makeRight({ companyId: "JNJ", rightsHolder: "JNJ", agreementId: "agr:JNJ:cilta" })];
  const other = matchDrugRegionalRights({
    query: { companyId: "PFE", drugName: "CARVYKTI" },
    asOf: "2026-12-31",
    rights,
  });
  assert.equal(other.status, "NO_MATCH");
  assert.equal(other.matchedRights.length, 0);
});

test("8. Out-of-order async sequence guard rejects stale payload", () => {
  let latestSeq = 0;
  let state = "";
  const apply = (seq: number, payload: string) => {
    if (seq === latestSeq) state = payload;
  };
  const seqA = ++latestSeq; // Company A started first
  const seqB = ++latestSeq; // User switched to Company B
  apply(seqB, "CGEM_RIGHTS"); // B resolves first
  apply(seqA, "ALNY_RIGHTS"); // A resolves late — must be ignored!
  assert.equal(state, "CGEM_RIGHTS");
});

test("9. Contract with unknown economic terms returns UNKNOWN_RIGHTS (not NO_MATCH)", () => {
  const rights = [
    makeRight({
      rightId: "r-unk",
      drugId: "cln-081",
      companyId: "CGEM",
      rightsHolder: "CGEM",
      agreementId: "agr:CGEM:cln081",
      interestType: "unknown",
      profitSharePct: null,
      disclosureStatus: "UNKNOWN",
      verificationStatus: "PARTIAL",
      drugAliases: ["cln-081", "zipalertinib"],
    }),
  ];
  const res = matchDrugRegionalRights({
    query: { companyId: "CGEM", drugName: "zipalertinib" },
    asOf: "2026-12-31",
    rights,
  });
  assert.equal(res.status, "UNKNOWN_RIGHTS");
  assert.equal(res.matchedDrugId, "cln-081");
});

test("10. Historically expired / terminated agreement returns EXPIRED_RIGHTS", () => {
  const rights = [
    makeRight({
      rightId: "r-exp",
      drugId: "legacy-drug",
      drugAliases: ["legacy-drug"],
      effectiveDate: "2018-01-01",
      terminationDate: "2023-06-30",
    }),
  ];
  const res = matchDrugRegionalRights({
    query: { companyId: "JNJ", drugName: "legacy-drug" },
    asOf: "2026-12-31",
    rights,
  });
  assert.equal(res.status, "EXPIRED_RIGHTS");
});

test("R5-OPEN-010: Waterfall preserves contractDisclosureStatus separately from salesInputStatus", () => {
  const r = makeRight({ disclosureStatus: "CONTRACT_DISCLOSED" });
  const rEx = makeRight({
    rightId: "r-exus",
    territoryCode: "WORLDWIDE_EX_US",
    interestType: "tiered_royalty",
    royaltyTiers: [{ salesFloorUsd: 0, salesCeilingUsd: null, rateLowPct: 10, rateHighPct: 14, disclosureStatus: "ESTIMATED_RANGE" }],
    verificationStatus: "PARTIAL",
    disclosureStatus: "ESTIMATED_RANGE",
  });
  const resolution = resolveTerritories({ drugId: "cilta-cel", asOf: "2026-12-31", rights: [r, rEx] });
  const wf = computeRegionalWaterfall({
    resolution,
    salesByRegion: {
      US: { grossSalesUsd: 1_000_000_000, isUserAssumption: true },
      EU: { grossSalesUsd: 500_000_000, isUserAssumption: true },
    },
  });
  const us = wf.byRegion.find((x: { region: string }) => x.region === "US")!;
  const eu = wf.byRegion.find((x: { region: string }) => x.region === "EU")!;
  assert.equal(us.contractDisclosureStatus, "CONTRACT_DISCLOSED");
  assert.equal(us.salesInputStatus, "USER_ASSUMPTION");
  assert.equal(eu.contractDisclosureStatus, "ESTIMATED_RANGE");
  assert.equal(eu.salesInputStatus, "USER_ASSUMPTION");
  assert.equal(formatDisclosureLabel(us.contractDisclosureStatus), "Contract Disclosed");
  assert.equal(formatDisclosureLabel(eu.contractDisclosureStatus), "Estimated Range");
  assert.equal(formatDisclosureLabel(us.salesInputStatus), "User Assumption");
});
