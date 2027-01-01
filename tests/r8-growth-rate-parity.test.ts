import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  createInitialGrowthState,
  deriveScenarioGrowthRates,
  resetGrowthState,
  resolveEffectiveGrowthRates,
} = require("../lib/workbench-growth.ts");
const { runCorporateDcf } = require("../lib/institutional-valuation.ts");

test("R8-02: Default growth mode preserves exact per-year arrays without averaging", () => {
  const nonUniform = [-0.0289, -0.0257, -0.094, -0.0598, -0.0421];
  const st = createInitialGrowthState(nonUniform);
  assert.equal(st.mode, "ORIGINAL_FORECAST");
  assert.deepEqual(resolveEffectiveGrowthRates(st), nonUniform);

  // Parallel shift adjusts every year independently
  const par = { ...st, mode: "PARALLEL_ADJUSTMENT", parallelDeltaPp: 2.0 };
  const parOut = resolveEffectiveGrowthRates(par);
  for (let i = 0; i < nonUniform.length; i++) {
    assert.ok(Math.abs(parOut[i] - (nonUniform[i] + 0.02)) < 1e-12);
  }

  // Individual year edit preserves untouched years
  const indRates = st.individualRatesPct.slice();
  indRates[2] = -15.0;
  const indOut = resolveEffectiveGrowthRates({ ...st, mode: "INDIVIDUAL_YEAR", individualRatesPct: indRates });
  assert.ok(Math.abs(indOut[2] - -0.15) < 1e-12);
  assert.ok(Math.abs(indOut[0] - nonUniform[0]) < 1e-6);

  // Uniform override flattens ONLY when explicitly selected
  const uniOut = resolveEffectiveGrowthRates({ ...st, mode: "UNIFORM_OVERRIDE", uniformRatePct: 3.5 });
  assert.deepEqual(uniOut, [0.035, 0.035, 0.035, 0.035, 0.035]);

  // Reset restores exact original per-year array
  const reset = resetGrowthState(nonUniform);
  assert.equal(reset.mode, "ORIGINAL_FORECAST");
  assert.deepEqual(resolveEffectiveGrowthRates(reset), nonUniform);

  // Variable forecast horizons, zero growth, negative shock, and scenario derivation
  const shock = [0.25, 0.0, -0.4, 0.05, 0.02, 0.01, -0.02];
  const shockSt = createInitialGrowthState(shock);
  assert.equal(resolveEffectiveGrowthRates(shockSt).length, 7);
  assert.deepEqual(resolveEffectiveGrowthRates(shockSt), shock);
  assert.equal(deriveScenarioGrowthRates(shock, -0.025)[1], -0.025);
});

test("R8-02: All 9 Round 7 flagship companies achieve exact parity (Workbench == Python/R7 Model)", () => {
  const prodModelsPath = path.join(process.cwd(), "data", "production", "snapshots", "flagship_models.json");
  const r7CmpPath = path.join(process.cwd(), "reports", "strategic-upgrade-round7", "VALUATION_COMPARISON_R5_R6_R7.json");
  assert.ok(existsSync(prodModelsPath), "production flagship_models.json must exist");
  assert.ok(existsSync(r7CmpPath), "R7 comparison JSON must exist");

  const models = JSON.parse(readFileSync(prodModelsPath, "utf-8")).models;
  const r7Cases = JSON.parse(readFileSync(r7CmpPath, "utf-8")).cases;

  for (const row of r7Cases) {
    const tk = row.ticker;
    const m = models[tk];
    assert.ok(m, `Missing model for ${tk}`);
    const d = m.defaults;
    const growthState = createInitialGrowthState(d.revenueGrowthRates);
    const rates = resolveEffectiveGrowthRates(growthState);
    assert.deepEqual(rates, d.revenueGrowthRates, `${tk}: growth array must NOT be flattened!`);

    const out = runCorporateDcf({
      ticker: tk,
      cashFlowMode: "FCFF",
      discountRateBasis: "WACC",
      discountRate: d.wacc,
      baseRevenueUsd: d.baseRevenueUsd,
      revenueGrowthRates: rates,
      cogsPctOfRev: d.cogsPctOfRev,
      rdPctOfRev: d.rdPctOfRev,
      sgaPctOfRev: d.sgaPctOfRev,
      otherOpExPctOfRev: d.otherOpExPctOfRev ?? 0,
      daPctOfRev: d.daPctOfRev,
      capexPctOfRev: d.capexPctOfRev,
      nwcPctOfDeltaRev: d.nwcPctOfDeltaRev,
      taxRate: d.taxRate,
      initialNolCarryforwardUsd: d.initialNolCarryforwardUsd,
      terminalMode: "GORDON_GROWTH",
      longTermGrowthRate: d.terminalGrowthRate,
      terminalRoic: d.terminalRoic,
      reinvestmentMode: d.reinvestmentMode ?? "ROIC_VALUE_DRIVER",
      exitMultiple: d.exitMultiple,
      eligibleCashUsd: d.eligibleCashUsd,
      nonOperatingInvestmentsUsd: d.nonOperatingInvestmentsUsd,
      financialDebtUsd: d.financialDebtUsd,
      debtStatus: d.debtStatus,
      basicShares: d.basicShares,
      dilutedShares: d.dilutedShares,
      valuationPath: m.valuationPath,
    });

    if (row.r7BasePerShare === null) {
      assert.equal(out.dilutedPerShareRawUsd, null, `${tk}: suppressed model must stay null`);
    } else {
      assert.ok(out.dilutedPerShareRawUsd !== null, `${tk}: expected numeric per-share`);
      const diff = Math.abs(out.dilutedPerShareRawUsd - row.r7BasePerShare);
      assert.ok(diff <= 0.015, `${tk}: parity diff $${diff.toFixed(4)} (${out.dilutedPerShareRawUsd} vs ${row.r7BasePerShare})`);
    }
    // Sensitivity center cell must equal main diluted per-share
    assert.equal(out.sensitivityMatrix[2][2].perShareUsd, out.dilutedPerShareRawUsd, `${tk}: center sensitivity mismatch`);
  }
});
