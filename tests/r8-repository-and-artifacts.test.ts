import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  getCompanyByTicker,
  getCompanyFinancials,
  getCompanyLatestPrice,
  getCompanyTrials,
  listCompaniesWithFinancials,
} = require("../lib/company-repository.ts");
const {
  clearProductionArtifactCaches,
  loadExcelModelBuffer,
  loadJsonArtifact,
  loadProductionManifest,
} = require("../lib/production-artifacts.ts");
const { readCoverage } = require("../lib/coverage.ts");

test("R8-05: Lightweight company repository matches full readCoverage for BMY", async () => {
  const full = await readCoverage();
  const fullBmy = full.companies.find((c: { ticker: string }) => c.ticker === "BMY");
  assert.ok(fullBmy);

  const repoBmy = getCompanyByTicker("BMY", { includeProducts: true, includeFilings: true, includeFinancials: true, includeProfile: true });
  assert.ok(repoBmy);
  assert.equal(repoBmy.ticker, fullBmy.ticker);
  assert.equal(repoBmy.name, fullBmy.name);
  assert.equal(repoBmy.drugs.length, fullBmy.drugs.length);
  assert.equal(repoBmy.financials?.revenueUsd, fullBmy.financials?.revenueUsd);

  const repoTrials = getCompanyTrials("BMY");
  const fullTrials = full.trials.filter((t: { ticker: string }) => t.ticker === "bmy");
  assert.equal(repoTrials.length, fullTrials.length);

  const repoPx = getCompanyLatestPrice("BMY");
  const fullPx = full.prices["bmy"]?.at(-1);
  assert.equal(repoPx?.date, fullPx?.date);
  assert.equal(repoPx?.close, fullPx?.close);

  const listed = listCompaniesWithFinancials({ ticker: "BMY", limit: 10 });
  assert.equal(listed.rows.length, 1);
  assert.equal(listed.rows[0].drugCount, fullBmy.drugs.length);
  assert.ok(getCompanyFinancials("BMY").financials);
});

test("R8-06: Production artifacts verify SHA-256 and never silently succeed when missing/corrupt", () => {
  const m = loadProductionManifest();
  assert.equal(m.status, "READY");
  assert.ok(m.data?.modelVersion);
  assert.ok(m.data?.dataVersion);
  assert.equal(m.data?.validationStatus, "VERIFIED");

  const fm = loadJsonArtifact("flagshipModels");
  assert.equal(fm.status, "READY");
  assert.ok(Object.keys((fm.data as { models: Record<string, unknown> }).models).length === 9);

  const xl = loadExcelModelBuffer("BMY");
  assert.equal(xl.status, "READY");
  assert.ok((xl.data?.buffer.length ?? 0) > 15_000);

  // Missing directory -> UNAVAILABLE (never silent empty object)
  const tmp = mkdtempSync(path.join(os.tmpdir(), "r8-art-"));
  try {
    const miss = loadProductionManifest(tmp);
    assert.equal(miss.status, "UNAVAILABLE");
    assert.equal(miss.data, null);
    assert.ok(miss.error);

    // Tampered SHA-256 -> CORRUPT
    mkdirSync(path.join(tmp, "snapshots"));
    writeFileSync(path.join(tmp, "snapshots", "a.json"), JSON.stringify({ hello: "tampered" }));
    writeFileSync(
      path.join(tmp, "manifest.json"),
      JSON.stringify({
        modelVersion: "t",
        dataVersion: "d",
        schemaVersion: "1",
        generatedAt: "2027-01-01T00:00:00Z",
        sourceTimestamp: "2027-01-01T00:00:00Z",
        validationStatus: "VERIFIED",
        artifacts: { a: { path: "snapshots/a.json", sha256: "0".repeat(64), bytes: 10 } },
      }),
    );
    clearProductionArtifactCaches();
    const corrupt = loadJsonArtifact("a", tmp);
    assert.equal(corrupt.status, "CORRUPT");
    assert.equal(corrupt.data, null);
    assert.match(corrupt.error ?? "", /SHA-256/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    clearProductionArtifactCaches();
  }
});

test("R8-06: Zero runtime references to reports/ directories across production TS/TSX", () => {
  const dirs = ["lib", "pages", "app", "components"];
  const offenders: string[] = [];
  const walk = (d: string) => {
    if (!existsSync(d)) return;
    for (const ent of require("node:fs").readdirSync(d, { withFileTypes: true })) {
      const fp = path.join(d, ent.name);
      if (ent.isDirectory()) walk(fp);
      else if (/\.(ts|tsx|js|mjs)$/.test(ent.name)) {
        const txt = readFileSync(fp, "utf-8");
        if (txt.includes("strategic-upgrade-round") || /"reports"/.test(txt) || /reports\//.test(txt)) {
          offenders.push(fp);
        }
      }
    }
  };
  for (const d of dirs) walk(path.join(process.cwd(), d));
  assert.deepEqual(offenders, [], `Found runtime reports/ refs: ${offenders.join(", ")}`);
});
