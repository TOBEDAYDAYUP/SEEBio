import type { RegistryTrial } from "./coverage-types";
import type { PublicCompany, PublicDrug } from "./public-types";

export type ArchetypeName =
  | "Oncology"
  | "Immunology"
  | "Rare / Orphan"
  | "Cardiometabolic"
  | "Neurology / CNS"
  | "Infectious / Vaccines"
  | "Generic (ANDA)"
  | "Specialty Pharma";

export type ArchetypeSpec = {
  name: ArchetypeName;
  eligiblePatients: number;
  treatedSharePct: number;
  annualPriceUsd: number;
  marginPct: number;
  decayAfterCliff: number;
  stagePos: [number, number, number, number];
  stageCostUsd: [number, number, number, number];
  stageDurationQ: [number, number, number, number];
};

const ARCHETYPES: Record<ArchetypeName, ArchetypeSpec> = {
  Oncology: {
    name: "Oncology",
    eligiblePatients: 165_000,
    treatedSharePct: 14,
    annualPriceUsd: 135_000,
    marginPct: 36,
    decayAfterCliff: 0.42,
    stagePos: [0.58, 0.31, 0.56, 0.88],
    stageCostUsd: [28e6, 75e6, 210e6, 25e6],
    stageDurationQ: [4, 6, 9, 4],
  },
  Immunology: {
    name: "Immunology",
    eligiblePatients: 420_000,
    treatedSharePct: 11,
    annualPriceUsd: 58_000,
    marginPct: 38,
    decayAfterCliff: 0.35,
    stagePos: [0.68, 0.38, 0.64, 0.9],
    stageCostUsd: [24e6, 62e6, 175e6, 24e6],
    stageDurationQ: [4, 6, 8, 4],
  },
  "Rare / Orphan": {
    name: "Rare / Orphan",
    eligiblePatients: 18_000,
    treatedSharePct: 28,
    annualPriceUsd: 245_000,
    marginPct: 42,
    decayAfterCliff: 0.25,
    stagePos: [0.72, 0.44, 0.68, 0.91],
    stageCostUsd: [22e6, 48e6, 115e6, 22e6],
    stageDurationQ: [4, 5, 8, 4],
  },
  Cardiometabolic: {
    name: "Cardiometabolic",
    eligiblePatients: 2_400_000,
    treatedSharePct: 7.5,
    annualPriceUsd: 8_400,
    marginPct: 32,
    decayAfterCliff: 0.45,
    stagePos: [0.64, 0.34, 0.61, 0.87],
    stageCostUsd: [30e6, 85e6, 260e6, 28e6],
    stageDurationQ: [4, 6, 10, 4],
  },
  "Neurology / CNS": {
    name: "Neurology / CNS",
    eligiblePatients: 540_000,
    treatedSharePct: 9,
    annualPriceUsd: 24_000,
    marginPct: 30,
    decayAfterCliff: 0.45,
    stagePos: [0.55, 0.28, 0.52, 0.84],
    stageCostUsd: [26e6, 70e6, 200e6, 25e6],
    stageDurationQ: [4, 7, 9, 4],
  },
  "Infectious / Vaccines": {
    name: "Infectious / Vaccines",
    eligiblePatients: 3_200_000,
    treatedSharePct: 16,
    annualPriceUsd: 1_900,
    marginPct: 27,
    decayAfterCliff: 0.32,
    stagePos: [0.72, 0.45, 0.7, 0.92],
    stageCostUsd: [20e6, 55e6, 165e6, 22e6],
    stageDurationQ: [3, 5, 7, 3],
  },
  "Generic (ANDA)": {
    name: "Generic (ANDA)",
    eligiblePatients: 1_400_000,
    treatedSharePct: 20,
    annualPriceUsd: 420,
    marginPct: 18,
    decayAfterCliff: 0.15,
    stagePos: [0.92, 0.9, 0.88, 0.95],
    stageCostUsd: [2e6, 4e6, 8e6, 3e6],
    stageDurationQ: [2, 2, 3, 2],
  },
  "Specialty Pharma": {
    name: "Specialty Pharma",
    eligiblePatients: 320_000,
    treatedSharePct: 11,
    annualPriceUsd: 16_500,
    marginPct: 29,
    decayAfterCliff: 0.4,
    stagePos: [0.65, 0.36, 0.6, 0.88],
    stageCostUsd: [22e6, 58e6, 160e6, 22e6],
    stageDurationQ: [4, 6, 8, 4],
  },
};

export function classifyArchetype(
  text: string,
  applType?: string | null,
): ArchetypeSpec {
  const s = text.toLowerCase();
  if (
    /carcinoma|leukemia|lymphoma|myeloma|sarcoma|melanoma|tumor|oncolog|neoplasm|cancer|chemo|tinib\b|ciclib\b|platin\b|taxel\b/.test(
      s,
    )
  ) {
    return ARCHETYPES.Oncology;
  }
  if (
    /arthritis|psoriasis|colitis|crohn|lupus|autoimmune|eczema|atopic|asthma|inflammatory|immun|interleukin|tnf/.test(
      s,
    )
  ) {
    return ARCHETYPES.Immunology;
  }
  if (
    /rare|orphan|dystrophy|fibrosis|cystic|amyloid|hemophilia|sickle|sma|gaucher|fabry|pompe|huntington/.test(
      s,
    )
  ) {
    return ARCHETYPES["Rare / Orphan"];
  }
  if (
    /diabetes|obesity|cardio|heart|hypertension|lipid|cholesterol|thromb|stroke|renal|kidney|mash|nash|glp-1|semaglutide|tirzepatide/.test(
      s,
    )
  ) {
    return ARCHETYPES.Cardiometabolic;
  }
  if (
    /alzheimer|parkinson|schizo|depress|epilep|seizure|migraine|neuro|brain|dementia|multiple sclerosis|bipolar/.test(
      s,
    )
  ) {
    return ARCHETYPES["Neurology / CNS"];
  }
  if (
    /vaccine|covid|sars|influenza|rsv|hiv|hepatitis|viral|antibiotic|infect|bacter|fungal|malaria/.test(
      s,
    )
  ) {
    return ARCHETYPES["Infectious / Vaccines"];
  }
  if (applType?.toUpperCase() === "ANDA") {
    return ARCHETYPES["Generic (ANDA)"];
  }
  return ARCHETYPES["Specialty Pharma"];
}

export function remainingYears(
  expiryIso: string | null | undefined,
  asOfIso: string | null | undefined,
): number | null {
  if (!expiryIso || !asOfIso) return null;
  const exp = Date.parse(expiryIso + "T00:00:00Z");
  const ref = Date.parse(asOfIso + "T00:00:00Z");
  if (!Number.isFinite(exp) || !Number.isFinite(ref)) return null;
  return (exp - ref) / (365.25 * 86_400_000);
}

export type HorizonFilter =
  | "all"
  | "exp1"
  | "exp5"
  | "exp10"
  | "protected"
  | "active";

export function matchesHorizon(
  drug: PublicDrug,
  filter: HorizonFilter,
  asOf: string,
): boolean {
  if (filter === "all") return true;
  if (filter === "active")
    return drug.status === "Rx" || drug.status === "OTC";
  const rem = remainingYears(drug.protectionExpiry, asOf);
  if (filter === "protected") return rem !== null && rem >= 0;
  if (rem === null || rem < 0) return false;
  if (filter === "exp1") return rem <= 1;
  if (filter === "exp5") return rem <= 5;
  if (filter === "exp10") return rem <= 10;
  return true;
}

export type DataQualityGrade = "A" | "B" | "C" | "D" | "E";

export const DATA_QUALITY_GRADES: Record<
  DataQualityGrade,
  { grade: DataQualityGrade; label: string; shortLabel: string; description: string }
> = {
  A: {
    grade: "A",
    label: "Disclosed (Company SEC)",
    shortLabel: "Grade A · Disclosed",
    description: "Directly reported product-level revenue from company SEC filings.",
  },
  B: {
    grade: "B",
    label: "Traceable External Estimate",
    shortLabel: "Grade B · External Est.",
    description: "Rounded estimate anchored to traceable external industry disclosures.",
  },
  C: {
    grade: "C",
    label: "Scenario / Archetype Model",
    shortLabel: "Grade C · Modeled",
    description: "Bottom-up model built from therapeutic category assumptions or user inputs.",
  },
  D: {
    grade: "D",
    label: "Company Revenue Allocation",
    shortLabel: "Grade D · SEC Allocation",
    description:
      "Illustrative top-down allocation of company-wide SEC revenue across active mature products — NOT product-level SEC disclosure.",
  },
  E: {
    grade: "E",
    label: "Insufficient Data",
    shortLabel: "Grade E · N/A",
    description:
      "Discontinued, newly approved (<6 months, no mature sales history), or missing company SEC revenue anchor.",
  },
};

export function roundToSigFigs(value: number, sigFigs = 2): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  const mag = Math.pow(10, Math.floor(Math.log10(abs)) - (sigFigs - 1));
  return sign * Math.round(abs / mag) * mag;
}

function fmtCompactUsd(v: number, maxDecimals = 2): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? maxDecimals : 0,
  }).format(v);
}

/**
 * Format monetary values strictly according to Data Quality Grade (A-E)
 * so lower-grade allocations never imply false two-decimal precision.
 */
