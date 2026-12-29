import type { Coverage } from "./coverage-types";

export type SearchResultGroup = "companies" | "drugs" | "trials";

export type SearchResultItem = {
  id: string;
  group: SearchResultGroup;
  title: string;
  subtitle: string;
  ticker: string;
  href: string;
  score: number;
};

export type GroupedSearchResults = {
  companies: SearchResultItem[];
  drugs: SearchResultItem[];
  trials: SearchResultItem[];
  flat: SearchResultItem[];
  totalMatches: number;
};

const COMPANY_ALIASES: Record<string, string[]> = {
  jnj: ["j&j", "j and j", "johnson and johnson", "janssen", "johnson"],
  bmy: ["bms", "bristol myers", "bristol-myers", "celgene"],
  mrk: ["msd", "merck", "merck & co", "merck sharp"],
  lly: ["lilly", "eli lilly"],
  nvo: ["novo", "novo nordisk"],
  gsk: ["glaxo", "glaxosmithkline"],
  sny: ["sanofi", "genzyme"],
  pfe: ["pfizer", "seagen"],
  abbv: ["abbvie", "allergan"],
  amgn: ["amgen", "horizon"],
  gild: ["gilead", "kite"],
  vrtx: ["vertex"],
  regn: ["regeneron"],
  azn: ["astrazeneca", "alexion"],
  nvs: ["novartis"],
  biib: ["biogen"],
  tak: ["takeda"],
  mrna: ["moderna"],
  teva: ["teva"],
  bntx: ["biontech"],
  alny: ["alnylam"],
  incy: ["incyte"],
  hcm: ["hutchmed"],
  rvmd: ["revolution medicines"],
  snv: ["synox"],
};

const EXCLUDED_INTERVENTIONS = new Set([
  "placebo",
  "saline",
  "normal saline",
  "sodium chloride",
  "standard of care",
  "soc",
  "best supportive care",
  "dexamethasone",
  "prednisone",
]);

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9&+]+/g, " ").trim();
}

