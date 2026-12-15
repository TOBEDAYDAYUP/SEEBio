import { openResearchDatabase } from "./sqlite";
import type { PublicCatalog, PublicCompany } from "./public-types";
export async function readPublicCatalog(): Promise<PublicCatalog> {
  const db = openResearchDatabase("public.sqlite");
  try {
    const byId = new Map<string, PublicCompany>();
    for (const row of db
      .prepare("SELECT * FROM companies ORDER BY ticker")
      .all()) {
      const ticker = String(row.ticker);
      byId.set(ticker, {
        id: ticker.toLowerCase(),
        ticker,
        name: String(row.name),
        exchange: String(row.exchange),
        source: String(row.source),
        drugs: [],
        filings: [],
      });
    }
    for (const p of db
      .prepare("SELECT * FROM products ORDER BY name,application")
      .all()) {
      byId
        .get(String(p.ticker))
        ?.drugs.push({
          name: String(p.name),
          applicant: String(p.applicant),
          source:
            "https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=" +
            p.application,
        });
    }
    const market = openResearchDatabase("market.sqlite");
    try {
      for (const f of market
        .prepare("select * from filings order by date desc")
        .all())
        byId
          .get(String(f.ticker))
          ?.filings.push({
            date: String(f.date),
            title: String(f.title),
            source: String(f.source),
          });
    } finally {
      market.close();
    }
    const evidence = openResearchDatabase("evidence.sqlite");
    try {
      for (const row of evidence.prepare("select * from profiles").all()) {
        const company = byId.get(String(row.ticker));
        if (company) company.profile = {
          description: String(row.description), industry: String(row.industry), region: String(row.region),
          source: "https://www.nasdaq.com/market-activity/stocks/" + company.id + "/company-profile",
        };
      }
      for (const row of evidence.prepare("select * from disclosures order by date desc").all()) {
        const company = byId.get(String(row.ticker));
        if (company && !company.filings.some(f => f.source === row.source))
          company.filings.push({date: String(row.date), title: "Form " + row.form, source: String(row.source)});
      }
      for (const company of byId.values()) company.filings.sort((a,b) => b.date.localeCompare(a.date));
    } finally { evidence.close(); }
    return {
      asOf: String(db.prepare("SELECT as_of FROM metadata").get()?.as_of),
      companies: [...byId.values()],
    };
  } finally {
    db.close();
  }
}
