export type OwnershipStructure =
  | "sole_owner"
  | "co_commercialized_profit_split"
  | "out_licensed_royalty"
  | "in_licensed_royalty";

export type WaterfallDisclosureStatus =
  | "VERIFIED"
  | "ESTIMATED_RANGE"
  | "UNKNOWN"
  | "USER_ASSUMPTION";

export type WaterfallInput = {
  globalNetSalesUsd: number;
  grossMarginPct: number;
  commercializationExpenseUsd: number;
  ownershipStructure: OwnershipStructure;
  economicShare: number | null;
  costShare: number | null;
  royaltyRateRangePct?: { low: number; high: number } | null;
  royaltyUndisclosed?: boolean;
  milestoneIncomeUsd?: number;
  milestoneExpenseUsd?: number;
  isUserAssumption?: boolean;
};

export type RangeUsd = { low: number; high: number };

export type WaterfallResult = {
  disclosureStatus: WaterfallDisclosureStatus;
  grossDrugSalesUsd: number;
  retainedRevenueUsd: number | null;
  royaltyIncomeRangeUsd: RangeUsd | null;
  royaltyExpenseRangeUsd: RangeUsd | null;
  milestoneNetUsd: number;
  netEconomicBenefitRangeUsd: RangeUsd | null;
  note: string;
};

export function simulateEconomicWaterfall(input: WaterfallInput): WaterfallResult {
  const sales = Math.max(0, Number(input.globalNetSalesUsd) || 0);
  const margin = Math.max(0, Math.min(100, Number(input.grossMarginPct) || 0)) / 100;
  const commEx = Math.max(0, Number(input.commercializationExpenseUsd) || 0);
  const mIn = Math.max(0, Number(input.milestoneIncomeUsd ?? 0) || 0);
  const mOut = Math.max(0, Number(input.milestoneExpenseUsd ?? 0) || 0);
  const mNet = mIn - mOut;

  const validShare = (s: number | null | undefined) =>
    typeof s === "number" && Number.isFinite(s) && s >= 0 && s <= 1 ? s : null;

  if (input.ownershipStructure === "sole_owner") {
    const share = validShare(input.economicShare);
    if (share === null) {
      return {
        disclosureStatus: "UNKNOWN",
        grossDrugSalesUsd: sales,
        retainedRevenueUsd: null,
        royaltyIncomeRangeUsd: null,
        royaltyExpenseRangeUsd: null,
        milestoneNetUsd: mNet,
        netEconomicBenefitRangeUsd: null,
        note: "Economic ownership share is unverified; never defaulted to 100%.",
      };
    }
    const net = (sales * margin - commEx) * share + mNet;
    return {
      disclosureStatus: input.isUserAssumption ? "USER_ASSUMPTION" : "VERIFIED",
      grossDrugSalesUsd: sales,
      retainedRevenueUsd: sales * share,
      royaltyIncomeRangeUsd: { low: 0, high: 0 },
      royaltyExpenseRangeUsd: { low: 0, high: 0 },
      milestoneNetUsd: mNet,
      netEconomicBenefitRangeUsd: { low: net, high: net },
      note: "Sole-owner economics scaled strictly by verified/assumed economic share.",
    };
  }

  if (input.ownershipStructure === "co_commercialized_profit_split") {
    const econ = validShare(input.economicShare);
    const cost = validShare(input.costShare);
    if (econ === null || cost === null) {
      return {
        disclosureStatus: "UNKNOWN",
        grossDrugSalesUsd: sales,
        retainedRevenueUsd: null,
        royaltyIncomeRangeUsd: null,
        royaltyExpenseRangeUsd: null,
        milestoneNetUsd: mNet,
        netEconomicBenefitRangeUsd: null,
        note: "Co-commercialization profit/cost split is incomplete; global sales are never attributed 100% to one partner.",
      };
    }
    const grossProfit = sales * margin;
    const net = grossProfit * econ - commEx * cost + mNet;
    return {
      disclosureStatus: input.isUserAssumption ? "USER_ASSUMPTION" : "VERIFIED",
      grossDrugSalesUsd: sales,
      retainedRevenueUsd: sales * econ,
      royaltyIncomeRangeUsd: { low: 0, high: 0 },
      royaltyExpenseRangeUsd: { low: 0, high: 0 },
      milestoneNetUsd: mNet,
      netEconomicBenefitRangeUsd: { low: net, high: net },
      note: `Co-commercialized split: ${(econ * 100).toFixed(1)}% economic share / ${(cost * 100).toFixed(1)}% cost share.`,
    };
  }

  // Royalty structures (out-licensed or in-licensed)
  if (input.royaltyUndisclosed || !input.royaltyRateRangePct) {
    return {
      disclosureStatus: "UNKNOWN",
      grossDrugSalesUsd: sales,
      retainedRevenueUsd: input.ownershipStructure === "in_licensed_royalty" ? sales : 0,
      royaltyIncomeRangeUsd: null,
      royaltyExpenseRangeUsd: null,
      milestoneNetUsd: mNet,
      netEconomicBenefitRangeUsd: null,
      note: "Royalty rate is undisclosed; preserved as UNKNOWN rather than inventing a point estimate.",
    };
  }

  const lowRate = Math.max(0, Math.min(100, input.royaltyRateRangePct.low)) / 100;
  const highRate = Math.max(lowRate, Math.min(100, input.royaltyRateRangePct.high) / 100);
  const status: WaterfallDisclosureStatus = input.isUserAssumption
    ? "USER_ASSUMPTION"
    : lowRate === highRate
      ? "VERIFIED"
      : "ESTIMATED_RANGE";

  if (input.ownershipStructure === "out_licensed_royalty") {
    const rLow = sales * lowRate;
    const rHigh = sales * highRate;
    return {
      disclosureStatus: status,
      grossDrugSalesUsd: sales,
      retainedRevenueUsd: 0,
      royaltyIncomeRangeUsd: { low: rLow, high: rHigh },
      royaltyExpenseRangeUsd: { low: 0, high: 0 },
      milestoneNetUsd: mNet,
      netEconomicBenefitRangeUsd: { low: rLow + mNet, high: rHigh + mNet },
      note: "Out-licensed drug: company retains royalty stream and net milestones, not global net sales.",
    };
  }

  // In-licensed commercializer pays royalty to licensor
  const eLow = sales * lowRate;
  const eHigh = sales * highRate;
  const baseProfit = sales * margin - commEx + mNet;
  return {
    disclosureStatus: status,
    grossDrugSalesUsd: sales,
    retainedRevenueUsd: sales,
    royaltyIncomeRangeUsd: { low: 0, high: 0 },
    royaltyExpenseRangeUsd: { low: eLow, high: eHigh },
    milestoneNetUsd: mNet,
    netEconomicBenefitRangeUsd: {
      low: baseProfit - eHigh,
      high: baseProfit - eLow,
    },
    note: "In-licensed drug: royalty expense deducted from commercial operating profit.",
  };
}

