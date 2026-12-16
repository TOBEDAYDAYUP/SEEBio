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
  asOfIso: string,
): number | null {
  if (!expiryIso) return null;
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

export type ModeledProduct = {
  key: string;
  drug: PublicDrug;
  archetype: ArchetypeSpec;
  remainingProtectionYears: number | null;
  estSalesUsd: number;
  estMarginPct: number;
  estDcfUsd: number;
  eligiblePatients: number;
  treatedSharePct: number;
  annualPriceUsd: number;
  decayAfterCliff: number;
  basis: "SEC revenue-anchored" | "Archetype benchmark" | "Discontinued";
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
    let weight = 0;
    if (!discontinued) {
      if (drug.applType === "ANDA") weight = 0.35;
      else if (rem !== null && rem > 0) {
        weight =
          3.4 +
          Math.min(2.5, (drug.patentCount ?? 0) * 0.25) +
          (drug.applType === "BLA" ? 1.2 : 0);
      } else {
        weight = 1.15;
      }
    }
    return { drug, archetype, rem, discontinued, weight };
  });

  const totalWeight = meta.reduce((s, m) => s + m.weight, 0);
  const useSec = secRev !== null && secRev > 0 && totalWeight > 0;

  return meta.map((m) => {
    const { drug, archetype, rem, discontinued, weight } = m;
    const isGeneric = drug.applType === "ANDA";
    const margin =
      secMargin !== null
        ? isGeneric
          ? Math.min(secMargin, 22)
          : secMargin
        : archetype.marginPct;
    const decay =
      drug.applType === "BLA"
        ? Math.min(archetype.decayAfterCliff, 0.28)
        : archetype.decayAfterCliff;

    let sales = 0;
    let basis: ModeledProduct["basis"] = "Discontinued";
    if (!discontinued) {
      if (useSec) {
        sales = secRev! * (weight / totalWeight);
        basis = "SEC revenue-anchored";
      } else {
        const protBoost = rem !== null && rem > 0 ? 1.35 : 0.65;
        const genericScale = isGeneric ? 0.4 : 1;
        sales =
          archetype.eligiblePatients *
          (archetype.treatedSharePct / 100) *
          archetype.annualPriceUsd *
          0.18 *
          protBoost *
          genericScale;
        basis = "Archetype benchmark";
      }
    }

    const runway = rem !== null ? Math.max(0, rem) : isGeneric ? 10 : 0;
    const dcf = tenYearDcf(sales, margin, runway, decay, discountRate);

    // Express implied patient funnel consistent with sales when active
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
      eligiblePatients: impliedEligible,
      treatedSharePct,
      annualPriceUsd,
      decayAfterCliff: decay,
      basis,
    };
  });
}

export type ScenarioMode = "baseline" | "cost" | "delay" | "tight";

