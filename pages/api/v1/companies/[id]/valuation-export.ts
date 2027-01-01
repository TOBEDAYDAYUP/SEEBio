import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { NextApiRequest, NextApiResponse } from "next";
import { readCoverage } from "../../../../../lib/coverage";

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

function buildDynamicXlsx(ticker: string, name: string, rev: number, cash: number, sti: number, debt: number, shares: number, asOf: string): Buffer {
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1"><c r="A1" t="inlineStr"><is><t>${xmlEsc(ticker)} - ${xmlEsc(name)} Valuation Snapshot (${xmlEsc(asOf)})</t></is></c></row>
<row r="2"><c r="A2" t="inlineStr"><is><t>Annual SEC Revenue ($)</t></is></c><c r="B2"><v>${rev}</v></c></row>
<row r="3"><c r="A3" t="inlineStr"><is><t>Cash &amp; Equivalents ($)</t></is></c><c r="B3"><v>${cash}</v></c></row>
<row r="4"><c r="A4" t="inlineStr"><is><t>Short-Term Investments ($)</t></is></c><c r="B4"><v>${sti}</v></c></row>
<row r="5"><c r="A5" t="inlineStr"><is><t>Total Financial Debt ($)</t></is></c><c r="B5"><v>${debt}</v></c></row>
<row r="6"><c r="A6" t="inlineStr"><is><t>Net Cash ($)</t></is></c><c r="B6"><f>B3+B4-B5</f><v>${cash + sti - debt}</v></c></row>
<row r="7"><c r="A7" t="inlineStr"><is><t>Shares Outstanding</t></is></c><c r="B7"><v>${shares}</v></c></row>
<row r="8"><c r="A8" t="inlineStr"><is><t>Net Cash / Share ($)</t></is></c><c r="B8"><f>IF(B7&gt;0,B6/B7,0)</f><v>${shares > 0 ? (cash + sti - debt) / shares : 0}</v></c></row>
<row r="9"><c r="A9" t="inlineStr"><is><t>Notice</t></is></c><c r="B9" t="inlineStr"><is><t>Dynamic baseline workbook. Full 16-tab audited DCF models are prebuilt for PFE, BMY, MRK, ABBV, GILD, VRTX, TEVA, IOVA, NBIX.</t></is></c></row>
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
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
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
  const coverage = await readCoverage();
  const company = coverage.companies.find(
    (c) => c.ticker.toUpperCase() === key || c.id.toUpperCase() === key,
  );
  if (!company) {
    return res.status(404).json({ error: `Company '${key}' not found.` });
  }
  const tk = company.ticker.toUpperCase();
  const r7Path = path.join(
    process.cwd(),
    "reports",
    "strategic-upgrade-round7",
    "COMPANY_MODELS",
    `${tk}_model.xlsx`,
  );
  const r6Path = path.join(
    process.cwd(),
    "reports",
    "strategic-upgrade-round6",
    "COMPANY_MODELS",
    `${tk}_model.xlsx`,
  );
  const prebuiltPath = existsSync(r7Path) ? r7Path : r6Path;

  let buf: Buffer;
  let filename = existsSync(r7Path) ? `${tk}_SEEBIO_R7_Model.xlsx` : `${tk}_model.xlsx`;
  if (existsSync(prebuiltPath)) {
    buf = readFileSync(prebuiltPath);
  } else {
    const fin = company.financials;
    const debt =
      fin?.debtCompleteness === "complete" && !fin?.debtIsStale && fin?.totalDebtUsd
        ? fin.totalDebtUsd
        : 0;
    buf = buildDynamicXlsx(
      tk,
      company.name,
      fin?.revenueUsd ?? 0,
      fin?.cashAvailableUsd ?? fin?.cashUsd ?? 0,
      fin?.shortTermInvUsd ?? 0,
      debt,
      fin?.dilutedWeightedShares ?? fin?.actualSharesOutstanding ?? fin?.sharesOutstanding ?? 0,
      coverage.asOf,
    );
    filename = `${tk}_snapshot_model.xlsx`;
  }

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).send(buf);
}
