import type { PublicCompany } from "./public-types";
import type { ClosePoint, MomentumStat } from "./coverage-types";

export type OverviewFeaturedMode = "auto" | "custom";

export type OverviewFeaturedConfig = {
  mode: OverviewFeaturedMode;
  customTicker: string;
};

export type OverviewRecommendation = {
  id: string;
  ticker: string;
  name: string;
  return1m: number | null;
  return6m: number | null;
  isFallback: boolean;
};

export type ResolvedOverviewFeatured = {
  activeId: string;
  activeMode: OverviewFeaturedMode;
  company: PublicCompany | undefined;
  autoPick: OverviewRecommendation;
};

/**
 * Pick the featured Overview stock under SEEBIO's default momentum rule:
 * fastest 1-month percentage gainer (return1m > 0) that is also in a
 * confirmed 6-month upward trend (return6m > 0 with >= 60 bars).
 */
export function pickAutoFeaturedStock(
  companies: readonly PublicCompany[],
  prices: Record<string, ClosePoint[]>,
  momentum?: Record<string, MomentumStat>,
): OverviewRecommendation {
  const candidates: {
    company: PublicCompany;
    return1m: number;
    return6m: number;
  }[] = [];

  const session = companies.reduce((last, c) => {
    const date = prices[c.id]?.at(-1)?.date;
    return date && date > last ? date : last;
  }, "");
  for (const company of companies) {
    const latest = prices[company.id]?.at(-1);
    if (!latest || latest.date !== session || !Number.isFinite(latest.close) || latest.close <= 0) {
      continue;
    }
    const stat = momentum?.[company.id];
    if (!stat) continue;
    if (
      stat.return1m !== null &&
      Number.isFinite(stat.return1m) &&
      stat.return1m > 0 &&
      stat.return6m !== null &&
      Number.isFinite(stat.return6m) &&
      stat.return6m > 0 &&
      stat.bars6m >= 60
    ) {
      candidates.push({
        company,
        return1m: stat.return1m,
        return6m: stat.return6m,
      });
    }
  }

  if (candidates.length > 0) {
    candidates.sort(
      (a, b) =>
        b.return1m - a.return1m ||
        b.return6m - a.return6m ||
        b.company.drugs.length - a.company.drugs.length ||
        a.company.ticker.localeCompare(b.company.ticker),
    );
    const best = candidates[0];
    return {
      id: best.company.id,
      ticker: best.company.ticker,
      name: best.company.name,
      return1m: best.return1m,
      return6m: best.return6m,
      isFallback: false,
    };
  }

  // Graceful fallback when no stock meets both 1M > 0 and 6M > 0
  const priced = companies
    .filter((c) => prices[c.id]?.at(-1)?.date === session)
    .sort((a, b) => b.drugs.length - a.drugs.length || a.ticker.localeCompare(b.ticker));
  const fallback =
    priced.find((c) => c.id === "lly") || priced[0] || companies[0];
  const stat = fallback ? momentum?.[fallback.id] : undefined;
  return {
    id: fallback?.id ?? "",
    ticker: fallback?.ticker ?? "",
    name: fallback?.name ?? "",
    return1m: stat?.return1m ?? null,
    return6m: stat?.return6m ?? null,
    isFallback: true,
  };
}

export function resolveOverviewFeaturedStock(
  config: OverviewFeaturedConfig,
  companies: readonly PublicCompany[],
  prices: Record<string, ClosePoint[]>,
  momentum?: Record<string, MomentumStat>,
): ResolvedOverviewFeatured {
  const autoPick = pickAutoFeaturedStock(companies, prices, momentum);
  const autoCompany = companies.find((c) => c.id === autoPick.id) || companies[0];

  if (config.mode === "custom") {
    const needle = config.customTicker.trim().toLowerCase();
    if (needle) {
      const custom =
        companies.find(
          (c) =>
            (c.id === needle || c.ticker.toLowerCase() === needle) &&
            (prices[c.id]?.length ?? 0) > 0,
        ) ||
        companies.find(
          (c) => c.id === needle || c.ticker.toLowerCase() === needle,
        );
      if (custom) {
        return {
          activeId: custom.id,
          activeMode: "custom",
          company: custom,
          autoPick,
        };
      }
    }
  }

  return {
    activeId: autoCompany?.id ?? autoPick.id,
    activeMode: "auto",
    company: autoCompany,
    autoPick,
  };
}
