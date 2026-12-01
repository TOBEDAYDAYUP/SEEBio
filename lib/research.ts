/** Public demonstration snapshot. Monetary statement fields and drug sales are USD billions. */
export const provenance = {
  id: "seebio-demo-2026-12",
  label: "SEEBIO demonstration dataset",
  asOf: "2026-12-01",
  baselineYear: 2026,
  geography: "United States",
  version: "1.0",
  description:
    "Fictional issuers, therapies, trials, events and numerical inputs for exploring the platform. Disease names are real. All population figures and historical points are illustrative.",
} as const;

export interface Company {
  id: string;
  name: string;
  ticker: string;
  area: string;
  cap: number;
  price: number;
  revenue: number;
  cash: number;
  debt: number;
  rd: number;
  earnings: number;
  factors: number[];
  color: string;
}
export interface Drug {
  id: string;
  name: string;
  companyId: string;
  modality: string;
  mechanism: string;
  sales: number;
}
export type ForecastModel = "Compound growth" | "Linear trend";
export interface Disease {
  id: string;
  name: string;
  area: string;
  baseline: number;
  growth: number;
  model: ForecastModel;
  history: { year: number; patients: number }[];
}
export interface Program {
  id: string;
  drugId: string;
  diseaseId: string;
  stage: string;
  subgroup: string;
}
export interface Trial {
  id: string;
  title: string;
  programId: string;
  status: string;
  enrollment: number;
  endpoint: string;
}
export interface Catalyst {
  id: string;
  title: string;
  programId: string;
  date: string;
  certainty: "Estimated" | "Confirmed";
  type: string;
}

export const factorNames = [
  "Financial Strength",
  "Pipeline Strength",
  "Market Opportunity",
  "Competitive Position",
  "Revenue Diversification",
  "Patent Protection",
] as const;
export const companies: Company[] = [
  {
    id: "asterion",
    name: "Asterion Therapeutics",
    ticker: "ASTR",
    area: "Immunology",
    cap: 84.6,
    price: 146.28,
    revenue: 12.4,
    cash: 6.2,
    debt: 2.8,
    rd: 3.1,
    earnings: 2.23,
    factors: [88, 82, 84, 76, 68, 82],
    color: "#43cbb2",
  },
  {
    id: "meridian",
    name: "Meridian Biosciences",
    ticker: "MRDB",
    area: "Oncology",
    cap: 57.2,
    price: 92.64,
    revenue: 7.86,
    cash: 3.6,
    debt: 3.1,
    rd: 2.56,
    earnings: 1.11,
    factors: [74, 89, 82, 78, 65, 79],
    color: "#829be4",
  },
  {
    id: "valence",
    name: "Valence Pharma",
    ticker: "VLNC",
    area: "Metabolic disease",
    cap: 112.8,
    price: 218.45,
    revenue: 18.6,
    cash: 9.3,
    debt: 6.7,
    rd: 4.2,
    earnings: 4.04,
    factors: [90, 77, 91, 72, 75, 78],
    color: "#d2aa67",
  },
  {
    id: "northline",
    name: "Northline Biologics",
    ticker: "NRLB",
    area: "Neurology",
    cap: 26.8,
    price: 63.87,
    revenue: 4.13,
    cash: 1.7,
    debt: 1.4,
    rd: 1.35,
    earnings: 0.38,
    factors: [68, 79, 74, 71, 58, 80],
    color: "#b396dc",
  },
  {
    id: "lumenvale",
    name: "Lumenvale Therapeutics",
    ticker: "LMVL",
    area: "Immunology",
    cap: 36.1,
    price: 74.61,
    revenue: 5.92,
    cash: 2.48,
    debt: 1.3,
    rd: 1.5,
    earnings: 0.84,
    factors: [76, 75, 80, 67, 63, 72],
    color: "#ea9c82",
  },
  {
    id: "oriel",
    name: "Oriel Life Sciences",
    ticker: "ORLS",
    area: "Oncology",
    cap: 18.4,
    price: 47.32,
    revenue: 3.28,
    cash: 1.19,
    debt: 0.97,
    rd: 1.02,
    earnings: 0.22,
    factors: [62, 72, 78, 64, 59, 76],
    color: "#79afce",
  },
];

