import { openResearchDatabase } from "./sqlite";
import { recentPricesAndMomentum } from "./market";
import { readPublicCatalog } from "./public-data";
import type { Coverage, RegistryTrial } from "./coverage-types";
export async function readCoverage(): Promise<Coverage> {
  const catalog = await readPublicCatalog();
  const db = openResearchDatabase("trials.sqlite");
  try {
    const triCols = new Set(
      db
        .prepare("PRAGMA table_info(trials)")
        .all()
        .map((c) => String(c.name)),
    );
    const hasOwnership = triCols.has("ownership_audit_json");
    const trials = db
      .prepare("SELECT * FROM trials ORDER BY updated DESC,nct")
      .all()
      .map(
        (r) =>
          ({
            id: String(r.nct),
            ticker: String(r.ticker),
            sponsor: String(r.sponsor),
            title: String(r.title),
            date: String(r.updated),
            status: String(r.status),
            phase: String(r.phase),
            source: "https://clinicaltrials.gov/study/" + r.nct,
            conditions: JSON.parse(String(r.conditions)),
            interventions: JSON.parse(String(r.interventions)),
            completion: r.completion as string | null,
            certainty: r.certainty as string | null,
            ...(hasOwnership && r.ownership_audit_json
              ? { ownershipAudit: JSON.parse(String(r.ownership_audit_json)) }
              : {}),
          }) satisfies RegistryTrial,
      );
    const ids = new Set(catalog.companies.map((c) => c.id));
    const financials: NonNullable<Coverage["financials"]> = {};
    for (const c of catalog.companies) {
      if (!c.financials) continue;
      const f = c.financials;
      const obs = (v: number | null, dt = f.period) =>
        v === null ? null : { value: v, unit: "USD", date: dt, source: f.source };
      financials[c.id] = {
        revenue: obs(f.revenueUsd),
        operatingIncome: obs(f.operatingIncomeUsd),
        netIncome: obs(f.netIncomeUsd),
        rd: obs(f.rdUsd),
        cash: obs(f.cashUsd, f.cashDate || f.period),
      };
    }
    const market = await recentPricesAndMomentum(
      catalog.companies.map((c) => c.ticker),
    );
    return {
      ...catalog,
      trials: trials.filter((t) => ids.has(t.ticker)),
      prices: market.prices,
      momentum: market.momentum,
      financials,
    };
  } finally {
    db.close();
  }
}
