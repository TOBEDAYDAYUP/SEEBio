import {
  demoProvider,
  validateSnapshot,
  type ResearchProvider,
  type ResearchSnapshot,
} from "./research";
// Only vetted, publishable demonstration catalogs belong in this table.
export const researchProvider: ResearchProvider = {
  async getSnapshot() {
    const catalogId = process.env.SEEBIO_CATALOG_ID;
    if (!catalogId) return demoProvider.getSnapshot();
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key)
      throw new Error("The selected catalog requires Supabase configuration.");
    const endpoint = new URL("/rest/v1/research_catalogs", url);
    endpoint.search = new URLSearchParams({
      select: "payload",
      id: "eq." + catalogId,
    }).toString();
    const response = await fetch(endpoint, {
      headers: { apikey: key },
      cache: "force-cache",
      next: { revalidate: 3600 },
    });
    if (!response.ok) throw new Error("Unable to fetch research catalog.");
    const rows = (await response.json()) as { payload: ResearchSnapshot }[];
    if (rows.length !== 1) throw new Error("Research catalog unavailable.");
    return validateSnapshot(rows[0].payload);
  },
};
