import { BoundedVersionedCache } from "./cache.ts";
import { getCombinedDatabaseSignature, getPooledResearchDatabase } from "./sqlite.ts";
import { recentPricesAndMomentum } from "./market.ts";
import { readPublicCatalog } from "./public-data.ts";
import type { Coverage, RegistryTrial } from "./coverage-types.ts";

const _coverageCache = new BoundedVersionedCache<Coverage>("full_coverage", {
  maxEntries: 2,
  ttlMs: 120_000,
});

export async function readCoverage(): Promise<Coverage> {
  const sig = getCombinedDatabaseSignature([
    "public.sqlite",
    "trials.sqlite",
    "market.sqlite",
    "evidence.sqlite",
    "prices.sqlite",
  ]);
  const hit = _coverageCache.get("coverage", sig);
  if (hit) return hit;

  const catalog = await readPublicCatalog();
  const pool = getPooledResearchDatabase("trials.sqlite");
  let trials: RegistryTrial[] = [];
  if (pool) {
    const triCols = pool.columnsOf("trials");
    const hasOwnership = triCols.has("ownership_audit_json");
    const cols = [
      "nct",
      "ticker",
      "sponsor",
      "title",
      "updated",
      "status",
      "phase",
      "conditions",
      "interventions",
      "completion",
      "certainty",
      ...(hasOwnership ? ["ownership_audit_json"] : []),
    ].join(", ");
    trials = (
      pool.db.prepare(`SELECT ${cols} FROM trials ORDER BY updated DESC, nct`).all() as Record<string, unknown>[]
    ).map(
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
  }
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
  const market = await recentPricesAndMomentum(catalog.companies.map((c) => c.ticker));
  const result: Coverage = {
    ...catalog,
    trials: trials.filter((t) => ids.has(t.ticker)),
    prices: market.prices,
    momentum: market.momentum,
    financials,
  };
  _coverageCache.set("coverage", result, sig);
  return result;
}
