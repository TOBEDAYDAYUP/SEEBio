import type { PublicCompany } from "./public-types";

/**
 * Shared route helper extracted from StockDesk.tsx to break the
 * StockDesk <-> PublicRecords circular dependency (R8-01 / R8-07).
 */
export function stockLink(company: PublicCompany, tab = "overview"): string {
  const params = new URLSearchParams({
    view: "companies",
    id: company.id,
    tab,
  });
  return `/workspace?${params}`;
}
