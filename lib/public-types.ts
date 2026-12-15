export type PublicCompany = {
  id: string;
  ticker: string;
  name: string;
  exchange: string;
  source: string;
  profile?: { description: string; industry: string; region: string; source: string };
  drugs: { name: string; source: string; applicant: string }[];
  filings: { date: string; title: string; source: string }[];
};
export type PublicCatalog = { asOf: string; companies: PublicCompany[] };