export const drugs: Drug[] = [
  {
    id: "at-101",
    name: "AT-101",
    companyId: "asterion",
    modality: "Monoclonal antibody",
    mechanism: "Inflammatory signaling modulation",
    sales: 6.8,
  },
  {
    id: "at-202",
    name: "AT-202",
    companyId: "asterion",
    modality: "Small molecule",
    mechanism: "Selective kinase inhibition",
    sales: 0,
  },
  {
    id: "mb-140",
    name: "MB-140",
    companyId: "meridian",
    modality: "Small molecule",
    mechanism: "Tumor signaling inhibition",
    sales: 4.62,
  },
  {
    id: "mb-320",
    name: "MB-320",
    companyId: "meridian",
    modality: "Monoclonal antibody",
    mechanism: "Tumor receptor blockade",
    sales: 0,
  },
  {
    id: "vp-108",
    name: "VP-108",
    companyId: "valence",
    modality: "Peptide",
    mechanism: "Metabolic receptor agonism",
    sales: 9.5,
  },
  {
    id: "vp-240",
    name: "VP-240",
    companyId: "valence",
    modality: "Small molecule",
    mechanism: "Metabolic signaling modulation",
    sales: 0,
  },
  {
    id: "nb-113",
    name: "NB-113",
    companyId: "northline",
    modality: "Monoclonal antibody",
    mechanism: "Immune pathway modulation",
    sales: 2.45,
  },
  {
    id: "nb-210",
    name: "NB-210",
    companyId: "northline",
    modality: "Small molecule",
    mechanism: "Neuroinflammatory signaling modulation",
    sales: 0,
  },
  {
    id: "lt-150",
    name: "LT-150",
    companyId: "lumenvale",
    modality: "Small molecule",
    mechanism: "Selective receptor modulation",
    sales: 3.24,
  },
  {
    id: "lt-307",
    name: "LT-307",
    companyId: "lumenvale",
    modality: "Monoclonal antibody",
    mechanism: "Inflammatory cytokine blockade",
    sales: 0,
  },
  {
    id: "ol-180",
    name: "OL-180",
    companyId: "oriel",
    modality: "Small molecule",
    mechanism: "Tumor signaling inhibition",
    sales: 1.84,
  },
  {
    id: "ol-290",
    name: "OL-290",
    companyId: "oriel",
    modality: "Monoclonal antibody",
    mechanism: "Tumor receptor blockade",
    sales: 0,
  },
];

