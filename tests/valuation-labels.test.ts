import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);
const {
  formatCashBasisLabel,
  formatCatalystKind,
  formatDebtCompleteness,
  formatInstrumentLabel,
  formatModelStatusExplanation,
  formatModelStatusLabel,
  formatOcfMethod,
  formatSharesKind,
  humanizeSuppressionReason,
} = req("../lib/valuation-labels.ts") as typeof import("../lib/valuation-labels");

function assertNoSnakeCase(label: string) {
  assert.doesNotMatch(
    label,
    /[a-z0-9]+_[a-z0-9]+/i,
    `Expected plain-language text without raw snake_case token, got: "${label}"`,
  );
}

test("formatOcfMethod translates SEC derivation methods cleanly", () => {
  assert.equal(formatOcfMethod("ytd_diff_9m_6m"), "Derived from Q3 − Q2 SEC 10-Q");
  assert.equal(formatOcfMethod("ytd_diff_6m_3m"), "Derived from Q2 − Q1 SEC 10-Q");
  assert.equal(formatOcfMethod("ytd_diff_12m_9m"), "Derived from FY − 9M SEC filings");
  assert.equal(formatOcfMethod("direct_q"), "Reported quarterly SEC 10-Q");
  assert.equal(formatOcfMethod("standalone_q"), "Reported quarterly SEC 10-Q");
  assert.equal(
    formatOcfMethod("annual_div4_proxy"),
    "Annual OCF ÷ 4 proxy (unverified quarterly)",
  );
  assert.equal(
    formatOcfMethod("stale_standalone_ocf"),
    "Excluded — latest SEC quarter older than 180 days",
  );
  for (const code of [
    "ytd_diff_9m_6m",
    "ytd_diff_6m_3m",
    "ytd_diff_12m_9m",
    "annual_div4_proxy",
    "stale_standalone_ocf",
    "custom_other_method",
  ]) {
    assertNoSnakeCase(formatOcfMethod(code));
  }
});

test("formatModelStatusLabel and explanation avoid raw enum codes", () => {
  assert.equal(
    formatModelStatusLabel("unverified_pipeline_rights"),
    "Unverified pipeline rights",
  );
  assert.equal(
    formatModelStatusExplanation("unverified_pipeline_rights"),
    "Pipeline excluded from default valuation — economic ownership splits are not verified in SEC filings.",
  );
  for (const status of [
    "completed",
    "unverified_pipeline_rights",
    "no_active_programs",
    "stale_cash",
    "unavailable_cash",
    "uncertain_cash_basis",
    "data_anomaly",
    "not_covered",
    "unknown_future_status",
  ]) {
    assertNoSnakeCase(formatModelStatusLabel(status));
    assertNoSnakeCase(formatModelStatusExplanation(status));
  }
  assertNoSnakeCase(
    formatModelStatusExplanation(
      "other_status",
      "Paused because unverified_pipeline_rights and partial_component_only",
    ),
  );
});

test("formatSharesKind, debt completeness, catalyst kind, instrument, and cash basis", () => {
  assert.equal(formatSharesKind("CommonOutstanding"), "Basic shares");
  assert.equal(formatSharesKind("WeightedAverageDiluted"), "Diluted shares");
  assert.equal(formatSharesKind(null), "Shares");

  for (const kind of [
    "complete",
    "verified_zero",
    "partial_component_only",
    "partial_lt_only",
    "partial_st_only",
    "unavailable",
    "unknown",
  ]) {
    assertNoSnakeCase(formatDebtCompleteness(kind));
  }

  for (const ck of [
    "primary_completion",
    "expected_readout",
    "company_guided",
    "regulatory_decision",
    "fda_approval",
    "actual_completed",
  ]) {
    assertNoSnakeCase(formatCatalystKind(ck));
  }

  assert.equal(formatInstrumentLabel("equity_follow_on"), "Equity Follow-On");
  assert.equal(formatInstrumentLabel("atm"), "ATM Facility");
  assert.equal(formatInstrumentLabel("convertible"), "Convertible Note");
  assert.equal(formatCashBasisLabel("unrestricted_reported"), "unrestricted");
  assert.equal(formatCashBasisLabel("includes_restricted"), "incl. restricted");
  assertNoSnakeCase(formatCashBasisLabel("unrestricted_reported"));
  assertNoSnakeCase(
    humanizeSuppressionReason(
      "SEC debt is incomplete (partial_st_only, 2026-09-30) and unverified_pipeline_rights",
    ),
  );
  assert.equal(
    humanizeSuppressionReason("SEC debt is incomplete (partial_st_only, 2026-09-30)"),
    "SEC debt is incomplete (short-term debt only, 2026-09-30)",
  );
});