export type PipelineProgramModel = {
  id: string;
  label: string;
  trialId: string;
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

export type CompanyValuationSummary = {
  rollouts: number;
  paths: number;
  commercialDcfUsd: number;
  cliff5ySalesUsd: number;
  pipelineMctsMeanUsd: number;
  pipelineMctsSeUsd: number;
  pipelineP10Usd: number;
  pipelineP50Usd: number;
  pipelineP90Usd: number;
  pipelineRnpvPolicyMeanUsd: number;
  pipelineStaticRnpvUsd: number;
  cashBudgetUsd: number;
  cashDepletionRatePct: number;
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
  "standard of care",
  "methylprednisolone",
];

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
  } = {},
): CompanyValuationSummary {
  const scenario = opts.scenario ?? "baseline";
  const rate = opts.discountRate ?? 0.1;
  const simsPerStep = opts.budget ?? 512;
  const nPaths = opts.paths ?? 200;
  const rng = mulberry32(opts.seed ?? 42);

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

  const costMult = scenario === "cost" ? 1.35 : 1.0;
  const delayAddQ = scenario === "delay" ? 2 : 0;
  const baseCash =
    company.financials?.cashUsd && company.financials.cashUsd > 0
      ? Math.max(180e6, Math.min(company.financials.cashUsd * 0.45, 4_500e6))
      : 650e6;
  const cashBudgetUsd = scenario === "tight" ? baseCash * 0.5 : baseCash;
  const horizon = 32;
  const quarterlyOverhead = 4e6;
  const df = Array.from({ length: horizon + 1 }, (_, q) =>
    Math.pow(1 + rate, -q / 4),
  );

  // Prioritize active trials & higher phases first; pick novel lead molecule over backbone chemo
  const sortedTrials = trials.slice().sort((a, b) => {
    const actA = ACTIVE_STATUSES.has(a.status) ? 1 : 0;
    const actB = ACTIVE_STATUSES.has(b.status) ? 1 : 0;
    if (actB !== actA) return actB - actA;
    const stB = parseStage(b.phase, b.status);
    const stA = parseStage(a.phase, a.status);
    if (stB !== stA) return stB - stA;
    return b.date.localeCompare(a.date);
  });

  const seenIntervention = new Set<string>();
  const rawPrograms: {
    id: string;
    label: string;
    trialId: string;
    arch: ArchetypeSpec;
    stage: number;
    payout: number;
    peakSales: number;
  }[] = [];

  for (const t of sortedTrials) {
    const iv =
      t.interventions.find(
        (x) => !BACKBONE_COMPARATORS.some((b) => x.toLowerCase().includes(b)),
      ) ||
      t.interventions[0] ||
      t.id;
    const key = iv.toLowerCase();
    if (seenIntervention.has(key)) continue;
    seenIntervention.add(key);
    const arch = classifyArchetype(
      `${t.title} ${t.conditions.join(" ")} ${iv}`,
      "NDA",
    );
    const stage = parseStage(t.phase, t.status);
    const peakSales =
      arch.eligiblePatients *
      (arch.treatedSharePct / 100) *
      arch.annualPriceUsd;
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
      arch,
      stage,
      payout,
      peakSales,
    });
    if (rawPrograms.length >= 16) break;
  }

  if (!rawPrograms.length) {
    return {
      rollouts: simsPerStep,
      paths: nPaths,
      commercialDcfUsd,
      cliff5ySalesUsd,
      pipelineMctsMeanUsd: 0,
      pipelineMctsSeUsd: 0,
      pipelineP10Usd: 0,
      pipelineP50Usd: 0,
      pipelineP90Usd: 0,
      pipelineRnpvPolicyMeanUsd: 0,
      pipelineStaticRnpvUsd: 0,
      cashBudgetUsd,
      cashDepletionRatePct: 0,
      mctsOptimalAction:
        products.length > 0
          ? "Harvest active commercial franchise cash flows"
          : "No active pipeline or commercial assets indexed",
      programs: [],
    };
  }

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
      q += prog.arch.stageDurationQ[k] + delayAddQ;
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

  type SimState = {
    q: number;
    cash: number;
    jobs: [number, number][]; // [stage (-1 fail, 4 approved), remainingQ]
    ruined: boolean;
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
    const fee = Math.min(s.cash, quarterlyOverhead);
    const ruined = s.cash < quarterlyOverhead;
    const jobs: [number, number][] = s.jobs.map(([k, n]) => [k, n]);
    let cost = 0;
    let income = 0;
    if (action >= 0) {
      const k = jobs[action][0];
      cost = rawPrograms[action].arch.stageCostUsd[k] * costMult;
      jobs[action] = [
        k,
        rawPrograms[action].arch.stageDurationQ[k] + delayAddQ,
      ];
    }
    for (let i = 0; i < jobs.length; i++) {
      const [k, n] = jobs[i];
      if (n === 0 || ruined) continue;
      if (n > 1) {
        jobs[i] = [k, n - 1];
        continue;
      }
      const ok = drawFn(i, k, rawPrograms[i].arch.stagePos[k]);
      jobs[i] = [ok ? k + 1 : -1, 0];
      if (ok && k === 3) income += rawPrograms[i].payout;
    }
    const nextCash = Math.max(0, s.cash - fee - cost + income);
    const reward = income * df[s.q + 1] - (fee + cost) * df[s.q];
    return [{ q: s.q + 1, cash: nextCash, jobs, ruined }, reward];
  };

  const rnpvChoice = (s: SimState): number => {
    const acts = legalActions(s);
    let bestA = -1;
    let bestV = 0;
    for (const a of acts) {
      if (a < 0) continue;
      const [v] = analyticProgram(a, s.jobs[a][0], s.q, horizon);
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

  // Run fast CRN comparison paths for MCTS (from root + greedy/rNPV follow-through vs full static rNPV)
  const mctsVals: number[] = [];
  let rnpvSum = 0;
  let mctsDepleted = 0;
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
    rnpvSum += valR;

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
  }

  const mctsMean = mctsVals.reduce((a, b) => a + b, 0) / nPaths;
  const mctsVar =
    mctsVals.reduce((s, x) => s + (x - mctsMean) ** 2, 0) /
    Math.max(1, nPaths - 1);
  const mctsSe = Math.sqrt(mctsVar / nPaths);
  const sortedM = mctsVals.slice().sort((a, b) => a - b);
  const bestAct = rootSearch.action;
  const mctsOptimalAction =
    bestAct >= 0
      ? `Advance ${rawPrograms[bestAct].label} (${STAGE_NAMES[rawPrograms[bestAct].stage]})`
      : "Preserve R&D cash (Hold / Defer start)";

  return {
    rollouts: simsPerStep,
    paths: nPaths,
    commercialDcfUsd,
    cliff5ySalesUsd,
    pipelineMctsMeanUsd: mctsMean,
    pipelineMctsSeUsd: mctsSe,
    pipelineP10Usd: sortedM[Math.floor(0.1 * (nPaths - 1))],
    pipelineP50Usd: sortedM[Math.floor(0.5 * (nPaths - 1))],
    pipelineP90Usd: sortedM[Math.floor(0.9 * (nPaths - 1))],
    pipelineRnpvPolicyMeanUsd: rnpvSum / nPaths,
    pipelineStaticRnpvUsd: staticAnalyticRnpvUsd,
    cashBudgetUsd,
    cashDepletionRatePct: (mctsDepleted / nPaths) * 100,
    mctsOptimalAction,
    programs: rawPrograms.map((p, i) => {
      const visits = rootSearch.visits[i] ?? 0;
      return {
        id: p.id,
        label: p.label,
        trialId: p.trialId,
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
