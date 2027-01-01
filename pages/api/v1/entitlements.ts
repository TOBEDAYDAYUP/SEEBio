import type { NextApiRequest, NextApiResponse } from "next";
import {
  PLAN_ENTITLEMENTS,
  checkCommercialSourceEligibility,
  checkEntitlement,
  loadAlphaConfig,
  normalizePlanTier,
} from "../../../lib/entitlements.ts";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const cfg = loadAlphaConfig();
  const tier = normalizePlanTier(req.query.tier ?? "free");
  const plan = PLAN_ENTITLEMENTS[tier];
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).json({
    billingEnabled: cfg.billingEnabled,
    internalAlphaMode: cfg.internalAlphaMode,
    realCheckoutAllowed: cfg.realCheckoutAllowed,
    allowNonCommercialQuotesDuringTesting: cfg.allowNonCommercialQuotesDuringTesting,
    activeTier: tier,
    activePlan: plan,
    proposedAlphaPlans: {
      free: PLAN_ENTITLEMENTS.free,
      plus: PLAN_ENTITLEMENTS.plus,
      pro: PLAN_ENTITLEMENTS.pro,
      max: PLAN_ENTITLEMENTS.max,
    },
    sampleChecks: {
      productRevenue: checkEntitlement(tier, "product_revenue_intelligence", cfg.billingEnabled),
      corporateDcf: checkEntitlement(tier, "corporate_dcf", cfg.billingEnabled),
      excelExport: checkEntitlement(tier, "xlsx_export", cfg.billingEnabled),
      apiV1: checkEntitlement(tier, "api_v1_access", cfg.billingEnabled),
    },
    marketQuoteAccess: {
      yahooFinance: checkCommercialSourceEligibility("yahoo_finance", tier !== "free", cfg.billingEnabled),
      alpacaIexFree: checkCommercialSourceEligibility("alpaca_iex_free", tier !== "free", cfg.billingEnabled),
    },
    commercialDataLicensingFlags: cfg.commercialDataLicensingFlags,
    alphaModuleReadiness: cfg.alphaModuleReadiness,
  });
}