function compact(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function wordBoundaryHit(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return haystack.split(/\s+/).some((w) => w.startsWith(needle));
}

export function companyResearchUrl(companyId: string, tab = "overview"): string {
  return (
    "/workspace?" +
    new URLSearchParams({ view: "companies", id: companyId, tab }).toString()
  );
}

export function drugResearchUrl(companyId: string, drugName: string): string {
  return (
    "/workspace?" +
    new URLSearchParams({
      view: "companies",
      id: companyId,
      tab: "products",
      drug: drugName,
    }).toString()
  );
}

export function searchWorkspace(
  data: Coverage | null,
  rawQuery: string,
  opts?: {
    maxCompanies?: number;
    maxDrugs?: number;
    maxTrials?: number;
    watchlistIds?: string[];
  },
): GroupedSearchResults {
  const empty: GroupedSearchResults = {
    companies: [],
    drugs: [],
    trials: [],
    flat: [],
    totalMatches: 0,
  };
  if (!data) return empty;

  const qRaw = rawQuery.trim().toLowerCase();
  const qNorm = normalize(qRaw);
  const qCompact = compact(qRaw);
  const watchSet = new Set((opts?.watchlistIds || []).map((x) => x.toLowerCase()));
  const maxCompanies = opts?.maxCompanies ?? 6;
  const maxDrugs = opts?.maxDrugs ?? 6;
  const maxTrials = opts?.maxTrials ?? 4;

  // Helpful zero-query suggestions: watchlist first, then flagship covered companies
  if (!qNorm) {
    const suggested = [...data.companies]
      .sort((a, b) => {
        const wa = watchSet.has(a.id) ? 1 : 0;
        const wb = watchSet.has(b.id) ? 1 : 0;
        if (wb !== wa) return wb - wa;
        return b.drugs.length - a.drugs.length || a.ticker.localeCompare(b.ticker);
      })
      .slice(0, maxCompanies)
      .map((c) => ({
        id: `co:${c.id}`,
        group: "companies" as const,
        title: c.name,
        subtitle: `${c.ticker} · ${c.exchange}`,
        ticker: c.ticker,
        href: companyResearchUrl(c.id, "overview"),
        score: 0,
      }));
    return {
      companies: suggested,
      drugs: [],
      trials: [],
      flat: suggested,
      totalMatches: suggested.length,
    };
  }

  const companyMatches: Array<SearchResultItem & { tie: number }> = [];
  const drugMatches: Array<SearchResultItem & { tie: number }> = [];
  const seenDrugKey = new Set<string>();
  const trialCountByTicker = new Map<string, number>();
  for (const t of data.trials) {
    trialCountByTicker.set(t.ticker, (trialCountByTicker.get(t.ticker) || 0) + 1);
  }

  for (const c of data.companies) {
    const tickerLower = c.ticker.toLowerCase();
    const idLower = c.id.toLowerCase();
    const nameNorm = normalize(c.name);
    const nameCompact = compact(c.name);
    const aliases = COMPANY_ALIASES[idLower] || [];

    let coScore = 0;
    if (tickerLower === qRaw || idLower === qRaw || tickerLower === qCompact) {
      coScore = 1000;
    } else if (tickerLower.startsWith(qCompact) && qCompact.length >= 1) {
      coScore = 820;
    } else if (
      aliases.some((a) => normalize(a) === qNorm || compact(a) === qCompact) ||
      nameNorm === qNorm
    ) {
      coScore = 780;
    } else if (
      aliases.some((a) => normalize(a).includes(qNorm) || compact(a).includes(qCompact))
    ) {
      coScore = 690;
    } else if (nameNorm.startsWith(qNorm) || wordBoundaryHit(nameNorm, qNorm)) {
      coScore = 650;
    } else if (nameNorm.includes(qNorm) || (qCompact.length >= 2 && nameCompact.includes(qCompact))) {
      coScore = 520;
    }

    const tie = c.drugs.length * 10 + (trialCountByTicker.get(c.id) || 0);
    if (coScore > 0) {
      companyMatches.push({
        id: `co:${c.id}`,
        group: "companies",
        title: c.name,
        subtitle: `${c.ticker} · ${c.exchange}`,
        ticker: c.ticker,
        href: companyResearchUrl(c.id, "overview"),
        score: coScore + (watchSet.has(c.id) ? 15 : 0),
        tie,
      });
    }

    // FDA-approved products
    for (const d of c.drugs) {
      const dName = d.name.trim();
      if (!dName) continue;
      const dNorm = normalize(dName);
      const dCompact = compact(dName);
      const ingNorm = normalize(d.ingredient || "");
      const refNorm = normalize(d.referenceProduct || "");

      let dScore = 0;
      if (dNorm === qNorm || dCompact === qCompact) {
        dScore = 950;
      } else if (dNorm.startsWith(qNorm) || (qCompact.length >= 3 && dCompact.startsWith(qCompact))) {
        dScore = 760;
      } else if (ingNorm === qNorm || refNorm === qNorm) {
        dScore = 720;
      } else if (wordBoundaryHit(dNorm, qNorm) || (ingNorm && wordBoundaryHit(ingNorm, qNorm))) {
        dScore = 640;
      } else if (
        dNorm.includes(qNorm) ||
        (ingNorm && ingNorm.includes(qNorm)) ||
        (refNorm && refNorm.includes(qNorm))
      ) {
        dScore = 510;
      }

      if (dScore > 0) {
        const key = `${c.id}|${dNorm}`;
        if (seenDrugKey.has(key)) continue;
        seenDrugKey.add(key);
        const detail = [
          c.ticker,
          d.ingredient ? d.ingredient.toLowerCase() : null,
          d.regulatoryPathway || d.applType || null,
        ]
          .filter(Boolean)
          .join(" · ");
        drugMatches.push({
          id: `drug:${c.id}:${d.application}:${dName}`,
          group: "drugs",
          title: dName,
          subtitle: detail,
          ticker: c.ticker,
          href: drugResearchUrl(c.id, dName),
          score: dScore + (d.status && d.status !== "Discontinued" ? 10 : 0),
          tie: d.approvalDate ? Number(d.approvalDate.replace(/-/g, "")) : 0,
        });
      }
    }
  }

  // Investigational pipeline assets (deduplicated against FDA products)
  const trialMatches: Array<SearchResultItem & { tie: number }> = [];
  const companyMap = new Map(data.companies.map((c) => [c.id, c]));
  const isNctQuery = /^nct\d*/i.test(qRaw);

  for (const t of data.trials) {
    const comp = companyMap.get(t.ticker);
    if (!comp) continue;

    // Investigational asset names & verified aliases
    const candidates: string[] = [];
    const sel = t.ownershipAudit?.selected;
    if (sel?.name) candidates.push(sel.name);
    if (sel?.canonicalAsset) candidates.push(sel.canonicalAsset);
    for (const o of sel?.otherNames || []) candidates.push(o);
    for (const iv of t.interventions || []) candidates.push(iv);

    for (const rawAsset of candidates) {
      const cleaned = rawAsset.trim();
      if (!cleaned || cleaned.length < 3) continue;
      const aNorm = normalize(cleaned);
      if (EXCLUDED_INTERVENTIONS.has(aNorm)) continue;
      const key = `${comp.id}|${aNorm}`;
      if (seenDrugKey.has(key)) continue;

      const aCompact = compact(cleaned);
      let aScore = 0;
      if (aNorm === qNorm || aCompact === qCompact) aScore = 900;
      else if (aNorm.startsWith(qNorm) || (qCompact.length >= 3 && aCompact.startsWith(qCompact))) aScore = 710;
      else if (wordBoundaryHit(aNorm, qNorm)) aScore = 590;
      else if (qNorm.length >= 3 && aNorm.includes(qNorm)) aScore = 470;

      if (aScore > 0) {
        seenDrugKey.add(key);
        const phaseTxt = t.phase ? t.phase.replaceAll("_", " ") : "Clinical";
        drugMatches.push({
          id: `asset:${comp.id}:${t.id}:${aNorm}`,
          group: "drugs",
          title: cleaned,
          subtitle: `${comp.ticker} · Investigational (${phaseTxt})`,
          ticker: comp.ticker,
          href: companyResearchUrl(comp.id, "pipeline"),
          score: aScore,
          tie: t.date ? Number(t.date.replace(/-/g, "")) : 0,
        });
      }
    }

    // Clinical trials matching NCT id, title, or condition
    const idLower = t.id.toLowerCase();
    const titleNorm = normalize(t.title);
    const condNorm = normalize(t.conditions.join(" "));
    let tScore = 0;
    if (idLower === qRaw) tScore = 980;
    else if (isNctQuery && idLower.startsWith(qRaw)) tScore = 820;
    else if (qNorm.length >= 3 && condNorm.includes(qNorm)) tScore = 460;
    else if (qNorm.length >= 4 && titleNorm.includes(qNorm)) tScore = 420;

    if (tScore > 0) {
      trialMatches.push({
        id: `trial:${t.id}`,
        group: "trials",
        title: t.title,
        subtitle: `${comp.ticker} · ${t.id}${t.conditions[0] ? ` · ${t.conditions[0]}` : ""}`,
        ticker: comp.ticker,
        href: companyResearchUrl(comp.id, "pipeline"),
        score: tScore,
        tie: t.completion ? Number(t.completion.replace(/-/g, "")) : 0,
      });
    }
  }

  companyMatches.sort((a, b) => b.score - a.score || b.tie - a.tie || a.title.localeCompare(b.title));
  drugMatches.sort((a, b) => b.score - a.score || b.tie - a.tie || a.title.localeCompare(b.title));
  trialMatches.sort((a, b) => b.score - a.score || b.tie - a.tie || a.id.localeCompare(b.id));

  const companies = companyMatches.slice(0, maxCompanies).map(({ tie: _t, ...item }) => item);
  const drugs = drugMatches.slice(0, maxDrugs).map(({ tie: _t, ...item }) => item);
  const trials = trialMatches.slice(0, maxTrials).map(({ tie: _t, ...item }) => item);

  // If query is an exact ticker match, companies go first; if an exact drug match, drugs lead.
  const exactDrugTop = drugs[0] && drugs[0].score >= 950 && (!companies[0] || companies[0].score < 1000);
  const flat = exactDrugTop
    ? [...drugs, ...companies, ...trials]
    : [...companies, ...drugs, ...trials];

  return {
    companies,
    drugs,
    trials,
    flat,
    totalMatches: companyMatches.length + drugMatches.length + trialMatches.length,
  };
}
