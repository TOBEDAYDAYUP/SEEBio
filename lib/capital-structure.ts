export type DilutiveInstrument = {
  type: "stock_options" | "rsu_unvested" | "warrants" | "convertible_debt";
  units?: number | null;
  exercisePrice?: number | null;
  principalUsd?: number | null;
  conversionPrice?: number | null;
  effectiveDate?: string | null;
  accn?: string | null;
};

export type CapitalStructureInput = {
  basicSharesOutstanding: number | null;
  gaapDilutedEpsShares?: number | null;
  sharePriceUsd: number | null;
  instruments?: DilutiveInstrument[];
  // Optional new financing round
  financingAmountUsd?: number;
  offeringDiscountPct?: number;
  feePct?: number;
  warrantCoveragePct?: number;
  warrantStrikeUsd?: number | null;
  // Base EV / balance-sheet bridge inputs
  enterpriseAssetsUsd?: number | null;
  cashUsd?: number | null;
  debtUsd?: number | null;
};

export type CapitalStructureResult = {
  basicShares: number | null;
  gaapDilutedEpsShares: number | null;
  tsmIncrementalShares: number;
  tsmProceedsUsd: number;
  ifConvertedShares: number;
  ifConvertedDebtExtinguishedUsd: number;
  economicFullyDilutedShares: number | null;
  // Financing simulation outputs
  newOfferingShares: number;
  newWarrantUnits: number;
  grossProceedsUsd: number;
  netProceedsUsd: number;
  postFinancingShares: number | null;
  dilutionPct: number | null;
  postFinancingCashUsd: number | null;
  postFinancingDebtUsd: number | null;
  postFinancingEquityValueUsd: number | null;
  postFinancingPerShareUsd: number | null;
  disclosures: string[];
};

