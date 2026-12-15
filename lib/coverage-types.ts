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
export type Coverage = PublicCatalog & {
  trials: RegistryTrial[];
  prices: Record<string, ClosePoint[]>;
};
export type Update = {
  date: string;
  title: string;
  source: string;
  kind: string;
  ticker: string;
};
