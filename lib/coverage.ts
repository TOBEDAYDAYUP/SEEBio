import { openResearchDatabase } from "./sqlite";
import { recentPrices } from "./market";
import { readPublicCatalog } from "./public-data";
import type { Coverage, RegistryTrial } from "./coverage-types";
export async function readCoverage(): Promise<Coverage> {
  const catalog = await readPublicCatalog();
  const db = openResearchDatabase("trials.sqlite");
  try {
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
          }) satisfies RegistryTrial,
      );
    const ids = new Set(catalog.companies.map((c) => c.id));
    return {
      ...catalog,
      trials: trials.filter((t) => ids.has(t.ticker)),
      prices: await recentPrices(catalog.companies.map((c) => c.ticker)),
    };
  } finally {
    db.close();
  }
}
