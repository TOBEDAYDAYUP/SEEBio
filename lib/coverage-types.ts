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
export type RightsEvidenceTier =
  | "verified_economic_rights"
  | "verified_asset_association"
  | "inferred_sponsor_association"
  | "unknown_economic_rights"
  | "user_assumption"
  | "excluded_non_sponsor";

export type TrialOwnershipSelection = {
  name: string;
  otherNames?: string[];
  armRole: string;
  armLabels?: string[];
  canonicalAsset: string;
  ownershipStatus: string;
  rightsEvidenceTier?: RightsEvidenceTier;
  evidenceStatus?: string;
  economicShare: number | null;
  costShare: number | null;
  territory?: string | null;
  eligibleForValuation: boolean;
  basis: string;
  partner?: string | null;
  sourceUrl?: string | null;
  accessionNumber?: string | null;
  disclosureDate?: string | null;
  relevantSection?: string | null;
};

export type TrialOwnershipAudit = {
  eligibleForValuation: boolean;
  selected: TrialOwnershipSelection | null;
  trialRightsTier?: RightsEvidenceTier;
  exclusionReason: string | null;
  exclusionNote?: string | null;
  externalCollaborators?: string[];
  interventions: TrialOwnershipSelection[];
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
  ownershipAudit?: TrialOwnershipAudit | null;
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
