import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);
const { diffTrialSnapshots } = req("../lib/trial-diff.ts") as typeof import("../lib/trial-diff");
const { checkEntitlement, PLAN_ENTITLEMENTS } = req("../lib/entitlements.ts") as typeof import("../lib/entitlements");

test("diffTrialSnapshots classifies critical/material/moderate shifts with non-causal notice", () => {
  const diffs = diffTrialSnapshots(
    {
      nctId: "NCT99999999",
      ticker: "BMY",
      versionHash: "h1",
      status: "RECRUITING",
      enrollment: 200,
      primaryCompletionDate: "2027-01-15",
    },
    {
      nctId: "NCT99999999",
      ticker: "BMY",
      versionHash: "h2",
      status: "TERMINATED",
      enrollment: 120,
      primaryCompletionDate: "2027-08-15",
    },
    "2026-12-31T00:00:00Z",
  );
  const byField = Object.fromEntries(diffs.map((d) => [d.fieldName, d]));
  assert.equal(byField.status.severity, "Critical");
  assert.equal(byField.primaryCompletionDate.severity, "Material");
  assert.equal(byField.primaryCompletionDate.dateShiftDays, 212);
  assert.equal(byField.enrollment.severity, "Moderate");
  assert.match(byField.status.uncertaintyNote, /do not by themselves establish efficacy failure/i);
});

test("server-side entitlement matrix enforces Alpha tiers and legacy aliases when billing is enabled", () => {
  // 4 canonical Round 7 Alpha tiers (free/plus/pro/max) + 4 legacy aliases
  assert.equal(Object.keys(PLAN_ENTITLEMENTS).length, 8);
  // Open in dev/evaluation mode
  assert.equal(checkEntitlement("free", "api_v1_access", false).allowed, true);
  // Enforced when billing is on
  assert.equal(checkEntitlement("free", "cash_runway_budget", true).allowed, false);
  assert.equal(checkEntitlement("plus", "cash_runway_budget", true).allowed, true);
  assert.equal(checkEntitlement("plus", "corporate_dcf", true).allowed, false);
  assert.equal(checkEntitlement("individual", "cash_runway_budget", true).allowed, true);
  assert.equal(checkEntitlement("individual", "implied_probability", true).allowed, false);
  assert.equal(checkEntitlement("pro", "implied_probability", true).allowed, true);
  assert.equal(checkEntitlement("pro", "pit_history", true).allowed, true);
  assert.equal(checkEntitlement("pro", "api_v1_access", true).allowed, false);
  assert.equal(checkEntitlement("analyst", "pit_history", true).allowed, true);
  assert.equal(checkEntitlement("analyst", "api_v1_access", true).allowed, false);
  assert.equal(checkEntitlement("max", "api_v1_access", true).allowed, true);
  assert.equal(checkEntitlement("professional_api", "api_v1_access", true).allowed, true);
  assert.equal(checkEntitlement("professional_api", "sso_team_audit", true).allowed, false);
  assert.equal(checkEntitlement("enterprise", "sso_team_audit", true).allowed, true);
});