export type RightsGraphNode = {
  id: string;
  type: "drug" | "issuer" | "territory";
  label: string;
};

export type RightsGraphEdge = {
  from: string;
  to: string;
  relationship: string;
  economicShare: number | null;
  costShare: number | null;
  territory: string | null;
  sourceUrl: string | null;
  accessionNumber: string | null;
  reviewStatus: string;
};

export function buildDrugRightsGraph(
  ticker: string,
  entries: Array<{
    ticker: string;
    canonicalAsset: string;
    partner?: string | null;
    territory?: string | null;
    economicShare?: number | null;
    costShare?: number | null;
    ownershipStatus?: string | null;
    evidenceStatus?: string | null;
    sourceUrl?: string | null;
    accessionNumber?: string | null;
  }>,
): { nodes: RightsGraphNode[]; edges: RightsGraphEdge[] } {
  const clean = ticker.trim().toLowerCase();
  const nodeMap = new Map<string, RightsGraphNode>();
  const edges: RightsGraphEdge[] = [];

  for (const e of entries) {
    if (e.ticker.trim().toLowerCase() !== clean) continue;
    const drugId = `drug:${e.canonicalAsset.toLowerCase()}`;
    const issuerId = `issuer:${clean.toUpperCase()}`;
    nodeMap.set(drugId, { id: drugId, type: "drug", label: e.canonicalAsset });
    nodeMap.set(issuerId, { id: issuerId, type: "issuer", label: clean.toUpperCase() });
    edges.push({
      from: drugId,
      to: issuerId,
      relationship: e.ownershipStatus || "economic_rights",
      economicShare:
        typeof e.economicShare === "number" ? e.economicShare : null,
      costShare: typeof e.costShare === "number" ? e.costShare : null,
      territory: e.territory ?? null,
      sourceUrl: e.sourceUrl ?? null,
      accessionNumber: e.accessionNumber ?? null,
      reviewStatus: e.evidenceStatus || "unverified",
    });
    if (e.partner) {
      const partnerId = `partner:${e.partner.toLowerCase()}`;
      nodeMap.set(partnerId, { id: partnerId, type: "issuer", label: e.partner });
      edges.push({
        from: drugId,
        to: partnerId,
        relationship: "partner",
        economicShare: null,
        costShare: null,
        territory: e.territory ?? null,
        sourceUrl: e.sourceUrl ?? null,
        accessionNumber: e.accessionNumber ?? null,
        reviewStatus: e.evidenceStatus || "unverified",
      });
    }
  }
  return { nodes: [...nodeMap.values()], edges };
}