export function computeCapitalStructure(
  input: CapitalStructureInput,
): CapitalStructureResult {
  const disclosures: string[] = [];
  const basic =
    typeof input.basicSharesOutstanding === "number" &&
    Number.isFinite(input.basicSharesOutstanding) &&
    input.basicSharesOutstanding > 0
      ? input.basicSharesOutstanding
      : null;
  const gaapDil =
    typeof input.gaapDilutedEpsShares === "number" &&
    Number.isFinite(input.gaapDilutedEpsShares) &&
    input.gaapDilutedEpsShares > 0
      ? input.gaapDilutedEpsShares
      : null;
  const price =
    typeof input.sharePriceUsd === "number" &&
    Number.isFinite(input.sharePriceUsd) &&
    input.sharePriceUsd > 0
      ? input.sharePriceUsd
      : null;

  if (gaapDil !== null && basic !== null && gaapDil !== basic) {
    disclosures.push(
      "GAAP Diluted Weighted-Average Shares reflect historical period EPS rules and are NOT substituted for point-in-time Economic Fully Diluted Shares.",
    );
  }

  let tsmIncremental = 0;
  let tsmProceeds = 0;
  let ifConvShares = 0;
  let ifConvDebtExt = 0;

  for (const inst of input.instruments ?? []) {
    if (inst.type === "rsu_unvested") {
      const u = typeof inst.units === "number" && inst.units > 0 ? inst.units : 0;
      tsmIncremental += u;
    } else if (inst.type === "stock_options" || inst.type === "warrants") {
      const u = typeof inst.units === "number" && inst.units > 0 ? inst.units : 0;
      const strike =
        typeof inst.exercisePrice === "number" && inst.exercisePrice >= 0
          ? inst.exercisePrice
          : null;
      if (u > 0 && strike !== null && price !== null) {
        if (price > strike) {
          // Treasury Stock Method: net shares = units - (units * strike / price)
          const cashIn = u * strike;
          const net = u - cashIn / price;
          tsmIncremental += Math.max(0, net);
          tsmProceeds += cashIn;
        }
      } else if (u > 0) {
        disclosures.push(
          `${inst.type} (${Math.round(u).toLocaleString("en-US")} units) lacks verified strike or market price; excluded from TSM net shares.`,
        );
      }
    } else if (inst.type === "convertible_debt") {
      const prin =
        typeof inst.principalUsd === "number" && inst.principalUsd > 0
          ? inst.principalUsd
          : 0;
      const convPx =
        typeof inst.conversionPrice === "number" && inst.conversionPrice > 0
          ? inst.conversionPrice
          : null;
      if (prin > 0 && convPx !== null && price !== null && price >= convPx) {
        ifConvShares += prin / convPx;
        ifConvDebtExt += prin;
      } else if (prin > 0 && convPx === null) {
        disclosures.push(
          "Convertible debt lacks disclosed conversion price; treated as debt rather than assumed shares.",
        );
      }
    }
  }

  const econFD =
    basic !== null ? basic + tsmIncremental + ifConvShares : null;

  // Financing simulator (never ignores cash inflow or warrant proceeds!)
  const gross = Math.max(0, Number(input.financingAmountUsd ?? 0) || 0);
  const disc = Math.max(0, Math.min(80, Number(input.offeringDiscountPct ?? 0) || 0)) / 100;
  const fee = Math.max(0, Math.min(25, Number(input.feePct ?? 0) || 0)) / 100;
  const wCov = Math.max(0, Math.min(200, Number(input.warrantCoveragePct ?? 0) || 0)) / 100;
  const netProceeds = gross * (1 - fee);

  let newShares = 0;
  let newWarrants = 0;
  if (gross > 0 && price !== null) {
    const offerPrice = price * (1 - disc);
    if (offerPrice > 0) {
      newShares = gross / offerPrice;
      newWarrants = newShares * wCov;
    }
  }
  const newWarrantStrike =
    typeof input.warrantStrikeUsd === "number" && input.warrantStrikeUsd >= 0
      ? input.warrantStrikeUsd
      : price !== null
        ? price * (1 - disc) * 1.15
        : null;
  let newWarrantNet = 0;
  let newWarrantCash = 0;
  if (newWarrants > 0 && price !== null && newWarrantStrike !== null && price > newWarrantStrike) {
    newWarrantCash = newWarrants * newWarrantStrike;
    newWarrantNet = newWarrants - newWarrantCash / price;
  }

  const postShares = econFD !== null ? econFD + newShares + newWarrantNet : null;
  const dilutionPct =
    econFD !== null && econFD > 0 && postShares !== null
      ? ((postShares - econFD) / econFD) * 100
      : null;

  const baseCash =
    typeof input.cashUsd === "number" && Number.isFinite(input.cashUsd)
      ? input.cashUsd
      : null;
  const baseDebt =
    typeof input.debtUsd === "number" && Number.isFinite(input.debtUsd)
      ? input.debtUsd
      : null;
  const assets =
    typeof input.enterpriseAssetsUsd === "number" &&
    Number.isFinite(input.enterpriseAssetsUsd)
      ? input.enterpriseAssetsUsd
      : null;

  const postCash =
    baseCash !== null ? baseCash + netProceeds + tsmProceeds + newWarrantCash : null;
  const postDebt =
    baseDebt !== null ? Math.max(0, baseDebt - ifConvDebtExt) : null;
  const postEquity =
    assets !== null && postCash !== null && postDebt !== null
      ? assets + postCash - postDebt
      : null;
  const postPerShare =
    postEquity !== null && postShares !== null && postShares > 0
      ? postEquity / postShares
      : null;

  return {
    basicShares: basic,
    gaapDilutedEpsShares: gaapDil,
    tsmIncrementalShares: Math.round(tsmIncremental),
    tsmProceedsUsd: tsmProceeds,
    ifConvertedShares: Math.round(ifConvShares),
    ifConvertedDebtExtinguishedUsd: ifConvDebtExt,
    economicFullyDilutedShares: econFD !== null ? Math.round(econFD) : null,
    newOfferingShares: Math.round(newShares),
    newWarrantUnits: Math.round(newWarrants),
    grossProceedsUsd: gross,
    netProceedsUsd: netProceeds,
    postFinancingShares: postShares !== null ? Math.round(postShares) : null,
    dilutionPct: dilutionPct !== null ? Number(dilutionPct.toFixed(2)) : null,
    postFinancingCashUsd: postCash,
    postFinancingDebtUsd: postDebt,
    postFinancingEquityValueUsd: postEquity,
    postFinancingPerShareUsd: postPerShare,
    disclosures,
  };
}