export function formatQualityUsd(
  amountUsd: number | null | undefined,
  grade: DataQualityGrade,
  lowUsd?: number | null,
  highUsd?: number | null,
): string {
  if (grade === "E" || amountUsd === null || amountUsd === undefined || !Number.isFinite(amountUsd) || amountUsd <= 0) {
    return "N/A";
  }
  if (grade === "A") return fmtCompactUsd(amountUsd, 2);
  if (grade === "B") return `~${fmtCompactUsd(roundToSigFigs(amountUsd, 2), 1)}`;
  const lo = roundToSigFigs(lowUsd && lowUsd > 0 ? lowUsd : amountUsd * 0.65, 2);
  const hi = roundToSigFigs(highUsd && highUsd > 0 ? highUsd : amountUsd * 1.35, 2);
  if (lo <= 0 || hi <= 0) return "N/A";
  return `${fmtCompactUsd(lo, 1)}–${fmtCompactUsd(hi, 1)}`;
}

/**
 * Exact Wilson score 95% confidence interval and binomial standard error
 * for Monte Carlo event rates (captures sampling error only).
 */
export function wilsonCi95(count: number, total: number): {
  ratePct: number;
  lowPct: number;
  highPct: number;
  sePct: number;
} {
  if (!Number.isFinite(total) || total <= 0) {
    return { ratePct: 0, lowPct: 0, highPct: 0, sePct: 0 };
  }
  const n = total;
  const k = Math.max(0, Math.min(n, count));
  const p = k / n;
  const z = 1.959963984540054;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  const se = Math.sqrt((p * (1 - p)) / n);
  return {
    ratePct: p * 100,
    lowPct: Math.max(0, center - margin) * 100,
    highPct: Math.min(1, center + margin) * 100,
    sePct: se * 100,
  };
}

export type ModeledProduct = {
  key: string;
  drug: PublicDrug;
  archetype: ArchetypeSpec;
  remainingProtectionYears: number | null;
  estSalesUsd: number;
  estMarginPct: number;
  estDcfUsd: number;
  salesRangeLowUsd: number | null;
  salesRangeHighUsd: number | null;
  dcfRangeLowUsd: number | null;
  dcfRangeHighUsd: number | null;
  qualityGrade: DataQualityGrade;
  qualityLabel: string;
  qualityReason: string;
  isBiosimilar: boolean;
  launchAgeYears: number | null;
  eligiblePatients: number;
  treatedSharePct: number;
  annualPriceUsd: number;
  decayAfterCliff: number;
  basis: "SEC revenue-anchored" | "Archetype benchmark" | "Insufficient data" | "Discontinued";
};

export function tenYearDcf(
  annualSalesUsd: number,
  marginPct: number,
  runwayYears: number,
  decayAfterCliff: number,
  discountRate: number,
): number {
  if (annualSalesUsd <= 0 || marginPct <= 0) return 0;
  let pv = 0;
  for (let yr = 1; yr <= 10; yr++) {
    const pastCliff = Math.max(0, yr - Math.max(0, runwayYears));
    const decay = Math.pow(1 - decayAfterCliff, pastCliff);
    const cf = annualSalesUsd * decay * (marginPct / 100);
    pv += cf / Math.pow(1 + discountRate, yr);
  }
  return pv;
}

export function modelCompanyProducts(
  company: PublicCompany,
  asOf: string,
  discountRate = 0.1,
): ModeledProduct[] {
  const secRev = company.financials?.revenueUsd ?? null;
  const secOp = company.financials?.operatingIncomeUsd ?? null;
  const secMargin =
    secRev && secRev > 0 && secOp !== null
      ? Math.max(12, Math.min(55, (secOp / secRev) * 100))
      : null;

  const meta = company.drugs.map((drug) => {
    const archetype = classifyArchetype(
      `${drug.name} ${drug.ingredient || ""} ${drug.form || ""}`,
      drug.applType,
    );
    const rem = remainingYears(drug.protectionExpiry, asOf);
    const discontinued = drug.status === "Discontinued";
    const pathway = drug.regulatoryPathway || drug.applType || "Unknown";
    const isBiosimilar = pathway.includes("351(k)");
    const isRefBiologic = pathway === "BLA 351(a)";
    const isGeneric = drug.applType === "ANDA";
    const launchAgeYears = drug.approvalDate
      ? remainingYears(asOf, drug.approvalDate)
      : null;
    const tooNew = launchAgeYears !== null && launchAgeYears < 0.5;
    const rampFactor =
      launchAgeYears === null
        ? 1.0
        : launchAgeYears < 0.5
          ? 0
          : launchAgeYears < 1.5
            ? 0.35
            : launchAgeYears < 2.5
              ? 0.7
              : 1.0;

    let weight = 0;
    if (!discontinued && !tooNew) {
      if (isGeneric) {
        weight = 0.35 * rampFactor;
      } else if (isBiosimilar) {
        weight = 0.55 * rampFactor;
      } else if (rem !== null && rem > 0) {
        weight =
          (3.4 +
            Math.min(2.5, (drug.patentCount ?? 0) * 0.25) +
            (isRefBiologic ? 1.2 : 0)) *
          rampFactor;
      } else if (isRefBiologic) {
        // 351(a) without verified Purple Book expiry: conservative weight
        weight = 2.4 * rampFactor;
      } else {
        weight = 1.15 * rampFactor;
      }
    }
    return {
      drug,
      archetype,
      rem,
      discontinued,
      pathway,
      isBiosimilar,
      isRefBiologic,
      isGeneric,
      launchAgeYears,
      tooNew,
      weight,
    };
  });

  const totalWeight = meta.reduce((s, m) => s + m.weight, 0);
  const useSec = secRev !== null && secRev > 0 && totalWeight > 0;

  return meta.map((m) => {
    const {
      drug,
      archetype,
      rem,
      discontinued,
      pathway,
      isBiosimilar,
      isRefBiologic,
      isGeneric,
      launchAgeYears,
      tooNew,
      weight,
    } = m;

    const margin =
      secMargin !== null
        ? isGeneric
          ? Math.min(secMargin, 22)
          : isBiosimilar
            ? Math.min(secMargin, 24)
            : secMargin
        : isBiosimilar
          ? Math.min(archetype.marginPct, 24)
          : archetype.marginPct;

    const decay = isBiosimilar
      ? 0.3
      : isRefBiologic
        ? Math.min(archetype.decayAfterCliff, 0.28)
        : archetype.decayAfterCliff;

    let sales = 0;
    let dcf = 0;
    let qualityGrade: DataQualityGrade = "E";
    let qualityReason = "";
    let basis: ModeledProduct["basis"] = "Insufficient data";

    if (discontinued) {
      basis = "Discontinued";
      qualityGrade = "E";
      qualityReason = "Product marked Discontinued in Drugs@FDA.";
    } else if (tooNew) {
      basis = "Insufficient data";
      qualityGrade = "E";
      qualityReason = `Newly approved (${drug.approvalDate}; <6 months since FDA approval). Insufficient commercial history to estimate sales.`;
    } else if (!useSec) {
      basis = "Insufficient data";
      qualityGrade = "E";
      qualityReason =
        "No company-level SEC revenue available to anchor an allocation. Use the Scenario Calculator (Grade C) to model custom assumptions.";
    } else {
      sales = secRev! * (weight / totalWeight);
      basis = "SEC revenue-anchored";
      qualityGrade = "D";

      const runway =
        rem !== null
          ? Math.max(0, rem)
          : isGeneric || isBiosimilar
            ? 0
            : isRefBiologic
              ? launchAgeYears !== null && launchAgeYears < 7
                ? 5
                : 2
              : 0;
      dcf = tenYearDcf(sales, margin, runway, decay, discountRate);

      const notes: string[] = [
        "Illustrative top-down allocation of company SEC revenue (not product-level reported sales).",
      ];
      if (isBiosimilar) {
        notes.push(
          `Classified as ${pathway}${drug.referenceProduct ? ` referencing ${drug.referenceProduct}` : ""}; no 12Y reference exclusivity applied.`,
        );
      } else if (isRefBiologic && rem === null) {
        notes.push(
          `Purple Book exclusivity date unverified; conservative ${runway}Y commercial runway assumed.`,
        );
      } else if (rem === null && !isGeneric) {
        notes.push("No active Orange Book / Purple Book expiry date verified.");
      }
      if (launchAgeYears !== null && launchAgeYears < 2.5) {
        notes.push(`Early launch ramp factor applied (${launchAgeYears.toFixed(1)}y post-approval).`);
      }
      qualityReason = notes.join(" ");
    }

    const salesRangeLowUsd = qualityGrade === "D" && sales > 0 ? sales * 0.65 : null;
    const salesRangeHighUsd = qualityGrade === "D" && sales > 0 ? sales * 1.35 : null;
    const dcfRangeLowUsd = qualityGrade === "D" && dcf > 0 ? dcf * 0.65 : null;
    const dcfRangeHighUsd = qualityGrade === "D" && dcf > 0 ? dcf * 1.35 : null;

    const annualPriceUsd = archetype.annualPriceUsd;
    const treatedSharePct = archetype.treatedSharePct;
    const impliedEligible =
      sales > 0
        ? Math.max(
            500,
            Math.round(sales / ((treatedSharePct / 100) * annualPriceUsd)),
          )
        : archetype.eligiblePatients;

    return {
      key: `${drug.name}::${drug.application}`,
      drug,
      archetype,
      remainingProtectionYears: rem,
      estSalesUsd: sales,
      estMarginPct: margin,
      estDcfUsd: dcf,
      salesRangeLowUsd,
      salesRangeHighUsd,
      dcfRangeLowUsd,
      dcfRangeHighUsd,
      qualityGrade,
      qualityLabel: DATA_QUALITY_GRADES[qualityGrade].shortLabel,
      qualityReason,
      isBiosimilar,
      launchAgeYears,
      eligiblePatients: impliedEligible,
      treatedSharePct,
      annualPriceUsd,
      decayAfterCliff: decay,
      basis,
    };
  });
}