function history(points: number[]) {
  return [2016, 2019, 2022, 2026].map((year, i) => ({
    year,
    patients: points[i],
  }));
}
export const diseases: Disease[] = [
  {
    id: "psoriasis",
    name: "Plaque psoriasis",
    area: "Immunology",
    baseline: 6800000,
    growth: 0.016,
    model: "Linear trend",
    history: history([5860000, 6150000, 6390000, 6800000]),
  },
  {
    id: "arthritis",
    name: "Rheumatoid arthritis",
    area: "Immunology",
    baseline: 1520000,
    growth: 0.019,
    model: "Linear trend",
    history: history([1280000, 1340000, 1410000, 1520000]),
  },
  {
    id: "lung-cancer",
    name: "Non-small cell lung cancer",
    area: "Oncology",
    baseline: 640000,
    growth: 0.028,
    model: "Compound growth",
    history: history([486000, 519000, 574000, 640000]),
  },
  {
    id: "diabetes",
    name: "Type 2 diabetes",
    area: "Metabolic disease",
    baseline: 28700000,
    growth: 0.023,
    model: "Compound growth",
    history: history([22200000, 24100000, 26100000, 28700000]),
  },
  {
    id: "ms",
    name: "Multiple sclerosis",
    area: "Neurology",
    baseline: 960000,
    growth: 0.012,
    model: "Linear trend",
    history: history([840000, 879000, 910000, 960000]),
  },
  {
    id: "obesity",
    name: "Obesity",
    area: "Metabolic disease",
    baseline: 92500000,
    growth: 0.018,
    model: "Compound growth",
    history: history([75200000, 80000000, 86000000, 92500000]),
  },
];
const program = (
  id: string,
  drugId: string,
  diseaseId: string,
  stage: string,
  subgroup: string,
): Program => ({ id, drugId, diseaseId, stage, subgroup });
export const programs = [
  program(
    "p01",
    "at-101",
    "psoriasis",
    "Approved",
    "Adults with moderate to severe disease",
  ),
  program(
    "p02",
    "at-101",
    "arthritis",
    "Phase III",
    "Adults with an inadequate first-line response",
  ),
  program(
    "p03",
    "at-202",
    "psoriasis",
    "Phase II",
    "Adults with persistent symptoms",
  ),
  program(
    "p04",
    "mb-140",
    "lung-cancer",
    "Approved",
    "Previously treated adults",
  ),
  program(
    "p05",
    "mb-320",
    "lung-cancer",
    "Phase III",
    "Adults receiving first-line treatment",
  ),
  program(
    "p06",
    "vp-108",
    "diabetes",
    "Approved",
    "Adults with type 2 diabetes",
  ),
  program(
    "p07",
    "vp-108",
    "obesity",
    "Regulatory Review",
    "Adults meeting study weight criteria",
  ),
  program(
    "p08",
    "vp-240",
    "diabetes",
    "Phase II",
    "Adults receiving background therapy",
  ),
  program("p09", "nb-113", "ms", "Approved", "Adults with relapsing disease"),
  program("p10", "nb-210", "ms", "Phase I", "Adults with progressive disease"),
  program(
    "p11",
    "lt-150",
    "arthritis",
    "Approved",
    "Adults with active disease",
  ),
  program(
    "p12",
    "lt-307",
    "psoriasis",
    "Phase III",
    "Adults with moderate to severe disease",
  ),
  program(
    "p13",
    "ol-180",
    "lung-cancer",
    "Approved",
    "Previously treated adults",
  ),
  program(
    "p14",
    "ol-290",
    "lung-cancer",
    "Phase II",
    "Adults with recurrent disease",
  ),
];
export const trials: Trial[] = [
  {
    id: "SB-TR-001",
    title: "HORIZON arthritis outcomes study",
    programId: "p02",
    status: "Active, not recruiting",
    enrollment: 628,
    endpoint: "Change in joint symptom score",
  },
  {
    id: "SB-TR-002",
    title: "CLEAR plaque psoriasis study",
    programId: "p03",
    status: "Recruiting",
    enrollment: 180,
    endpoint: "Change in skin severity score",
  },
  {
    id: "SB-TR-003",
    title: "SPECTRUM first-line lung cancer study",
    programId: "p05",
    status: "Active, not recruiting",
    enrollment: 514,
    endpoint: "Progression-free survival",
  },
  {
    id: "SB-TR-004",
    title: "SUMMIT weight management study",
    programId: "p07",
    status: "Completed",
    enrollment: 702,
    endpoint: "Percent change in body weight",
  },
  {
    id: "SB-TR-005",
    title: "FIELD glycemic outcomes study",
    programId: "p08",
    status: "Recruiting",
    enrollment: 245,
    endpoint: "Change in glycated hemoglobin",
  },
  {
    id: "SB-TR-006",
    title: "NORTH progressive disease study",
    programId: "p10",
    status: "Recruiting",
    enrollment: 54,
    endpoint: "Treatment-emergent adverse events",
  },
  {
    id: "SB-TR-007",
    title: "VISTA skin outcomes study",
    programId: "p12",
    status: "Active, not recruiting",
    enrollment: 426,
    endpoint: "Change in skin severity score",
  },
  {
    id: "SB-TR-008",
    title: "ORBIT recurrent disease study",
    programId: "p14",
    status: "Recruiting",
    enrollment: 192,
    endpoint: "Objective response rate",
  },
];
export const catalysts: Catalyst[] = [
  {
    id: "c01",
    title: "HORIZON Phase III readout",
    programId: "p02",
    date: "2026-12-14",
    certainty: "Estimated",
    type: "Clinical readout",
  },
  {
    id: "c02",
    title: "SPECTRUM investigator presentation",
    programId: "p05",
    date: "2026-12-18",
    certainty: "Confirmed",
    type: "Conference",
  },
  {
    id: "c03",
    title: "VP-108 label expansion review",
    programId: "p07",
    date: "2027-01-22",
    certainty: "Estimated",
    type: "Regulatory review",
  },
  {
    id: "c04",
    title: "NORTH recruitment update",
    programId: "p10",
    date: "2027-02-04",
    certainty: "Estimated",
    type: "Trial update",
  },
  {
    id: "c05",
    title: "VISTA clinical briefing",
    programId: "p12",
    date: "2027-02-16",
    certainty: "Confirmed",
    type: "Clinical briefing",
  },
  {
    id: "c06",
    title: "ORBIT interim presentation",
    programId: "p14",
    date: "2027-03-09",
    certainty: "Estimated",
    type: "Conference",
  },
];

