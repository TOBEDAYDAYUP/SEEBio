import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  PLAN_ENTITLEMENTS,
  checkApiRateLimit,
  checkCommercialSourceEligibility,
  checkEntitlement,
  checkExportQuota,
  loadAlphaConfig,
} = require("../lib/entitlements.ts");
const { buildYear1WaterfallSteps } = require("../lib/revenue-forecast.ts");

test("R7-12: Alpha pricing tiers, billing disabled, and commercial licensing gates", () => {
  const cfg = loadAlphaConfig();
  assert.equal(cfg.billingEnabled, false);
  assert.equal(cfg.realCheckoutAllowed, false);
  assert.equal(cfg.internalAlphaMode, true);
  assert.equal(cfg.allowNonCommercialQuotesDuringTesting, true);

  assert.equal(PLAN_ENTITLEMENTS.free.monthlyPriceUsd, 0);
  assert.equal(PLAN_ENTITLEMENTS.plus.monthlyPriceUsd, 9.9);
  assert.equal(PLAN_ENTITLEMENTS.plus.annualPriceUsd, 99);
  assert.equal(PLAN_ENTITLEMENTS.pro.monthlyPriceUsd, 19.9);
  assert.equal(PLAN_ENTITLEMENTS.pro.annualPriceUsd, 199);
  assert.equal(PLAN_ENTITLEMENTS.max.monthlyPriceUsd, 69.9);
  assert.equal(PLAN_ENTITLEMENTS.max.annualPriceUsd, 699);

  // When billing disabled, features open for internal Alpha
  assert.equal(checkEntitlement("free", "corporate_dcf", false).allowed, true);
  // When billing enabled, tiers enforced strictly
  assert.equal(checkEntitlement("free", "catalyst_calendar", true).allowed, false);
  assert.equal(checkEntitlement("plus", "cash_runway_budget", true).allowed, true);
  assert.equal(checkEntitlement("plus", "corporate_dcf", true).allowed, false);
  assert.equal(checkEntitlement("pro", "corporate_dcf", true).allowed, true);
  assert.equal(checkEntitlement("pro", "api_v1_access", true).allowed, false);
  assert.equal(checkEntitlement("max", "mcp_access", true).allowed, true);

  // Open for testing while billingEnabled=false
  const yahooTesting = checkCommercialSourceEligibility("yahoo_finance", true);
  assert.equal(yahooTesting.allowed, true);
  assert.equal(yahooTesting.testingOverride, true);
  const alpacaTesting = checkCommercialSourceEligibility("alpaca_iex_free", true);
  assert.equal(alpacaTesting.allowed, true);
  assert.equal(alpacaTesting.testingOverride, true);
  const yahooNonPaid = checkCommercialSourceEligibility("yahoo_finance", false);
  assert.equal(yahooNonPaid.allowed, true);
  assert.equal(yahooNonPaid.testingOverride, false);

  // Automatically blocked once billingEnabled=true (paid subscriptions)
  assert.equal(checkCommercialSourceEligibility("sec_edgar", true, true).allowed, true);
  assert.equal(checkCommercialSourceEligibility("yahoo_finance", true, true).allowed, false);
  assert.equal(checkCommercialSourceEligibility("alpaca_iex_free", true, true).allowed, false);
});

test("R7-12: Export quota and API sliding-window rate limiter enforce plan caps", () => {
  const u = `r7-quota-${Date.now()}`;
  assert.equal(checkExportQuota(u, "free", "excel", true, true).allowed, false);
  assert.equal(checkExportQuota(u, "pro", "excel", true, true).remaining, 24);
  const k = `r7-rl-${Date.now()}`;
  let lastAllowed = true;
  for (let i = 0; i < 11; i++) lastAllowed = checkApiRateLimit(k, "free", 1_000_000 + i).allowed;
  assert.equal(lastAllowed, false);
});

test("R7-06: Year-1 revenue waterfall helper preserves additive signs", () => {
  const steps = buildYear1WaterfallSteps({
    priorYearRevenueUsd: 100,
    existingProductGrowthUsd: 12,
    expectedCommercialErosionUsd: -8,
    confirmedLaunchContributionsUsd: 5,
    licensingAndAllianceChangeUsd: 1,
    otherUnallocatedChangeUsd: 0,
    forecastYear1RevenueUsd: 110,
  });
  assert.equal(steps.length, 7);
  assert.equal(steps[0].amountUsd + steps[1].amountUsd + steps[2].amountUsd + steps[3].amountUsd + steps[4].amountUsd + steps[5].amountUsd, 110);
});
