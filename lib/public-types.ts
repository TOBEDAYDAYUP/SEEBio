export type PublicDrug = {
  name: string;
  source: string;
  applicant: string;
  application: string;
  applType?: string | null;
  ingredient?: string | null;
  form?: string | null;
  status?: string | null;
  approvalDate?: string | null;
  patentExpiry?: string | null;
  exclusivityExpiry?: string | null;
  protectionExpiry?: string | null;
  protectionKind?: string | null;
  patentCount?: number;
  regulatoryPathway?: string | null;
  orphanExclusivityExpiry?: string | null;
  referenceProduct?: string | null;
};

export type CompanyFinancials = {
  cik: number;
  period: string;
  revenueUsd: number | null;
  operatingIncomeUsd: number | null;
  netIncomeUsd: number | null;
  rdUsd: number | null;
  cashUsd: number | null;
  cashDate: string | null;
  cashPeriod?: string | null;
  cashFiledDate?: string | null;
  currency?: string | null;
  fetchedAt?: string | null;
  shortTermInvUsd?: number | null;
  shortTermInvDate?: string | null;
  restrictedCashUsd?: number | null;
  totalDebtUsd?: number | null;
  ocfQUsd?: number | null;
  ocfQPeriod?: string | null;
  ocf4qAvgUsd?: number | null;
  ocf4qCount?: number | null;
  ocfAvailAvgUsd?: number | null;
  ocfAvailQCount?: number | null;
  ocfAnnualProxyUsd?: number | null;
  ocfAnnualProxyPeriod?: string | null;
  ocfMethod?: string | null;
  ocfFetchStatus?: string | null;
  sharesOutstanding?: number | null;
  sharesDate?: string | null;
  sharesKind?: string | null;
  source: string;
};

export type PublicCompany = {
  id: string;
  ticker: string;
  name: string;
  exchange: string;
  source: string;
  profile?: {
    description: string;
    industry: string;
    region: string;
    source: string;
  };
  drugs: PublicDrug[];
  filings: { date: string; title: string; source: string }[];
  financials?: CompanyFinancials;
};

export type PublicCatalog = { asOf: string; companies: PublicCompany[] };
