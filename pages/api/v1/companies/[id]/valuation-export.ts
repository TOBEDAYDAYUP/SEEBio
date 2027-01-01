import type { NextApiRequest, NextApiResponse } from "next";
import {
  getCatalogAsOf,
  getCompanyByTicker,
  getCompanyFinancials,
  getCompanyOwnership,
} from "../../../../../lib/company-repository.ts";
import {
  computeSafeNetCash,
  computeSafeNetCashPerShare,
  resolveCashField,
  resolveDebtField,
  resolveOcfField,
  resolvePipelineValueField,
  resolveRevenueField,
  resolveSharesField,
  resolveShortTermInvestmentsField,
  type ResolvedFinancialValue,
} from "../../../../../lib/financial-status.ts";
import { loadExcelModelBuffer, loadProductionManifest } from "../../../../../lib/production-artifacts.ts";

// CRC32 table for pure-Node stored-ZIP OOXML fallback (.xlsx for non-flagship tickers)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(files: Array<{ name: string; content: string }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, "utf-8");
    const dataBuf = Buffer.from(f.content, "utf-8");
    const crc = crc32(dataBuf);
    const lh = Buffer.alloc(30 + nameBuf.length);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(dataBuf.length, 18);
    lh.writeUInt32LE(dataBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(lh, 30);
    locals.push(lh, dataBuf);

    const ch = Buffer.alloc(46 + nameBuf.length);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(dataBuf.length, 20);
    ch.writeUInt32LE(dataBuf.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    nameBuf.copy(ch, 46);
    centrals.push(ch);

    offset += lh.length + dataBuf.length;
  }
  const centralSize = centrals.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

function xmlEsc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function strCell(ref: string, text: string): string {
  return `<c r="${ref}" t="inlineStr"><is><t>${xmlEsc(text)}</t></is></c>`;
}

function numOrStatusCell(ref: string, res: ResolvedFinancialValue<number>): string {
  if (res.eligibleForValuation && res.valuationValue !== null) {
    return `<c r="${ref}"><v>${res.valuationValue}</v></c>`;
  }
  return strCell(ref, res.status);
}

/**
 * Pure dynamic OOXML snapshot builder exported for regression testing (R8-03).
 * NEVER coerces Unknown / Stale / Partial / Conflicted / Missing debt, cash, or shares to 0.
 */
export function buildSafeDynamicXlsx(params: {
  ticker: string;
  name: string;
  asOf: string;
  dataVersion: string;
  financials: Parameters<typeof resolveDebtField>[0];
  ownershipVerifiedCount?: number;
  pipelineMctsUsd?: number | null;
  pipelineStatus?: string | null;
}): Buffer {
  const { ticker, name, asOf, dataVersion, financials } = params;
  const rev = resolveRevenueField(financials);
  const cash = resolveCashField(financials, asOf);
  const sti = resolveShortTermInvestmentsField(financials, asOf);
  const debt = resolveDebtField(financials, asOf);
  const ocf = resolveOcfField(financials, asOf);
  const shares = resolveSharesField(financials);
  const pipeline = resolvePipelineValueField(params.pipelineMctsUsd ?? null, params.pipelineStatus ?? "missing");
  const netCash = computeSafeNetCash(cash, sti, debt);
  const netCashPs = computeSafeNetCashPerShare(netCash, shares);

  const shareBasisCell =
    shares.equityBridgeBasis === "ACTUAL_COMMON_OUTSTANDING"
      ? shares.actualCommon
      : shares.equityBridgeBasis === "LEGACY_SHARES"
        ? shares.legacyFallback
        : shares.equityBridgeBasis === "DILUTED_WEIGHTED_AVG"
          ? shares.dilutedWeightedAvg
          : shares.actualCommon;

  const netCashCell =
    netCash.value !== null
      ? `<c r="B6"><f>IF(AND(ISNUMBER(B3),ISNUMBER(B5)),B3+IF(ISNUMBER(B4),B4,0)-B5,"SUPPRESSED")</f><v>${netCash.value}</v></c>`
      : `<c r="B6" t="str"><f>IF(AND(ISNUMBER(B3),ISNUMBER(B5)),B3+IF(ISNUMBER(B4),B4,0)-B5,"SUPPRESSED")</f><v>SUPPRESSED</v></c>`;

  const netCashPsCell =
    netCashPs.value !== null
      ? `<c r="B9"><f>IF(AND(ISNUMBER(B6),ISNUMBER(B7),B7&gt;0),B6/B7,"SUPPRESSED")</f><v>${netCashPs.value}</v></c>`
      : `<c r="B9" t="str"><f>IF(AND(ISNUMBER(B6),ISNUMBER(B7),B7&gt;0),B6/B7,"SUPPRESSED")</f><v>SUPPRESSED</v></c>`;

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1">${strCell("A1", `${ticker} - ${name} Valuation Snapshot (${asOf})`)}${strCell("B1", "Value")}${strCell("C1", "Status")}${strCell("D1", "Provenance / Notes")}</row>
<row r="2">${strCell("A2", "Annual SEC Revenue ($)")}${numOrStatusCell("B2", rev)}${strCell("C2", rev.status)}${strCell("D2", `${rev.asOfDate ?? "N/A"} · ${rev.note}`)}</row>
<row r="3">${strCell("A3", "Available Unrestricted Cash ($)")}${numOrStatusCell("B3", cash)}${strCell("C3", cash.status)}${strCell("D3", `${cash.asOfDate ?? "N/A"} · ${cash.note}`)}</row>
<row r="4">${strCell("A4", "Short-Term Investments ($)")}${numOrStatusCell("B4", sti)}${strCell("C4", sti.status)}${strCell("D4", `${sti.asOfDate ?? "N/A"} · ${sti.note}`)}</row>
<row r="5">${strCell("A5", "Total Financial Debt ($)")}${numOrStatusCell("B5", debt)}${strCell("C5", debt.status)}${strCell("D5", `${debt.asOfDate ?? "N/A"}${debt.rawDisclosedValue !== null && !debt.eligibleForValuation ? ` (Historical ref: $${debt.rawDisclosedValue})` : ""} · ${debt.note}`)}</row>
<row r="6">${strCell("A6", "Net Cash ($)")}${netCashCell}${strCell("C6", netCash.status)}${strCell("D6", netCash.note)}</row>
<row r="7">${strCell("A7", "Actual Common Shares Outstanding")}${numOrStatusCell("B7", shareBasisCell)}${strCell("C7", shareBasisCell.status)}${strCell("D7", `Basis: ${shares.equityBridgeBasis} · ${shareBasisCell.asOfDate ?? "N/A"} · ${shareBasisCell.note}`)}</row>
<row r="8">${strCell("A8", "Diluted Weighted Avg Shares (EPS Reference)")}${numOrStatusCell("B8", shares.dilutedWeightedAvg)}${strCell("C8", shares.dilutedWeightedAvg.status)}${strCell("D8", `${shares.dilutedWeightedAvg.asOfDate ?? "N/A"} · Never substituted silently for actual common shares.`)}</row>
<row r="9">${strCell("A9", "Net Cash / Share ($)")}${netCashPsCell}${strCell("C9", netCashPs.status)}${strCell("D9", `${netCashPs.basis} · ${netCashPs.note}`)}</row>
<row r="10">${strCell("A10", "Operating Cash Flow (Q, $)")}${numOrStatusCell("B10", ocf)}${strCell("C10", ocf.status)}${strCell("D10", `${ocf.asOfDate ?? "N/A"} · ${ocf.note}`)}</row>
<row r="11">${strCell("A11", "Drug Ownership / Verified Rights Count")}${strCell("B11", String(params.ownershipVerifiedCount ?? 0))}${strCell("C11", (params.ownershipVerifiedCount ?? 0) > 0 ? "VERIFIED_POSITIVE" : "UNVERIFIED")}${strCell("D11", "Unverified economic rights are excluded (never defaulted to 100% or zero value).")}</row>
<row r="12">${strCell("A12", "Pipeline rNPV Reference ($)")}${numOrStatusCell("B12", pipeline)}${strCell("C12", pipeline.status)}${strCell("D12", pipeline.note)}</row>
<row r="13">${strCell("A13", "Data Version / As-Of")}${strCell("B13", dataVersion)}${strCell("C13", "READY")}${strCell("D13", "Dynamic baseline workbook. Full 16-tab audited DCF models are published via data/production/manifest.json for the 9 flagship issuers.")}</row>
</sheetData></worksheet>`;

  return buildStoredZip([
    {
      name: "[Content_Types].xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Summary" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    },
    { name: "xl/worksheets/sheet1.xml", content: sheetXml },
  ]);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const idRaw = typeof req.query.id === "string" ? req.query.id.trim() : "";
  if (!/^[a-z0-9.-]{1,16}$/i.test(idRaw)) {
    return res.status(400).json({ error: "Invalid company identifier." });
  }
  const key = idRaw.toUpperCase();
  const company = getCompanyByTicker(key);
  if (!company) {
    return res.status(404).json({ error: `Company '${key}' not found.` });
  }
  const tk = company.ticker.toUpperCase();
  const asOf = getCatalogAsOf();
  const manifest = loadProductionManifest();
  const prebuilt = loadExcelModelBuffer(tk);

  let buf: Buffer;
  let filename: string;
  if (prebuilt.status === "READY" && prebuilt.data) {
    buf = prebuilt.data.buffer;
    filename = prebuilt.data.filename;
  } else {
    const finBundle = getCompanyFinancials(tk);
    const own = getCompanyOwnership(tk);
    buf = buildSafeDynamicXlsx({
      ticker: tk,
      name: company.name,
      asOf,
      dataVersion: manifest.dataVersion ?? `sqlite-${asOf}`,
      financials: finBundle.financials,
      ownershipVerifiedCount: own.rightsEntries.length,
    });
    filename = `${tk}_snapshot_model.xlsx`;
  }

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");
  if (manifest.dataVersion) res.setHeader("X-Data-Version", manifest.dataVersion);
  return res.status(200).send(buf);
}