export function score(company: Company): number {
  if (
    company.factors.length !== factorNames.length ||
    company.factors.some((x) => !Number.isFinite(x) || x < 0 || x > 100)
  )
    throw new Error("Six valid dimension scores are required.");
  return Math.round(
    company.factors.reduce((sum, dimension) => sum + dimension, 0) /
      factorNames.length,
  );
}

export function forecast(
  disease: Disease,
  years: number,
  scenario = "Base",
): number {
  if (!Number.isInteger(years) || years < 0 || years > 10)
    throw new RangeError("Select a forecast horizon of 0 to 10 years.");
  const multipliers: Record<string, number> = {
    low: 0.5,
    base: 1,
    high: 1.5,
    bear: 0.5,
    bull: 1.5,
  };
  const factor = multipliers[scenario.toLowerCase()];
  if (!Number.isFinite(factor)) throw new Error("Select Low, Base or High.");
  const growth = disease.growth * factor;
  const multiplier =
    disease.model === "Linear trend"
      ? 1 + growth * years
      : (1 + growth) ** years;
  return Math.round(disease.baseline * multiplier);
}

/** Annual gross opportunity in USD. Eligibility and penetration are fractions in [0, 1]. */
export function opportunity(
  population: number,
  eligibility: number,
  share: number,
  price: number,
): number {
  if (
    ![population, eligibility, share, price].every(Number.isFinite) ||
    population < 0 ||
    price < 0 ||
    [eligibility, share].some((x) => x < 0 || x > 1)
  )
    throw new RangeError(
      "Use non-negative population and price, and fractions between zero and one.",
    );
  return population * eligibility * share * price;
}

export const snapshot = {
  provenance,
  companies,
  drugs,
  diseases,
  programs,
  trials,
  catalysts,
};
export type ResearchSnapshot = typeof snapshot;
export interface ResearchProvider {
  getSnapshot(): Promise<ResearchSnapshot>;
}
export function validateSnapshot(data: ResearchSnapshot) {
  for (const collection of [
    data.companies,
    data.drugs,
    data.diseases,
    data.programs,
    data.trials,
    data.catalysts,
  ]) {
    if (new Set(collection.map((x) => x.id)).size !== collection.length)
      throw new Error("Duplicate research record ID.");
  }
  const has = (rows: { id: string }[], id: string) =>
    rows.some((row) => row.id === id);
  if (
    data.drugs.some((x) => !has(data.companies, x.companyId)) ||
    data.programs.some(
      (x) => !has(data.drugs, x.drugId) || !has(data.diseases, x.diseaseId),
    ) ||
    [...data.trials, ...data.catalysts].some(
      (x) => !has(data.programs, x.programId),
    )
  )
    throw new Error("Broken research record link.");
  for (const company of data.companies) score(company);
  for (const d of data.diseases) {
    if (
      !Number.isFinite(d.baseline) ||
      d.baseline <= 0 ||
      !Number.isFinite(d.growth) ||
      !d.history.some(
        (x) =>
          x.year === data.provenance.baselineYear && x.patients === d.baseline,
      )
    )
      throw new Error("Invalid disease baseline.");
  }
  return data;
}
export const demoProvider: ResearchProvider = {
  async getSnapshot() {
    return validateSnapshot(snapshot);
  },
};
