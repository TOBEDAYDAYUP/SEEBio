import type { PublicCatalog } from "./public-types";
export type ClosePoint = {
  date: string;
  close: number;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  volume?: number | null;
  currency: string;
  source: string;
};
export type MomentumStat = {
  return1m: number | null;
  return6m: number | null;
  bars6m: number;
};
export type RegistryTrial = {
  id: string;
  ticker: string;
  sponsor: string;
  title: string;
  date: string;
  status: string;
  phase: string;
  source: string;
  conditions: string[];
  interventions: string[];
  completion: string | null;
  certainty: string | null;
};
export type FinancialObservation = {
  value: number;
  unit: string;
  date: string;
  source: string;
};
export type Coverage = PublicCatalog & {
  trials: RegistryTrial[];
  prices: Record<string, ClosePoint[]>;
  momentum?: Record<string, MomentumStat>;
  financials?: Record<
    string,
    Partial<
      Record<
        "revenue" | "operatingIncome" | "netIncome" | "rd" | "cash",
        FinancialObservation | null
      >
    >
  >;
};
export type Update = {
  date: string;
  title: string;
  source: string;
  kind: string;
  ticker: string;
};