export type ScenarioMode = "baseline" | "cost" | "delay" | "tight";

export type RightsEvidenceTier =
  | "verified_economic_rights"
  | "verified_asset_association"
  | "inferred_sponsor_association"
  | "unknown_economic_rights"
  | "user_assumption"
  | "excluded_non_sponsor";

export const VERIFIED_OWNERSHIP_STATUSES = new Set([
  "co_developed_verified",
  "co_commercialized_verified",
  "licensed_verified",
  "verified_wholly_owned",
]);

export const NON_ZERO_VALUE_DISCLOSURE =
  "Excluded assets lack verified economic-rights evidence; exclusion does not imply zero asset value.";

export type HypotheticalRightsOverride = {
  economicShare: number;
  costShare: number;
  basis?: string;
  territory?: string | null;
};

export type OwnershipEligibilityCategory =
  | "eligible"
  | "comparator_or_background"
  | "third_party_owned"
  | "verified_asset_association"
  | "inferred_sponsor_association"
  | "partnered_unverified_split"
  | "unverified_ownership";

export type OwnershipEligibilityResult =
  | {
      eligible: true;
      category: "eligible";
      reason: null;
      name: string;
      canonicalAsset: string;
      ownershipStatus: string;
      rightsEvidenceTier: RightsEvidenceTier;
      evidenceStatus: string;
      economicShare: number;
      costShare: number;
      territory: string | null;
      partner: string | null;
      basis: string | null;
      sourceUrl: string | null;
      accessionNumber: string | null;
      disclosureDate: string | null;
      relevantSection: string | null;
      isHypotheticalAssumption: boolean;
    }
  | {
      eligible: false;
      category: Exclude<OwnershipEligibilityCategory, "eligible">;
      reason: string;
    };

export function isValidSpecificSourceUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const u = url.trim();
  if (!u.startsWith("https://") && !u.startsWith("http://")) return false;
  const low = u.toLowerCase();
  if (low.includes("sec.gov/edgar/browse/") && low.includes("cik=")) return false;
  if (low.includes("sec.gov/cgi-bin/browse-edgar")) return false;
  return true;
}

function isValidShareValue(val: unknown, strictlyPositive: boolean): val is number {
  if (typeof val !== "number" || !Number.isFinite(val)) return false;
  return strictlyPositive ? val > 0 && val <= 1 : val >= 0 && val <= 1;
}

/**
 * Shared fail-closed ownership eligibility validator (exact parity with
 * scripts/precompute-mcts.py:evaluate_trial_ownership_eligibility).
 */
export function evaluateTrialOwnershipEligibility(
  trial: Pick<RegistryTrial, "id" | "ownershipAudit">,
  hypotheticalRightsOverrides?: Record<string, HypotheticalRightsOverride>,
): OwnershipEligibilityResult {
  const oa = trial.ownershipAudit;
  if (!oa || typeof oa !== "object") {
    return {
      eligible: false,
      category: "unverified_ownership",
      reason: "ownership:missing_audit",
    };
  }

  // Optional strictly separated user-supplied hypothetical assumption (never default / never precomputed)
  if (hypotheticalRightsOverrides && typeof hypotheticalRightsOverrides === "object") {
    const exclR = oa.exclusionReason || "";
    const isNonSponsorOnly =
      exclR === "comparator_or_background_only" ||
      exclR === "no_drug_biological_interventions" ||
      exclR === "third_party_owned" ||
      oa.trialRightsTier === "excluded_non_sponsor";
    if (!isNonSponsorOnly) {
      const assocIv = (oa.interventions || []).find(
        (iv) =>
          iv &&
          iv.armRole === "experimental" &&
          iv.rightsEvidenceTier !== "excluded_non_sponsor",
      );
      const ovKey =
        (trial.id && Object.prototype.hasOwnProperty.call(hypotheticalRightsOverrides, trial.id)
          ? trial.id
          : null) ??
        (assocIv?.canonicalAsset &&
        Object.prototype.hasOwnProperty.call(
          hypotheticalRightsOverrides,
          assocIv.canonicalAsset,
        )
          ? assocIv.canonicalAsset
          : null);
      if (ovKey !== null) {
        const ov = hypotheticalRightsOverrides[ovKey];
        if (
          ov &&
          isValidShareValue(ov.economicShare, true) &&
          isValidShareValue(ov.costShare, false) &&
          assocIv &&
          typeof assocIv.name === "string" &&
          assocIv.name.trim() &&
          typeof assocIv.canonicalAsset === "string" &&
          assocIv.canonicalAsset.trim()
        ) {
          return {
            eligible: true,
            category: "eligible",
            reason: null,
            name: assocIv.name.trim(),
            canonicalAsset: assocIv.canonicalAsset.trim(),
            ownershipStatus: "user_assumption_override",
            rightsEvidenceTier: "user_assumption",
            evidenceStatus: "user_assumption",
            economicShare: ov.economicShare,
            costShare: ov.costShare,
            territory: ov.territory ?? assocIv.territory ?? null,
            partner: assocIv.partner ?? null,
            basis: ov.basis || "Hypothetical user-supplied economic rights assumption.",
            sourceUrl: null,
            accessionNumber: null,
            disclosureDate: null,
            relevantSection: null,
            isHypotheticalAssumption: true,
          };
        }
      }
    }
  }

  if (oa.eligibleForValuation !== true) {
    const reason = oa.exclusionReason || "unverified_ownership";
    if (
      reason === "comparator_or_background_only" ||
      reason === "no_drug_biological_interventions"
    ) {
      return {
        eligible: false,
        category: "comparator_or_background",
        reason: `ownership:${reason}`,
      };
    }
    if (reason === "third_party_owned") {
      return {
        eligible: false,
        category: "third_party_owned",
        reason: `ownership:${reason}`,
      };
    }
    if (
      reason === "verified_asset_association_only" ||
      oa.trialRightsTier === "verified_asset_association"
    ) {
      return {
        eligible: false,
        category: "verified_asset_association",
        reason: `ownership:${reason}`,
      };
    }
    if (
      reason === "inferred_sponsor_association_only" ||
      oa.trialRightsTier === "inferred_sponsor_association"
    ) {
      return {
        eligible: false,
        category: "inferred_sponsor_association",
        reason: `ownership:${reason}`,
      };
    }
    if (reason === "partnered_unverified_split") {
      return {
        eligible: false,
        category: "partnered_unverified_split",
        reason: `ownership:${reason}`,
      };
    }
    return {
      eligible: false,
      category: "unverified_ownership",
      reason: `ownership:${reason}`,
    };
  }

  const sel = oa.selected;
  if (
    !sel ||
    typeof sel !== "object" ||
    sel.eligibleForValuation !== true ||
    typeof sel.name !== "string" ||
    !sel.name.trim() ||
    typeof sel.canonicalAsset !== "string" ||
    !sel.canonicalAsset.trim()
  ) {
    return {
      eligible: false,
      category: "unverified_ownership",
      reason: "ownership:missing_or_invalid_selected",
    };
  }

  if (sel.rightsEvidenceTier !== "verified_economic_rights") {
    const tier = sel.rightsEvidenceTier || "missing";
    const category: Exclude<OwnershipEligibilityCategory, "eligible"> =
      tier === "verified_asset_association"
        ? "verified_asset_association"
        : tier === "inferred_sponsor_association"
          ? "inferred_sponsor_association"
          : "unverified_ownership";
    return {
      eligible: false,
      category,
      reason: `ownership:unverified_evidence_tier:${tier}`,
    };
  }

  if (sel.evidenceStatus !== "verified") {
    return {
      eligible: false,
      category: "unverified_ownership",
      reason: "ownership:unverified_evidence_status",
    };
  }

  if (!sel.ownershipStatus || !VERIFIED_OWNERSHIP_STATUSES.has(sel.ownershipStatus)) {
    return {
      eligible: false,
      category: "unverified_ownership",
      reason: `ownership:unverified_status:${sel.ownershipStatus || "missing"}`,
    };
  }

  if (!isValidSpecificSourceUrl(sel.sourceUrl)) {
    return {
      eligible: false,
      category: "unverified_ownership",
      reason: "ownership:invalid_source_url",
    };
  }

  if (!isValidShareValue(sel.economicShare, true)) {
    return {
      eligible: false,
      category: "unverified_ownership",
      reason: "ownership:invalid_economic_share",
    };
  }

  if (!isValidShareValue(sel.costShare, false)) {
    return {
      eligible: false,
      category: "unverified_ownership",
      reason: "ownership:invalid_cost_share",
    };
  }

  return {
    eligible: true,
    category: "eligible",
    reason: null,
    name: sel.name.trim(),
    canonicalAsset: sel.canonicalAsset.trim(),
    ownershipStatus: sel.ownershipStatus,
    rightsEvidenceTier: "verified_economic_rights",
    evidenceStatus: "verified",
    economicShare: sel.economicShare,
    costShare: sel.costShare,
    territory: sel.territory ?? null,
    partner: sel.partner ?? null,
    basis: sel.basis ?? null,
    sourceUrl: sel.sourceUrl.trim(),
    accessionNumber: sel.accessionNumber ?? null,
    disclosureDate: sel.disclosureDate ?? null,
    relevantSection: sel.relevantSection ?? null,
    isHypotheticalAssumption: false,
  };
}

