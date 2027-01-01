/**
 * Round 7 Product-Level Revenue Intelligence & Forecast Types (`R7-03`..`R7-06`, `R7-11`).
 */

export type ForecastModeKey =
  | "PRODUCT_LEVEL_SCENARIO"
  | "HISTORICAL_TREND_SCENARIO"
  | "MANAGEMENT_GUIDANCE_SCENARIO";

export type ProductRevenueObservation = {
  observationId: string;
  productId: string;
  drugId: string | null;
  brandName: string;
  activeIngredient: string | null;
  reportingPeriod: string;
  fiscalYear: number;
  fiscalQuarter: string | null;
  periodType: string;
  revenueType: string;
  geographicRegion: string;
  originalCurrency: string;
  originalUnit: string;
  reportedValue: number | null;
  usdEquivalent: number | null;
  filingForm: string | null;
  filingDate: string | null;
  accessionNumber: string | null;
  sourceUrl: string | null;
  tableName: string | null;
  verificationStatus: string;
};

export type RevenueReconciliationRow = {
  reportingPeriod: string;
  fiscalYear: number;
  totalReportedRevenueUsd: number | null;
  recognizedProductRevenueUsd: number;
  allianceRevenueUsd: number;
  royaltyRevenueUsd: number;
  collaborationRevenueUsd: number;
  otherOperatingRevenueUsd: number;
  unallocatedRevenueUsd: number;
  globalPartnerSalesMemoUsd: number;
  reconciliationDiffUsd: number;
  productRevenueCoveragePct: number | null;
  classifiedRevenueCoveragePct: number | null;
  productCount: number;
  reconciliationStatus: string;
  exceptionNotes: string | null;
};

export type ProductLifecycleRecord = {
  lifecycleId: string;
  productId: string | null;
  brandName: string;
  activeIngredient: string | null;
  applicationNumber: string | null;
  applType: string | null;
  regulatoryPathway: string | null;
  isBiologic: number | null;
  initialApprovalDate: string | null;
  latestAnnualSalesUsd: number | null;
  latestSalesYear: number | null;
  historicalYoyGrowthPct: number | null;
  revenueSharePct: number | null;
  patentExpiry: string | null;
  regulatoryExclusivityExpiry: string | null;
  orphanExclusivityExpiry: string | null;
  legalSettlementDate: string | null;
  expectedCompetitiveEntry: string | null;
  actualCompetitiveEntry: string | null;
  commercialErosionStatus: string;
  knownCompetition: string | null;
  commercialPartnership: string | null;
  geographicRightsSummary: string | null;
  evidenceSourcesJson: string | null;
  evidenceConfidence: string;
};

export type RegulatoryEntityMapping = {
  mappingId: string;
  applicationNumber: string;
  applType: string | null;
  regulatoryPathway: string | null;
  productName: string;
  activeIngredient: string | null;
  sourceCatalog: string;
  fdaApplicant: string | null;
  marketingAuthorizationHolder: string | null;
  drugDeveloper: string | null;
  commercialPartner: string | null;
  economicBeneficiary: string | null;
  parentCompany: string | null;
  subsidiaryRelationship: string | null;
  mappingStatus: string;
  economicRightsStatus: string;
  sourceUrl: string | null;
};

export type RevenueWaterfallStep = {
  label: string;
  amountUsd: number;
  kind: "start" | "add" | "sub" | "total";
};

export function buildYear1WaterfallSteps(wf: {
  priorYearRevenueUsd: number;
  existingProductGrowthUsd: number;
  expectedCommercialErosionUsd: number;
  confirmedLaunchContributionsUsd: number;
  licensingAndAllianceChangeUsd: number;
  otherUnallocatedChangeUsd: number;
  forecastYear1RevenueUsd: number;
}): RevenueWaterfallStep[] {
  return [
    { label: "Prior Year Rev", amountUsd: wf.priorYearRevenueUsd, kind: "start" },
    { label: "Existing Growth", amountUsd: wf.existingProductGrowthUsd, kind: "add" },
    { label: "LOE / Erosion", amountUsd: wf.expectedCommercialErosionUsd, kind: "sub" },
    { label: "New Launches", amountUsd: wf.confirmedLaunchContributionsUsd, kind: "add" },
    { label: "Alliance / Other", amountUsd: wf.licensingAndAllianceChangeUsd, kind: "add" },
    { label: "Unallocated Δ", amountUsd: wf.otherUnallocatedChangeUsd, kind: "add" },
    { label: "Year 1 Forecast", amountUsd: wf.forecastYear1RevenueUsd, kind: "total" },
  ];
}
