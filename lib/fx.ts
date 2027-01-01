export type FxRateRecord = {
  baseCurrency: string;
  quoteCurrency: string;
  rateDate: string;
  rateType: "period_end" | "period_avg" | "spot";
  fxRate: number;
  sourceName: string;
};

export function convertToUsd(
  amount: number | null | undefined,
  currency: string,
  rate: number | null | undefined,
): { usdEquivalent: number | null; status: "ok" | "missing_amount" | "missing_fx_rate" } {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return { usdEquivalent: null, status: "missing_amount" };
  }
  const ccy = currency.trim().toUpperCase();
  if (ccy === "USD") {
    return { usdEquivalent: amount, status: "ok" };
  }
  if (rate === null || rate === undefined || !Number.isFinite(rate) || rate <= 0) {
    return { usdEquivalent: null, status: "missing_fx_rate" };
  }
  return { usdEquivalent: amount * rate, status: "ok" };
}

/**
 * Safely compute issuer market cap when trading price is quoted in ADR/ADS units
 * while financial share counts are reported in global ordinary shares.
 * NEVER multiplies ADR price by raw global ordinary shares without `ordinaryPerAdr`.
 */
export function computeAdrSafeMarketCap(input: {
  tradingPriceUsd: number | null;
  ordinaryShares: number | null;
  depositaryShares?: number | null;
  ordinaryPerAdr?: number | null;
}): {
  marketCapUsd: number | null;
  basis: "depositary_shares" | "ordinary_converted_by_adr_ratio" | "blocked_missing_adr_ratio" | "missing_inputs";
} {
  const { tradingPriceUsd, ordinaryShares, depositaryShares, ordinaryPerAdr } = input;
  if (tradingPriceUsd === null || !Number.isFinite(tradingPriceUsd) || tradingPriceUsd <= 0) {
    return { marketCapUsd: null, basis: "missing_inputs" };
  }
  if (typeof depositaryShares === "number" && Number.isFinite(depositaryShares) && depositaryShares > 0) {
    return { marketCapUsd: tradingPriceUsd * depositaryShares, basis: "depositary_shares" };
  }
  if (ordinaryShares === null || !Number.isFinite(ordinaryShares) || ordinaryShares <= 0) {
    return { marketCapUsd: null, basis: "missing_inputs" };
  }
  if (ordinaryPerAdr === undefined || ordinaryPerAdr === null || !Number.isFinite(ordinaryPerAdr) || ordinaryPerAdr <= 0) {
    return { marketCapUsd: null, basis: "blocked_missing_adr_ratio" };
  }
  const equivAdrs = ordinaryShares / ordinaryPerAdr;
  return { marketCapUsd: tradingPriceUsd * equivAdrs, basis: "ordinary_converted_by_adr_ratio" };
}