export type RightsCoverageSummary = {
  totalActiveNonPkTrials: number;
  verifiedEconomicRightsTrials: number;
  verifiedAssetAssociationTrials: number;
  inferredSponsorAssociationTrials: number;
  unknownEconomicRightsTrials: number;
  excludedComparatorOrThirdPartyTrials: number;
  includedUniquePrograms: number;
  valuationCoveragePct: number | null;
  sponsorAssociatedUnverifiedTrials: number;
  exclusionDisclosure: string;
};

export type PipelineProgramModel = {
  id: string;
  label: string;
  trialId: string;
  canonicalAsset?: string | null;
  ownershipStatus?: string | null;
  rightsEvidenceTier?: RightsEvidenceTier | null;
  evidenceStatus?: string | null;
  economicShare?: number | null;
  costShare?: number | null;
  territory?: string | null;
  partner?: string | null;
  ownershipBasis?: string | null;
  ownershipSourceUrl?: string | null;
  accessionNumber?: string | null;
  disclosureDate?: string | null;
  relevantSection?: string | null;
  isHypotheticalAssumption?: boolean;
  archetype: ArchetypeSpec;
  stage: number; // 0: Ph1, 1: Ph2, 2: Ph3, 3: Reg/Approval
  stageLabel: string;
  cumulativePosPct: number;
  eligiblePatients: number;
  treatedSharePct: number;
  annualPriceUsd: number;
  marginPct: number;
  peakSalesUsd: number;
  launchPvUsd: number;
  analyticRnpvUsd: number;
  mctsVisits: number;
  visitSharePct: number;
};

export type ModelStatus =
  | "completed"
  | "no_active_programs"
  | "unverified_pipeline_rights"
  | "unavailable_cash"
  | "stale_cash"
  | "uncertain_cash_basis"
  | "data_anomaly"
  | "not_covered";

export const MODEL_VERSION = "p0-v4";
export const DEFAULT_RD_ALLOCATION_RATIO = 0.45;
export const CASH_STALE_THRESHOLD_DAYS = 180;

export type RdBudgetBreakdown = {
  status: "ok" | "unavailable_cash" | "uncertain_cash_basis" | "data_anomaly";
  cashAvailableUsd: number | null;
  cashReportedUsd?: number | null;
  cashBasis?: string | null;
  cashBasisUncertain?: boolean;
  cashDate: string | null;
  cashPeriod: string | null;
  cashAgeDays: number | null;
  cashStale: boolean;
  futureDisclosure: boolean;
  allocationRatio: number;
  externalFinancingUsd: number;
  tightMultiplier: number;
  baseBudgetUsd: number | null;
  budgetUsd: number | null;
  assetSalePct: number;
  note: string | null;
};

export type ExcludedProgramsSummary = {
  totalTrials: number;
  excludedInactive: number;
  excludedHealthyPk: number;
  excludedComparatorOrBackground?: number;
  excludedThirdPartyOwned?: number;
  excludedVerifiedAssetAssociation?: number;
  excludedInferredSponsorAssociation?: number;
  excludedPartneredUnverifiedSplit?: number;
  excludedUnverifiedOwnership?: number;
  excludedDuplicateStem: number;
  excludedTruncatedOverCap: number;
  includedPrograms: number;
  rightsCoverage?: RightsCoverageSummary;
  samples: { id: string; reason: string }[];
};

export type CashFreshnessResult = {
  isStale: boolean;
  ageDays: number | null;
  cashDate: string | null;
  futureDisclosure: boolean;
};

export function assessCashFreshness(
  cashDate: string | null | undefined,
  asOf: string | null | undefined,
  thresholdDays = CASH_STALE_THRESHOLD_DAYS,
): CashFreshnessResult {
  if (!cashDate || !asOf) {
    return {
      isStale: true,
      ageDays: null,
      cashDate: cashDate ?? null,
      futureDisclosure: false,
    };
  }
  const cMs = Date.parse(cashDate.slice(0, 10) + "T00:00:00Z");
  const aMs = Date.parse(asOf.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(cMs) || !Number.isFinite(aMs)) {
    return {
      isStale: true,
      ageDays: null,
      cashDate,
      futureDisclosure: false,
    };
  }
  const ageDays = Math.floor((aMs - cMs) / 86_400_000);
  if (ageDays < 0) {
    return {
      isStale: true,
      ageDays,
      cashDate,
      futureDisclosure: true,
    };
  }
  return {
    isStale: ageDays > thresholdDays,
    ageDays,
    cashDate,
    futureDisclosure: false,
  };
}

/**
 * Pure R&D cash budget computation without synthetic floors, caps, or fallbacks.
 * Validates cash availability BEFORE applying scenario stress multipliers.
 */
export function computeRdBudget(
  cashUsd: number | null | undefined,
  opts: {
    allocationRatio?: number;
    externalFinancingUsd?: number;
    tightMultiplier?: number;
  } = {},
): {
  status: "ok" | "unavailable_cash" | "data_anomaly";
  cashAvailableUsd: number | null;
  allocationRatio: number;
  externalFinancingUsd: number;
  tightMultiplier: number;
  baseBudgetUsd: number | null;
  budgetUsd: number | null;
  note: string | null;
} {
  const allocationRatio = Math.max(
    0,
    Math.min(1, opts.allocationRatio ?? DEFAULT_RD_ALLOCATION_RATIO),
  );
  const externalFinancingUsd = Math.max(0, opts.externalFinancingUsd ?? 0);
  const tightMultiplier = Math.max(0, opts.tightMultiplier ?? 1);

  if (cashUsd === null || cashUsd === undefined || !Number.isFinite(cashUsd)) {
    return {
      status: "unavailable_cash",
      cashAvailableUsd: null,
      allocationRatio,
      externalFinancingUsd,
      tightMultiplier,
      baseBudgetUsd: null,
      budgetUsd: null,
      note: "SEC cash balance unavailable; no synthetic fallback applied.",
    };
  }
  if (cashUsd < 0) {
    return {
      status: "data_anomaly",
      cashAvailableUsd: cashUsd,
      allocationRatio,
      externalFinancingUsd,
      tightMultiplier,
      baseBudgetUsd: null,
      budgetUsd: null,
      note: "Negative reported cash balance detected; flagged as data anomaly.",
    };
  }
  const baseBudgetUsd = cashUsd * allocationRatio + externalFinancingUsd;
  const budgetUsd = baseBudgetUsd * tightMultiplier;
  return {
    status: "ok",
    cashAvailableUsd: cashUsd,
    allocationRatio,
    externalFinancingUsd,
    tightMultiplier,
    baseBudgetUsd,
    budgetUsd,
    note:
      externalFinancingUsd > 0
        ? `Includes explicit external financing (${externalFinancingUsd.toFixed(0)} USD).`
        : cashUsd === 0
          ? "Zero reported cash; R&D budget is $0 without external financing."
          : null,
  };
}

export type LedgerState = {
  q: number;
  cash: number;
  jobs: [number, number][]; // [stage (-1 fail, 4 approved), remainingQ]
  ruined: boolean;
};

/**
 * Deterministic single-quarter ledger transition separating spendable cash
 * from commercial 10-year DCF valuation reward. By default assetSalePct = 0,
 * so approval PV is credited strictly to valuation reward, never to cash.
 */
export function stepLedgerOnce(
  s: LedgerState,
  action: number,
  programs: {
    stageCostUsd: [number, number, number, number];
    stageDurationQ: [number, number, number, number];
    stagePos: [number, number, number, number];
    payout: number;
    initialStage?: number;
  }[],
  drawFn: (i: number, k: number, p: number) => boolean,
  params: {
    overhead: number;
    costMult: number;
    delayAddQ: number;
    df: number[];
    assetSalePct?: number;
  },
): {
  nextState: LedgerState;
  reward: number;
  cashInflow: number;
  valuationIncome: number;
  cost: number;
  fee: number;
  shortfallTriggered: boolean;
} {
  const assetSalePct = Math.max(0, Math.min(1, params.assetSalePct ?? 0));
  const fee = Math.min(s.cash, params.overhead);
  const ruined = s.cash < params.overhead;
  const jobs: [number, number][] = s.jobs.map(([k, n]) => [k, n]);
  let cost = 0;
  let valuationIncome = 0;
  if (!ruined && action >= 0) {
    const k = jobs[action][0];
    const prog = programs[action];
    const applyDelay =
      params.delayAddQ > 0 &&
      (prog.initialStage !== undefined ? k === prog.initialStage : s.q === 0);
    cost = prog.stageCostUsd[k] * params.costMult;
    jobs[action] = [
      k,
      prog.stageDurationQ[k] + (applyDelay ? params.delayAddQ : 0),
    ];
  }
  for (let i = 0; i < jobs.length; i++) {
    const [k, n] = jobs[i];
    if (n === 0 || ruined) continue;
    if (n > 1) {
      jobs[i] = [k, n - 1];
      continue;
    }
    const ok = drawFn(i, k, programs[i].stagePos[k]);
    jobs[i] = [ok ? k + 1 : -1, 0];
    if (ok && k === 3) valuationIncome += programs[i].payout;
  }
  const cashInflow = valuationIncome * assetSalePct;
  const nextCash = Math.max(0, s.cash - fee - cost + cashInflow);
  const dfCurr = params.df[Math.min(s.q, params.df.length - 1)];
  const dfNext = params.df[Math.min(s.q + 1, params.df.length - 1)];
  const reward = valuationIncome * dfNext - (fee + cost) * dfCurr;
  return {
    nextState: { q: s.q + 1, cash: nextCash, jobs, ruined },
    reward,
    cashInflow,
    valuationIncome,
    cost,
    fee,
    shortfallTriggered: ruined || nextCash < params.overhead,
  };
}

