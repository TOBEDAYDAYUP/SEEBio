import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildSafeDynamicXlsx } = require("../pages/api/v1/companies/[id]/valuation-export.ts");

function extractSheetXmlFromStoredZip(zip: Buffer): string {
  let off = 0;
  while (off + 30 <= zip.length && zip.readUInt32LE(off) === 0x04034b50) {
    const dataLen = zip.readUInt32LE(off + 18);
    const nameLen = zip.readUInt16LE(off + 26);
    const extraLen = zip.readUInt16LE(off + 28);
    const name = zip.subarray(off + 30, off + 30 + nameLen).toString("utf-8");
    const dataStart = off + 30 + nameLen + extraLen;
    if (name === "xl/worksheets/sheet1.xml") {
      return zip.subarray(dataStart, dataStart + dataLen).toString("utf-8");
    }
    off = dataStart + dataLen;
  }
  assert.fail("sheet1.xml local file header not found in xlsx ZIP");
}

function cellContent(xml: string, ref: string): string {
  const m = xml.match(new RegExp(`<c r="${ref}"[^>]*>(.*?)</c>`));
  return m ? m[1] : "";
}

test("R8-03: Dynamic Excel NEVER coerces Unknown / Stale / Partial / Conflicted / Missing debt or shares to 0", () => {
  const baseFin = {
    cik: 1,
    period: "2026-09-30",
    revenueUsd: 100_000_000,
    operatingIncomeUsd: null,
    netIncomeUsd: null,
    rdUsd: null,
    cashUsd: 50_000_000,
    cashDate: "2026-09-30",
    cashBasis: "unrestricted",
    cashBasisUncertain: false,
    shortTermInvUsd: 10_000_000,
    shortTermInvDate: "2026-09-30",
    actualSharesOutstanding: 10_000_000,
    dilutedWeightedShares: 12_000_000,
    source: "SEC",
  };

  // 1. Unknown debt
  const unkXml = extractSheetXmlFromStoredZip(buildSafeDynamicXlsx({
    ticker: "UNK", name: "Unknown Debt Co", asOf: "2027-01-01", dataVersion: "test",
    financials: { ...baseFin, totalDebtUsd: null, debtCompleteness: "unknown", debtIsStale: false },
  }));
  assert.match(cellContent(unkXml, "B5"), /UNKNOWN/);
  assert.doesNotMatch(cellContent(unkXml, "B5"), /<v>0<\/v>/);
  assert.match(cellContent(unkXml, "B6"), /SUPPRESSED/);
  assert.match(cellContent(unkXml, "B9"), /SUPPRESSED/);

  // 2. Stale debt (preserves historical ref in note, suppresses valuation cell!)
  const staleXml = extractSheetXmlFromStoredZip(buildSafeDynamicXlsx({
    ticker: "STL", name: "Stale Debt Co", asOf: "2027-01-01", dataVersion: "test",
    financials: { ...baseFin, totalDebtUsd: 93_160_000, debtDate: "2025-12-31", debtCompleteness: "complete", debtIsStale: true },
  }));
  assert.match(cellContent(staleXml, "B5"), /STALE/);
  assert.match(cellContent(staleXml, "D5"), /93160000/);
  assert.match(cellContent(staleXml, "B6"), /SUPPRESSED/);
  assert.match(cellContent(staleXml, "B9"), /SUPPRESSED/);

  // 3. Partial debt
  const partXml = extractSheetXmlFromStoredZip(buildSafeDynamicXlsx({
    ticker: "PRT", name: "Partial Debt Co", asOf: "2027-01-01", dataVersion: "test",
    financials: { ...baseFin, totalDebtUsd: 5_000_000, debtDate: "2026-09-30", debtCompleteness: "partial_lt", debtIsStale: false },
  }));
  assert.match(cellContent(partXml, "B5"), /PARTIAL/);
  assert.match(cellContent(partXml, "B6"), /SUPPRESSED/);

  // 4. Conflicted debt
  const confXml = extractSheetXmlFromStoredZip(buildSafeDynamicXlsx({
    ticker: "CNF", name: "Conflicted Debt Co", asOf: "2027-01-01", dataVersion: "test",
    financials: { ...baseFin, totalDebtUsd: 10_000_000, debtDate: "2026-09-30", debtCompleteness: "conflicted", debtIsStale: false },
  }));
  assert.match(cellContent(confXml, "B5"), /CONFLICTED/);
  assert.match(cellContent(confXml, "B6"), /SUPPRESSED/);

  // 5. Verified Zero debt (MUST compute Net Cash = 50 + 10 - 0 = 60M, /sh = $6.00 using Actual 10M shares, NOT Diluted 12M!)
  const zeroXml = extractSheetXmlFromStoredZip(buildSafeDynamicXlsx({
    ticker: "ZRO", name: "Zero Debt Co", asOf: "2027-01-01", dataVersion: "test",
    financials: { ...baseFin, totalDebtUsd: 0, debtDate: "2026-09-30", debtCompleteness: "complete", debtIsStale: false },
  }));
  assert.match(cellContent(zeroXml, "B5"), /<v>0<\/v>/);
  assert.match(cellContent(zeroXml, "C5"), /VERIFIED_ZERO/);
  assert.match(cellContent(zeroXml, "B6"), /<v>60000000<\/v>/);
  assert.match(cellContent(zeroXml, "B7"), /<v>10000000<\/v>/);
  assert.match(cellContent(zeroXml, "B8"), /<v>12000000<\/v>/);
  assert.match(cellContent(zeroXml, "B9"), /<v>6<\/v>/);

  // 6. Verified Positive debt + Unknown shares -> Net Cash numeric, Net Cash/sh SUPPRESSED (never $0!)
  const noShXml = extractSheetXmlFromStoredZip(buildSafeDynamicXlsx({
    ticker: "NSH", name: "No Shares Co", asOf: "2027-01-01", dataVersion: "test",
    financials: {
      ...baseFin,
      totalDebtUsd: 20_000_000, debtDate: "2026-09-30", debtCompleteness: "complete", debtIsStale: false,
      actualSharesOutstanding: null, dilutedWeightedShares: null, sharesOutstanding: null,
    },
  }));
  assert.match(cellContent(noShXml, "B6"), /<v>40000000<\/v>/);
  assert.match(cellContent(noShXml, "B7"), /MISSING/);
  assert.match(cellContent(noShXml, "B9"), /SUPPRESSED/);
  assert.doesNotMatch(cellContent(noShXml, "B9"), /<v>0<\/v>/);

  // 7. Uncertain cash basis (COCP-style) -> cash & Net Cash suppressed!
  const cocpXml = extractSheetXmlFromStoredZip(buildSafeDynamicXlsx({
    ticker: "COCP", name: "Uncertain Cash Co", asOf: "2027-01-01", dataVersion: "test",
    financials: {
      ...baseFin, cashBasisUncertain: true,
      totalDebtUsd: 0, debtDate: "2026-09-30", debtCompleteness: "complete", debtIsStale: false,
    },
  }));
  assert.match(cellContent(cocpXml, "B3"), /UNKNOWN/);
  assert.match(cellContent(cocpXml, "B6"), /SUPPRESSED/);
  assert.match(cellContent(cocpXml, "B9"), /SUPPRESSED/);
});