export type CompanyValuationSummary = {
  modelVersion: string;
  modelStatus: ModelStatus;
  statusReason: string | null;
  asOf?: string;
  rollouts: number;
  paths: number;
  commercialDcfUsd: number;
  cliff5ySalesUsd: number;
  pipelineMctsMeanUsd: number | null;
  pipelineMctsSeUsd: number | null;
  pipelineP10Usd: number | null;
  pipelineP50Usd: number | null;
  pipelineP90Usd: number | null;
  pipelineRnpvPolicyMeanUsd: number | null;
  pipelineRnpvPolicySeUsd: number | null;
  pipelineStaticRnpvUsd: number | null;
  fixedPolicyStressedMeanUsd?: number | null;
  costIncreasePctApplied?: number;
  delayMonthsApplied?: number;
  delayQuartersRounded?: number;
  delaySemantics?: "once_per_program_current_stage";
  cashBudgetUsd: number | null;
  cashDepletionRatePct: number | null;
  rnpvDepletionRatePct: number | null;
  policyDiffMeanUsd: number | null;
  policyDiffSeUsd: number | null;
  budgetBreakdown: RdBudgetBreakdown;
  excludedPrograms: ExcludedProgramsSummary;
  rightsCoverage?: RightsCoverageSummary;
  containsHypotheticalAssumptions?: boolean;
  hypotheticalProgramCount?: number;
  mctsOptimalAction: string;
  programs: PipelineProgramModel[];
};

const STAGE_NAMES = ["Phase 1", "Phase 2", "Phase 3", "Registration"] as const;
const ACTIVE_STATUSES = new Set([
  "RECRUITING",
  "NOT_YET_RECRUITING",
  "ACTIVE_NOT_RECRUITING",
  "ENROLLING_BY_INVITATION",
]);
const BACKBONE_COMPARATORS = [
  "cyclophosphamide",
  "doxorubicin",
  "cisplatin",
  "carboplatin",
  "paclitaxel",
  "docetaxel",
  "gemcitabine",
  "oxaliplatin",
  "prednisone",
  "dexamethasone",
  "methotrexate",
  "fluorouracil",
  "5-fluorouracil",
  "leucovorin",
  "etoposide",
  "vincristine",
  "rituximab",
  "pembrolizumab",
  "nivolumab",
  "atezolizumab",
  "durvalumab",
  "ipilimumab",
  "bevacizumab",
  "trastuzumab",
  "lenalidomide",
  "chemotherapy",
  "placebo",
  "saline",
  "standard of care",
  "methylprednisolone",
  "albuterol",
  "fluticasone",
  "budesonide",
  "formoterol",
];

function isHealthyVolunteerTrial(t: RegistryTrial): boolean {
  return (
    t.conditions.length > 0 &&
    t.conditions.every((c) => /healthy/i.test(c))
  );
}

function normalizeProgramStem(name: string): string {
  return name
    .toLowerCase()
    .replaceAll("®", "")
    .replace(/\b(dose\s*regimen\s*[a-z0-9]+|dose\s*[a-z0-9]+|low\s*dose|high\s*dose|regimen\s*[a-z0-9]+|cohort\s*[a-z0-9]+|monotherapy|combination|oral|iv|subcutaneous|injection|tablet|capsule|powder|solution|suspension)\b/gi, " ")
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|units?)\b/gi, " ")
    .replace(/[^a-z0-9-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function selectLeadIntervention(t: RegistryTrial): string {
  const ivs = t.interventions || [];
  // Prefer sponsor investigational asset code (e.g. TEV-48574, ABBV-399) in interventions or title
  const codeRe = /\b[A-Z]{2,6}-\d{3,6}\b/;
  const codeIv = ivs.find((x) => codeRe.test(x));
  if (codeIv) {
    const m = codeIv.match(codeRe);
    if (m) return m[0].toUpperCase();
  }
  const titleMatch = t.title.match(codeRe);
  if (titleMatch) return titleMatch[0].toUpperCase();
  const nonBackbone = ivs.find(
    (x) => !BACKBONE_COMPARATORS.some((b) => x.toLowerCase().includes(b)),
  );
  return nonBackbone || ivs[0] || t.id;
}

function parseStage(phase: string, status: string): number {
  if (/PHASE\s*4|APPROVED/i.test(phase)) return 3;
  if (/PHASE\s*3\b/i.test(phase)) return 2;
  if (/PHASE\s*2\b/i.test(phase)) return 1;
  if (/PHASE\s*1\b|EARLY/i.test(phase)) return 0;
  return /COMPLETED/i.test(status) ? 2 : 1;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Stress fixed future revenue/cost present values accurately.
 * Cost multiplier is applied STRICTLY to future cost cash flows (never to net NPV).
 * Delay shifts revenue discounting continuously by `delayMonths / 12` years.
 */
export function stressFixedCashFlows(params: {
  revenuePvUsd: number;
  costPvUsd: number;
  costIncreasePct: number;
  delayMonths: number;
  discountRate: number;
}): {
  baseNpvUsd: number;
  stressedRevenuePvUsd: number;
  stressedCostPvUsd: number;
  stressedNpvUsd: number;
  deltaUsd: number;
} {
  const costMult = 1 + Math.max(0, params.costIncreasePct) / 100;
  const delayYears = Math.max(0, params.delayMonths) / 12;
  const rate = Math.max(0, params.discountRate);
  const baseNpvUsd = params.revenuePvUsd - params.costPvUsd;
  const stressedRevenuePvUsd = params.revenuePvUsd * Math.pow(1 + rate, -delayYears);
  const stressedCostPvUsd = params.costPvUsd * costMult;
  const stressedNpvUsd = stressedRevenuePvUsd - stressedCostPvUsd;
  return {
    baseNpvUsd,
    stressedRevenuePvUsd,
    stressedCostPvUsd,
    stressedNpvUsd,
    deltaUsd: stressedNpvUsd - baseNpvUsd,
  };
}

export function runCompanyMcts(
  company: PublicCompany,
  trials: RegistryTrial[],
  products: ModeledProduct[],
  opts: {
    scenario?: ScenarioMode;
    discountRate?: number;
    budget?: number;
    paths?: number;
    seed?: number;
    asOf?: string;
    allocationRatio?: number;
    externalFinancingUsd?: number;
    assetSalePct?: number;
    allowStaleCash?: boolean;
    /** Explicit cost stress %; overrides scenario==="cost" default (no double-stressing). */
    costIncreasePct?: number;
    /** Explicit trial delay in months; rounded to nearest quarter for discrete MCTS (no double-stressing). */
    delayMonths?: number;
    /** Optional strictly separated user-supplied hypothetical rights overrides (never default). */
    hypotheticalRightsOverrides?: Record<string, HypotheticalRightsOverride>;
  } = {},
): CompanyValuationSummary {
  const scenario = opts.scenario ?? "baseline";
  const rate = opts.discountRate ?? 0.1;
  const simsPerStep = opts.budget ?? 512;
  const nPaths = opts.paths ?? 200;
  const rng = mulberry32(opts.seed ?? 42);
  const asOf = opts.asOf ?? company.financials?.cashDate ?? new Date().toISOString().slice(0, 10);
  const assetSalePct = Math.max(0, Math.min(1, opts.assetSalePct ?? 0));

  const commercialDcfUsd = products.reduce((s, p) => s + p.estDcfUsd, 0);
  const cliff5ySalesUsd = products.reduce(
    (s, p) =>
      p.remainingProtectionYears !== null &&
      p.remainingProtectionYears >= 0 &&
      p.remainingProtectionYears <= 5
        ? s + p.estSalesUsd
        : s,
    0,
  );

  const effectiveCostIncreasePct =
    opts.costIncreasePct !== undefined
      ? Math.max(0, opts.costIncreasePct)
      : scenario === "cost"
        ? 35
        : 0;
  const effectiveDelayMonths =
    opts.delayMonths !== undefined
      ? Math.max(0, opts.delayMonths)
      : scenario === "delay"
        ? 6
        : 0;
  const costMult = 1 + effectiveCostIncreasePct / 100;
  const delayAddQ = Math.round(effectiveDelayMonths / 3);
  const tightMult = scenario === "tight" ? 0.5 : 1.0;

  const cashBasisUncertain = company.financials?.cashBasisUncertain === true;
  const cashForBudget = cashBasisUncertain
    ? null
    : company.financials?.cashAvailableUsd !== undefined &&
        company.financials?.cashAvailableUsd !== null
      ? company.financials.cashAvailableUsd
      : (company.financials?.cashUsd ?? null);
  const freshness = assessCashFreshness(
    company.financials?.cashDate ?? null,
    asOf,
    CASH_STALE_THRESHOLD_DAYS,
  );
  const budgetCalc = computeRdBudget(cashForBudget, {
    allocationRatio: opts.allocationRatio ?? DEFAULT_RD_ALLOCATION_RATIO,
    externalFinancingUsd: opts.externalFinancingUsd ?? 0,
    tightMultiplier: tightMult,
  });
  const budgetBreakdown: RdBudgetBreakdown = {
    status: cashBasisUncertain ? "uncertain_cash_basis" : budgetCalc.status,
    cashAvailableUsd: cashBasisUncertain ? null : budgetCalc.cashAvailableUsd,
    cashReportedUsd: company.financials?.cashUsd ?? null,
    cashBasis: company.financials?.cashBasis ?? null,
    cashBasisUncertain,
    cashDate: company.financials?.cashDate ?? null,
    cashPeriod: company.financials?.cashPeriod ?? company.financials?.period ?? null,
    cashAgeDays: freshness.ageDays,
    cashStale: freshness.isStale,
    futureDisclosure: freshness.futureDisclosure,
    allocationRatio: budgetCalc.allocationRatio,
    externalFinancingUsd: budgetCalc.externalFinancingUsd,
    tightMultiplier: budgetCalc.tightMultiplier,
    baseBudgetUsd: budgetCalc.baseBudgetUsd,
    budgetUsd: budgetCalc.budgetUsd,
    assetSalePct,
    note: cashBasisUncertain
      ? "Cash reporting basis (unrestricted vs restricted) could not be verified for this period; simulation paused."
      : freshness.futureDisclosure
        ? `Cash report date (${freshness.cashDate}) is after as-of (${asOf}); rejected.`
        : freshness.isStale && freshness.ageDays !== null
          ? `Cash report is ${freshness.ageDays} days old (> ${CASH_STALE_THRESHOLD_DAYS}d threshold).`
          : budgetCalc.note,
  };

  const horizon = 32;
  const quarterlyOverhead = 4e6;
  const df = Array.from({ length: horizon + 1 }, (_, q) =>
    Math.pow(1 + rate, -q / 4),
  );

  // Strictly filter to ACTIVE interventional trials with fail-closed ownership verification (Round 4.2 P0)
  let excludedInactive = 0;
  let excludedHealthyPk = 0;
  let excludedComparatorOrBackground = 0;
  let excludedThirdPartyOwned = 0;
  let excludedVerifiedAssetAssociation = 0;
  let excludedInferredSponsorAssociation = 0;
  let excludedPartneredUnverifiedSplit = 0;
  let excludedUnverifiedOwnership = 0;
  const excludedSamples: { id: string; reason: string }[] = [];
  const pushExcluded = (id: string, reason: string) => {
    if (excludedSamples.length < 40) excludedSamples.push({ id, reason });
  };

  const eligibleEntries: {
    trial: RegistryTrial;
    check: Extract<OwnershipEligibilityResult, { eligible: true }>;
  }[] = [];
  for (const t of trials) {
    if (!ACTIVE_STATUSES.has(t.status)) {
      excludedInactive++;
      pushExcluded(t.id, `inactive_status:${t.status}`);
      continue;
    }
    if (isHealthyVolunteerTrial(t)) {
      excludedHealthyPk++;
      pushExcluded(t.id, "healthy_volunteer_pk");
      continue;
    }
    const check = evaluateTrialOwnershipEligibility(
      t,
      opts.hypotheticalRightsOverrides,
    );
    if (!check.eligible) {
      if (check.category === "comparator_or_background") {
        excludedComparatorOrBackground++;
      } else if (check.category === "third_party_owned") {
        excludedThirdPartyOwned++;
      } else if (check.category === "verified_asset_association") {
        excludedVerifiedAssetAssociation++;
      } else if (check.category === "inferred_sponsor_association") {
        excludedInferredSponsorAssociation++;
      } else if (check.category === "partnered_unverified_split") {
        excludedPartneredUnverifiedSplit++;
      } else {
        excludedUnverifiedOwnership++;
      }
      pushExcluded(t.id, check.reason);
      continue;
    }
    eligibleEntries.push({ trial: t, check });
  }
  const sortedEntries = eligibleEntries.slice().sort((a, b) => {
    const stB = parseStage(b.trial.phase, b.trial.status);
    const stA = parseStage(a.trial.phase, a.trial.status);
    if (stB !== stA) return stB - stA;
    return b.trial.date.localeCompare(a.trial.date);
  });

  const seenIntervention = new Set<string>();
  let excludedDuplicateStem = 0;
  let excludedTruncatedOverCap = 0;
  const rawPrograms: {
    id: string;
    label: string;
    trialId: string;
    canonicalAsset: string;
    ownershipStatus: string;
    rightsEvidenceTier: RightsEvidenceTier;
    evidenceStatus: string;
    economicShare: number;
    costShare: number;
    territory: string | null;
    partner: string | null;
    ownershipBasis: string | null;
    ownershipSourceUrl: string | null;
    accessionNumber: string | null;
    disclosureDate: string | null;
    relevantSection: string | null;
    isHypotheticalAssumption: boolean;
    arch: ArchetypeSpec;
    stage: number;
    payout: number;
    peakSales: number;
  }[] = [];

  for (const { trial: t, check } of sortedEntries) {
    const iv = check.name;
    const key = check.canonicalAsset;
    if (seenIntervention.has(key)) {
      excludedDuplicateStem++;
      pushExcluded(t.id, `duplicate_canonical:${key}`);
      continue;
    }
    seenIntervention.add(key);
    if (rawPrograms.length >= 16) {
      excludedTruncatedOverCap++;
      pushExcluded(t.id, "truncated_over_cap_16");
      continue;
    }
    const baseArch = classifyArchetype(
      `${t.title} ${t.conditions.join(" ")} ${iv}`,
      "NDA",
    );
    const econShare = check.economicShare;
    const costShare = check.costShare;
    const arch: ArchetypeSpec = {
      ...baseArch,
      stageCostUsd: baseArch.stageCostUsd.map((c) => c * costShare) as [
        number,
        number,
        number,
        number,
      ],
    };
    const stage = parseStage(t.phase, t.status);
    const peakSales =
      arch.eligiblePatients *
      (arch.treatedSharePct / 100) *
      arch.annualPriceUsd *
      econShare;
    const payout = tenYearDcf(
      peakSales,
      arch.marginPct,
      9,
      arch.decayAfterCliff,
      rate,
    );
    rawPrograms.push({
      id: t.id,
      label: `${iv} (${t.conditions[0] || t.id})`,
      trialId: t.id,
      canonicalAsset: key,
      ownershipStatus: check.ownershipStatus,
      rightsEvidenceTier: check.rightsEvidenceTier,
      evidenceStatus: check.evidenceStatus,
      economicShare: econShare,
      costShare,
      territory: check.territory,
      partner: check.partner,
      ownershipBasis: check.basis,
      ownershipSourceUrl: check.sourceUrl,
      accessionNumber: check.accessionNumber,
      disclosureDate: check.disclosureDate,
      relevantSection: check.relevantSection,
      isHypotheticalAssumption: check.isHypotheticalAssumption,
      arch,
      stage,
      payout,
      peakSales,
    });
  }

  const verifiedEligibleTrialsCount = eligibleEntries.filter(
    (e) => !e.check.isHypotheticalAssumption,
  ).length;
  const hypotheticalProgramCount = rawPrograms.filter(
    (p) => p.isHypotheticalAssumption,
  ).length;
  const containsHypotheticalAssumptions = hypotheticalProgramCount > 0;
  const unknownEconomicRightsTrials =
    excludedPartneredUnverifiedSplit + excludedUnverifiedOwnership;
  const sponsorAssociatedUnverifiedTrials =
    excludedVerifiedAssetAssociation + excludedInferredSponsorAssociation;
  const totalActiveNonPkTrials =
    eligibleEntries.length +
    excludedComparatorOrBackground +
    excludedThirdPartyOwned +
    sponsorAssociatedUnverifiedTrials +
    unknownEconomicRightsTrials;
  const rightsCoverage: RightsCoverageSummary = {
    totalActiveNonPkTrials,
    verifiedEconomicRightsTrials: verifiedEligibleTrialsCount,
    verifiedAssetAssociationTrials: excludedVerifiedAssetAssociation,
    inferredSponsorAssociationTrials: excludedInferredSponsorAssociation,
    unknownEconomicRightsTrials,
    excludedComparatorOrThirdPartyTrials:
      excludedComparatorOrBackground + excludedThirdPartyOwned,
    includedUniquePrograms: rawPrograms.length,
    valuationCoveragePct:
      totalActiveNonPkTrials > 0
        ? Number(
            ((verifiedEligibleTrialsCount / totalActiveNonPkTrials) * 100).toFixed(1),
          )
        : null,
    sponsorAssociatedUnverifiedTrials,
    exclusionDisclosure: NON_ZERO_VALUE_DISCLOSURE,
  };

  const excludedPrograms: ExcludedProgramsSummary = {
    totalTrials: trials.length,
    excludedInactive,
    excludedHealthyPk,
    excludedComparatorOrBackground,
    excludedThirdPartyOwned,
    excludedVerifiedAssetAssociation,
    excludedInferredSponsorAssociation,
    excludedPartneredUnverifiedSplit,
    excludedUnverifiedOwnership,
    excludedDuplicateStem,
    excludedTruncatedOverCap,
    includedPrograms: rawPrograms.length,
    rightsCoverage,
    samples: excludedSamples,
  };

  const makeNonCompleted = (
    status: Exclude<ModelStatus, "completed">,
    reason: string,
    staticRnpv: number | null = null,
    optimalAction = "Simulation paused — resolve data issue or adjust override",
  ): CompanyValuationSummary => ({
    modelVersion: MODEL_VERSION,
    modelStatus: status,
    statusReason: reason,
    asOf,
    rollouts: simsPerStep,
    paths: nPaths,
    commercialDcfUsd,
    cliff5ySalesUsd,
    pipelineMctsMeanUsd: null,
    pipelineMctsSeUsd: null,
    pipelineP10Usd: null,
    pipelineP50Usd: null,
    pipelineP90Usd: null,
    pipelineRnpvPolicyMeanUsd: null,
    pipelineRnpvPolicySeUsd: null,
    pipelineStaticRnpvUsd: staticRnpv,
    cashBudgetUsd: budgetBreakdown.budgetUsd,
    cashDepletionRatePct: null,
    rnpvDepletionRatePct: null,
    policyDiffMeanUsd: null,
    policyDiffSeUsd: null,
    budgetBreakdown,
    excludedPrograms,
    rightsCoverage,
    containsHypotheticalAssumptions: false,
    hypotheticalProgramCount: 0,
    mctsOptimalAction: optimalAction,
    programs: [],
  });

  if (cashBasisUncertain) {
    return makeNonCompleted(
      "uncertain_cash_basis",
      "Cash reporting basis (unrestricted vs restricted cash) could not be verified for this period.",
    );
  }
  if (budgetCalc.status === "data_anomaly") {
    return makeNonCompleted(
      "data_anomaly",
      budgetCalc.note || "Reported cash is negative.",
    );
  }
  if (budgetCalc.status === "unavailable_cash") {
    return makeNonCompleted(
      "unavailable_cash",
      budgetCalc.note || "SEC cash balance is missing.",
    );
  }
  if (freshness.futureDisclosure) {
    return makeNonCompleted(
      "data_anomaly",
      `Cash disclosure date (${freshness.cashDate}) is after as-of date (${asOf}).`,
    );
  }
  if (freshness.isStale && !opts.allowStaleCash) {
    return makeNonCompleted(
      "stale_cash",
      freshness.ageDays !== null
        ? `Cash balance is ${freshness.ageDays} days old (${freshness.cashDate}), exceeding the ${CASH_STALE_THRESHOLD_DAYS}-day threshold.`
        : "Cash disclosure date is missing; freshness cannot be verified.",
    );
  }
  if (!rawPrograms.length) {
    const unverifiedRightsCount =
      sponsorAssociatedUnverifiedTrials + unknownEconomicRightsTrials;
    if (unverifiedRightsCount > 0) {
      return makeNonCompleted(
        "unverified_pipeline_rights",
        `${unverifiedRightsCount} active non-PK clinical trial(s) excluded pending verified economic rights; exclusion does not imply zero asset value.`,
        null,
        "Simulation paused — unverified pipeline economic rights",
      );
    }
    return makeNonCompleted(
      "no_active_programs",
      "No active deduplicated interventional trials after filtering.",
      null,
      products.length > 0
        ? "No active pipeline trials — review commercial portfolio"
        : "No active pipeline or commercial assets indexed",
    );
  }

  const cashBudgetUsd = budgetCalc.budgetUsd!;

  const analyticProgram = (
    idx: number,
    fromStage: number,
    fromQ: number,
    limit: number,
  ): [number, number] => {
    const prog = rawPrograms[idx];
    let cost = 0;
    let surv = 1;
    let q = fromQ;
    for (let k = fromStage; k < 4; k++) {
      if (q >= limit) return [-cost, 0];
      cost += surv * prog.arch.stageCostUsd[k] * costMult * df[q];
      surv *= prog.arch.stagePos[k];
      q += prog.arch.stageDurationQ[k] + (k === prog.stage ? delayAddQ : 0);
    }
    const prob = q <= limit ? surv : 0;
    return [prob * prog.payout * df[Math.min(q, limit)] - cost, prob];
  };

  const staticValues = rawPrograms.map((_, i) =>
    analyticProgram(i, rawPrograms[i].stage, 0, horizon),
  );
  const staticAnalyticRnpvUsd = staticValues.reduce(
    (s, [v]) => s + Math.max(0, v),
    0,
  );

  type SimState = LedgerState;
  const ledgerPrograms = rawPrograms.map((p) => ({
    stageCostUsd: p.arch.stageCostUsd,
    stageDurationQ: p.arch.stageDurationQ,
    stagePos: p.arch.stagePos,
    payout: p.payout,
    initialStage: p.stage,
  }));
  const ledgerParams = {
    overhead: quarterlyOverhead,
    costMult,
    delayAddQ,
    df,
    assetSalePct,
  };

  const legalActions = (s: SimState): number[] => {
    if (s.ruined || s.q >= horizon) return [];
    const out = [-1];
    for (let i = 0; i < rawPrograms.length; i++) {
      const [k, rem] = s.jobs[i];
      if (
        k >= 0 &&
        k < 4 &&
        rem === 0 &&
        rawPrograms[i].arch.stageCostUsd[k] * costMult <=
          s.cash - quarterlyOverhead
      ) {
        out.push(i);
      }
    }
    return out;
  };

  const stepState = (
    s: SimState,
    action: number,
    drawFn: (i: number, k: number, p: number) => boolean,
  ): [SimState, number] => {
    const res = stepLedgerOnce(s, action, ledgerPrograms, drawFn, ledgerParams);
    return [res.nextState, res.reward];
  };

  const rnpvChoice = (s: SimState): number => {
    const acts = legalActions(s);
    let bestA = -1;
    let bestV = 0;
    for (const a of acts) {
      if (a < 0) continue;
      const k = s.jobs[a][0];
      const cost = rawPrograms[a].arch.stageCostUsd[k] * costMult;
      const durQ =
        rawPrograms[a].arch.stageDurationQ[k] +
        (k === rawPrograms[a].stage ? delayAddQ : 0);
      // Overhead survival reserve ensures fair benchmark without suicidal 1-quarter insolvency
      const reserve = quarterlyOverhead * Math.min(durQ, horizon - s.q);
      if (cost + reserve > s.cash) continue;
      const [v] = analyticProgram(a, k, s.q, horizon);
      if (v > bestV) {
        bestV = v;
        bestA = a;
      }
    }
    return bestA;
  };

  const stateKey = (s: SimState) =>
    `${s.q}|${Math.round(s.cash / 1e6)}|${s.jobs.map(([k, n]) => `${k}:${n}`).join(",")}`;

  const chooseMcts = (root: SimState, scaleRef: number) => {
    const acts = legalActions(root);
    if (acts.length <= 1) return { action: acts[0] ?? -1, visits: {} as Record<number, number> };

    const tree = new Map<
      string,
      Map<number, { n: number; v: number }>
    >();
    const ensure = (s: SimState) => {
      const key = stateKey(s);
      let node = tree.get(key);
      if (!node) {
        node = new Map();
        const l = legalActions(s).slice();
        for (let i = l.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [l[i], l[j]] = [l[j], l[i]];
        }
        for (const a of l) node.set(a, { n: 0, v: 0 });
        tree.set(key, node);
      }
      return node;
    };
    ensure(root);

    const tables: number[][][] = [];
    const refs: number[] = [];
    const getScenario = (k: number) => {
      while (tables.length <= k) {
        const tbl = rawPrograms.map(() => [rng(), rng(), rng(), rng()]);
        const dr = (i: number, st: number, p: number) => tbl[i][st] < p;
        let rs = root;
        let rv = 0;
        while (!rs.ruined && rs.q < horizon) {
          const ra = rnpvChoice(rs);
          const [ns, rr] = stepState(rs, ra, dr);
          rv += rr;
          rs = ns;
        }
        tables.push(tbl);
        refs.push(rv);
      }
      const tbl = tables[k];
      return {
        draw: (i: number, st: number, p: number) => tbl[i][st] < p,
        vRef: refs[k],
      };
    };

    const select = (s: SimState) => {
      const node = tree.get(stateKey(s))!;
      let total = 0;
      for (const e of node.values()) total += e.n;
      const denom = Math.max(1e6, scaleRef) * df[s.q];
      let bestA = -1;
      let bestUcb = -Infinity;
      for (const [a, e] of node.entries()) {
        if (e.n === 0) return a;
        const ucb =
          e.v / e.n / denom + 0.3 * Math.sqrt(Math.log(total + 1) / e.n);
        if (ucb > bestUcb) {
          bestUcb = ucb;
          bestA = a;
        }
      }
      return bestA;
    };

    for (let sim = 0; sim < simsPerStep; sim++) {
      const rootNode = tree.get(stateKey(root))!;
      const a0 = select(root);
      const { draw, vRef } = getScenario(rootNode.get(a0)!.n);
      const path: [{ n: number; v: number }, number][] = [];
      let [s, r] = stepState(root, a0, draw);
      path.push([rootNode.get(a0)!, r]);

      while (!s.ruined && s.q < horizon) {
        const key = stateKey(s);
        if (!tree.has(key)) {
          ensure(s);
          break;
        }
        if (!tree.get(key)!.size) break;
        const a = select(s);
        const entry = tree.get(key)!.get(a)!;
        const [ns, nr] = stepState(s, a, draw);
        path.push([entry, nr]);
        s = ns;
      }

      let future = 0;
      while (!s.ruined && s.q < horizon) {
        const ra = rnpvChoice(s);
        const [ns, rr] = stepState(s, ra, draw);
        future += rr;
        s = ns;
      }
      future -= vRef;
      for (let i = path.length - 1; i >= 0; i--) {
        future += path[i][1];
        path[i][0].n += 1;
        path[i][0].v += future;
      }
    }

    const rn = tree.get(stateKey(root))!;
    let bestA = acts[0];
    let bestScore = -Infinity;
    const visits: Record<number, number> = {};
    for (const [a, e] of rn.entries()) {
      visits[a] = e.n;
      const score = e.n * 1e9 + (e.n > 0 ? e.v / e.n : -1e15);
      if (score > bestScore) {
        bestScore = score;
        bestA = a;
      }
    }
    return { action: bestA, visits };
  };

  const initial: SimState = {
    q: 0,
    cash: cashBudgetUsd,
    jobs: rawPrograms.map((p) => [p.stage, 0]),
    ruined: false,
  };
  const scaleRef = Math.max(
    100e6,
    ...rawPrograms.map((p) => p.payout * 0.25),
  );
  const rootSearch = chooseMcts(initial, scaleRef);

  // Run paired CRN comparison paths for MCTS vs fair cash-constrained Static rNPV policy
  // plus fixed baseline policy (costMult=1, delayAddQ=0 decision rule) evaluated under stress.
  const baseAnalyticProgram = (
    idx: number,
    fromStage: number,
    fromQ: number,
    limit: number,
  ): [number, number] => {
    const prog = rawPrograms[idx];
    let cost = 0;
    let surv = 1;
    let q = fromQ;
    for (let k = fromStage; k < 4; k++) {
      if (q >= limit) return [-cost, 0];
      cost += surv * prog.arch.stageCostUsd[k] * df[q];
      surv *= prog.arch.stagePos[k];
      q += prog.arch.stageDurationQ[k];
    }
    const prob = q <= limit ? surv : 0;
    return [prob * prog.payout * df[Math.min(q, limit)] - cost, prob];
  };
  const fixedBaseChoice = (s: SimState): number => {
    const acts = legalActions(s);
    let bestA = -1;
    let bestV = 0;
    for (const a of acts) {
      if (a < 0) continue;
      const k = s.jobs[a][0];
      const cost = rawPrograms[a].arch.stageCostUsd[k] * costMult;
      const durQ =
        rawPrograms[a].arch.stageDurationQ[k] +
        (k === rawPrograms[a].stage ? delayAddQ : 0);
      const reserve = quarterlyOverhead * Math.min(durQ, horizon - s.q);
      if (cost + reserve > s.cash) continue;
      const [v] = baseAnalyticProgram(a, k, s.q, horizon);
      if (v > bestV) {
        bestV = v;
        bestA = a;
      }
    }
    return bestA;
  };
  const isStressed = effectiveCostIncreasePct > 0 || delayAddQ > 0;
  const mctsVals: number[] = [];
  const rnpvVals: number[] = [];
  const fixedStressVals: number[] = [];
  const diffVals: number[] = [];
  let mctsDepleted = 0;
  let rnpvDepleted = 0;
  for (let p = 0; p < nPaths; p++) {
    const tbl = rawPrograms.map(() => [rng(), rng(), rng(), rng()]);
    const dr = (i: number, st: number, pr: number) => tbl[i][st] < pr;

    let sR = initial;
    let valR = 0;
    while (!sR.ruined && sR.q < horizon) {
      const a = rnpvChoice(sR);
      const [ns, r] = stepState(sR, a, dr);
      valR += r;
      sR = ns;
    }
    if (sR.ruined) rnpvDepleted++;
    rnpvVals.push(valR);

    if (isStressed) {
      let sF = initial;
      let valF = 0;
      while (!sF.ruined && sF.q < horizon) {
        const a = fixedBaseChoice(sF);
        const [ns, r] = stepState(sF, a, dr);
        valF += r;
        sF = ns;
      }
      fixedStressVals.push(valF);
    }

    let sM = initial;
    let valM = 0;
    const [ns0, r0] = stepState(sM, rootSearch.action, dr);
    valM += r0;
    sM = ns0;
    while (!sM.ruined && sM.q < horizon) {
      const a = sM.q < 4 && p < 20 ? chooseMcts(sM, scaleRef).action : rnpvChoice(sM);
      const [ns, r] = stepState(sM, a, dr);
      valM += r;
      sM = ns;
    }
    if (sM.ruined) mctsDepleted++;
    mctsVals.push(valM);
    diffVals.push(valM - valR);
  }

  const meanOf = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const seOf = (arr: number[], mu: number) =>
    Math.sqrt(
      arr.reduce((s, x) => s + (x - mu) ** 2, 0) /
        Math.max(1, arr.length - 1) /
        arr.length,
    );

  const mctsMean = meanOf(mctsVals);
  const mctsSe = seOf(mctsVals, mctsMean);
  const rnpvMean = meanOf(rnpvVals);
  const rnpvSe = seOf(rnpvVals, rnpvMean);
  const fixedPolicyStressedMeanUsd = isStressed ? meanOf(fixedStressVals) : rnpvMean;
  const diffMean = meanOf(diffVals);
  const diffSe = seOf(diffVals, diffMean);
  const sortedM = mctsVals.slice().sort((a, b) => a - b);
  const bestAct = rootSearch.action;
  const mctsOptimalAction =
    bestAct >= 0
      ? `Advance ${rawPrograms[bestAct].label} (${STAGE_NAMES[rawPrograms[bestAct].stage]})`
      : "Preserve R&D cash (Hold / Defer start)";

  return {
    modelVersion: MODEL_VERSION,
    modelStatus: "completed",
    statusReason: null,
    asOf,
    rollouts: simsPerStep,
    paths: nPaths,
    commercialDcfUsd,
    cliff5ySalesUsd,
    pipelineMctsMeanUsd: mctsMean,
    pipelineMctsSeUsd: mctsSe,
    pipelineP10Usd: sortedM[Math.floor(0.1 * (nPaths - 1))],
    pipelineP50Usd: sortedM[Math.floor(0.5 * (nPaths - 1))],
    pipelineP90Usd: sortedM[Math.floor(0.9 * (nPaths - 1))],
    pipelineRnpvPolicyMeanUsd: rnpvMean,
    pipelineRnpvPolicySeUsd: rnpvSe,
    pipelineStaticRnpvUsd: staticAnalyticRnpvUsd,
    fixedPolicyStressedMeanUsd,
    costIncreasePctApplied: effectiveCostIncreasePct,
    delayMonthsApplied: effectiveDelayMonths,
    delayQuartersRounded: delayAddQ,
    delaySemantics: "once_per_program_current_stage",
    cashBudgetUsd,
    cashDepletionRatePct: (mctsDepleted / nPaths) * 100,
    rnpvDepletionRatePct: (rnpvDepleted / nPaths) * 100,
    policyDiffMeanUsd: diffMean,
    policyDiffSeUsd: diffSe,
    budgetBreakdown,
    excludedPrograms,
    rightsCoverage,
    containsHypotheticalAssumptions,
    hypotheticalProgramCount,
    mctsOptimalAction,
    programs: rawPrograms.map((p, i) => {
      const visits = rootSearch.visits[i] ?? 0;
      return {
        id: p.id,
        label: p.label,
        trialId: p.trialId,
        canonicalAsset: p.canonicalAsset,
        ownershipStatus: p.ownershipStatus,
        rightsEvidenceTier: p.rightsEvidenceTier,
        evidenceStatus: p.evidenceStatus,
        economicShare: p.economicShare,
        costShare: p.costShare,
        territory: p.territory,
        partner: p.partner,
        ownershipBasis: p.ownershipBasis,
        ownershipSourceUrl: p.ownershipSourceUrl,
        accessionNumber: p.accessionNumber,
        disclosureDate: p.disclosureDate,
        relevantSection: p.relevantSection,
        isHypotheticalAssumption: p.isHypotheticalAssumption,
        archetype: p.arch,
        stage: p.stage,
        stageLabel: STAGE_NAMES[p.stage],
        cumulativePosPct: staticValues[i][1] * 100,
        eligiblePatients: p.arch.eligiblePatients,
        treatedSharePct: p.arch.treatedSharePct,
        annualPriceUsd: p.arch.annualPriceUsd,
        marginPct: p.arch.marginPct,
        peakSalesUsd: p.peakSales,
        launchPvUsd: p.payout,
        analyticRnpvUsd: staticValues[i][0],
        mctsVisits: visits,
        visitSharePct: simsPerStep > 0 ? (visits / simsPerStep) * 100 : 0,
      };
    }),
  };
}
