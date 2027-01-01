#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { DatabaseSync } from "node:sqlite";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "reports", "engineering-refactor-round8");
const TMP_BEFORE = "/tmp/r8_perf_before.json";
const PHASE = process.argv.includes("--phase")
  ? process.argv[process.argv.indexOf("--phase") + 1]
  : "before";
const BASE_URL = process.env.R8_BASE_URL || "http://127.0.0.1:3108";

function pct(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return Number(s[idx].toFixed(2));
}

function explainPlans() {
  const out = {};
  const specs = [
    ["public.sqlite", "company_by_ticker", "SELECT ticker, name FROM companies WHERE upper(ticker)=?"],
    ["public.sqlite", "products_by_ticker", "SELECT name, application FROM products WHERE ticker=? ORDER BY name"],
    ["trials.sqlite", "trials_by_ticker", "SELECT nct, status FROM trials WHERE ticker=? ORDER BY updated DESC"],
    ["trials.sqlite", "trials_full_scan", "SELECT * FROM trials ORDER BY updated DESC, nct"],
    ["market.sqlite", "daily_latest2", "SELECT date, close FROM daily WHERE ticker=? ORDER BY date DESC LIMIT 2"],
    ["market.sqlite", "filings_by_ticker", "SELECT date, title FROM filings WHERE ticker=? ORDER BY date DESC"],
    ["evidence.sqlite", "disclosures_by_ticker", "SELECT date, form FROM disclosures WHERE ticker=? ORDER BY date DESC"],
    ["pit.sqlite", "pit_effective_lookup", "SELECT field_name FROM pit_facts WHERE entity_id=? AND effective_at <= ?"],
    ["pit.sqlite", "pit_min_bounds", "SELECT min(effective_at), min(discovered_at) FROM pit_facts"],
    ["pit.sqlite", "prod_rev_by_drug", "SELECT fiscal_year, usd_equivalent FROM product_revenue_observations WHERE drug_id=?"],
  ];
  for (const [dbName, label, sql] of specs) {
    const db = new DatabaseSync(path.join(ROOT, "database", dbName), { readOnly: true });
    try {
      const args = (sql.match(/\?/g) || []).map((_, i) => (label.includes("pit_") && i === 0 ? "ent:issuer:BMY" : "BMY"));
      const rows = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args);
      out[label] = {
        db: dbName,
        sql,
        plan: rows.map((r) => String(r.detail || JSON.stringify(r))),
      };
    } finally {
      db.close();
    }
  }
  return out;
}

function dbLayerMeasure() {
  // Measure raw SQLite rows read by full readCoverage-equivalent vs targeted single-company repository pattern
  const t0 = performance.now();
  const rss0 = process.memoryUsage().rss;
  const full = { queries: 0, rowsRead: 0, bytesSerialized: 0 };
  const qCount = (dbName, sql, args = []) => {
    const db = new DatabaseSync(path.join(ROOT, "database", dbName), { readOnly: true });
    try {
      const rows = db.prepare(sql).all(...args);
      full.queries += 1;
      full.rowsRead += rows.length;
      return rows;
    } finally {
      db.close();
    }
  };
  const comps = qCount("public.sqlite", "SELECT * FROM companies ORDER BY ticker");
  const prods = qCount("public.sqlite", "SELECT * FROM products ORDER BY name, application");
  const fins = qCount("public.sqlite", "SELECT * FROM company_financials");
  const filings = qCount("market.sqlite", "SELECT * FROM filings ORDER BY date DESC");
  const profs = qCount("evidence.sqlite", "SELECT * FROM profiles");
  const disc = qCount("evidence.sqlite", "SELECT * FROM disclosures ORDER BY date DESC");
  const trials = qCount("trials.sqlite", "SELECT * FROM trials ORDER BY updated DESC, nct");
  let pxRows = 0;
  const mdb = new DatabaseSync(path.join(ROOT, "database", "market.sqlite"), { readOnly: true });
  try {
    const q1 = mdb.prepare("SELECT * FROM daily WHERE ticker=? ORDER BY date DESC LIMIT 2");
    const q2 = mdb.prepare("SELECT close FROM daily WHERE ticker=? AND date >= ? ORDER BY date ASC LIMIT 1");
    const q3 = mdb.prepare("SELECT count(*) as n FROM daily WHERE ticker=? AND date >= ?");
    for (const c of comps) {
      const sym = String(c.ticker);
      pxRows += q1.all(sym).length + q2.all(sym, "2026-11-30").length + q2.all(sym, "2026-06-30").length + q3.all(sym, "2026-06-30").length;
      full.queries += 4;
    }
  } finally {
    mdb.close();
  }
  full.rowsRead += pxRows;
  const fullMs = performance.now() - t0;
  const tSer = performance.now();
  const sampleSer = JSON.stringify({ comps: comps.length, prods: prods.length, fins: fins.length, filings: filings.length, profs: profs.length, disc: disc.length, trials: trials.length });
  const serMs = performance.now() - tSer;
  const rss1 = process.memoryUsage().rss;

  // Targeted single-company repository simulation (BMY)
  const s0 = performance.now();
  let targetedQueries = 0;
  let targetedRows = 0;
  const qt = (dbName, sql, args = []) => {
    const db = new DatabaseSync(path.join(ROOT, "database", dbName), { readOnly: true });
    try {
      const rows = db.prepare(sql).all(...args);
      targetedQueries += 1;
      targetedRows += rows.length;
      return rows;
    } finally {
      db.close();
    }
  };
  qt("public.sqlite", "SELECT ticker, name, exchange, source FROM companies WHERE ticker = ?", ["BMY"]);
  qt("public.sqlite", "SELECT * FROM company_financials WHERE ticker = ?", ["BMY"]);
  qt("public.sqlite", "SELECT count(*) AS n FROM products WHERE ticker = ?", ["BMY"]);
  qt("trials.sqlite", "SELECT count(*) AS n FROM trials WHERE ticker = ? AND upper(status) IN ('RECRUITING','ACTIVE_NOT_RECRUITING','NOT_YET_RECRUITING','ENROLLING_BY_INVITATION')", ["bmy"]);
  qt("market.sqlite", "SELECT date, close, source FROM daily WHERE ticker = ? ORDER BY date DESC LIMIT 2", ["BMY"]);
  const targetedMs = performance.now() - s0;

  return {
    fullReadCoverage: {
      queries: full.queries,
      rowsRead: full.rowsRead,
      durationMs: Number(fullMs.toFixed(2)),
      serializationSampleMs: Number(serMs.toFixed(3)),
      rssDeltaMb: Number(((rss1 - rss0) / 1048576).toFixed(2)),
      rssAfterMb: Number((rss1 / 1048576).toFixed(2)),
      metaBytes: sampleSer.length,
    },
    targetedSingleCompanyBmy: {
      queries: targetedQueries,
      rowsRead: targetedRows,
      durationMs: Number(targetedMs.toFixed(2)),
    },
    dbSizesBytes: Object.fromEntries(
      ["public.sqlite", "trials.sqlite", "market.sqlite", "evidence.sqlite", "mcts.sqlite", "pit.sqlite", "prices.sqlite"]
        .filter((f) => existsSync(path.join(ROOT, "database", f)))
        .map((f) => [f, readFileSync(path.join(ROOT, "database", f)).length]),
    ),
    explainPlans: explainPlans(),
  };
}

async function benchEndpoint(ep, warmRuns = 15, conc = 5) {
  const url = `${BASE_URL}${ep}`;
  const cpu0 = process.cpuUsage();
  const c0 = performance.now();
  const rCold = await fetch(url);
  const coldBuf = Buffer.from(await rCold.arrayBuffer());
  const coldMs = performance.now() - c0;

  const times = [];
  let bytes = coldBuf.length;
  let statuses = new Set([rCold.status]);
  for (let i = 0; i < warmRuns; i++) {
    const t0 = performance.now();
    const r = await fetch(url);
    const buf = Buffer.from(await r.arrayBuffer());
    times.push(performance.now() - t0);
    bytes = buf.length;
    statuses.add(r.status);
  }
  const cStart = performance.now();
  const concRes = await Promise.all(
    Array.from({ length: conc }, async () => {
      const t0 = performance.now();
      const r = await fetch(url);
      await r.arrayBuffer();
      return { ms: performance.now() - t0, status: r.status };
    }),
  );
  const concWallMs = performance.now() - cStart;
  const cpu = process.cpuUsage(cpu0);
  const cc = rCold.headers.get("cache-control");
  const dv = rCold.headers.get("x-data-version");
  return {
    endpoint: ep,
    statuses: [...statuses],
    cacheControl: cc,
    dataVersionHeader: dv,
    coldStartMs: Number(coldMs.toFixed(2)),
    p50Ms: pct(times, 50),
    p95Ms: pct(times, 95),
    p99Ms: pct(times, 99),
    avgMs: Number((times.reduce((a, b) => a + b, 0) / Math.max(1, times.length)).toFixed(2)),
    concurrency5WallMs: Number(concWallMs.toFixed(2)),
    concurrency5MaxMs: Number(Math.max(...concRes.map((x) => x.ms)).toFixed(2)),
    transferredBytes: bytes,
    driverCpuMs: Number(((cpu.user + cpu.system) / 1000).toFixed(2)),
  };
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const dbBench = dbLayerMeasure();
  const endpoints = [
    "/workspace",
    "/workspace?view=companies&id=bmy",
    "/api/v1/companies?limit=100",
    "/api/v1/companies?ticker=BMY",
    "/api/v1/companies/BMY/ownership",
    "/api/v1/companies/BMY/product-revenues",
    "/api/v1/companies/BMY/capital-structure",
    "/api/v1/companies/ALNY/regional-economics",
    "/api/v1/companies/BMY/valuation-model",
    "/api/v1/companies/BMY/cash-runway",
    "/api/v1/companies/BMY/valuation-export",
    "/api/v1/companies/HCM/valuation-export",
    "/api/v1/catalysts?limit=200",
    "/api/v1/catalysts?ticker=BMY&limit=50",
    "/api/v1/entitlements?tier=pro",
  ];

  const apiResults = [];
  const skipHttp = process.argv.includes("--db-only");
  if (!skipHttp) {
    for (const ep of endpoints) {
      apiResults.push(await benchEndpoint(ep, 12, 5));
    }
  }

  const snap = {
    generatedAt: new Date().toISOString(),
    phase: PHASE,
    baseUrl: BASE_URL,
    processRssMb: Number((process.memoryUsage().rss / 1048576).toFixed(2)),
    db: dbBench,
    apis: apiResults,
  };

  if (PHASE === "before") {
    writeFileSync(TMP_BEFORE, JSON.stringify(snap, null, 2) + "\n");
    writeFileSync(path.join(OUT_DIR, "DATABASE_QUERY_BENCHMARK.json"), JSON.stringify({ before: dbBench }, null, 2) + "\n");
    writeFileSync(path.join(OUT_DIR, "API_PERFORMANCE_BEFORE_AFTER.json"), JSON.stringify({ before: apiResults, processRssBeforeMb: snap.processRssMb }, null, 2) + "\n");
  } else {
    const before = existsSync(TMP_BEFORE) ? JSON.parse(readFileSync(TMP_BEFORE, "utf-8")) : null;
    const compare = before
      ? apiResults.map((a) => {
          const b = before.apis.find((x) => x.endpoint === a.endpoint);
          return {
            endpoint: a.endpoint,
            beforeP50Ms: b?.p50Ms ?? null,
            afterP50Ms: a.p50Ms,
            p50DeltaPct: b && b.p50Ms > 0 ? Number((((a.p50Ms - b.p50Ms) / b.p50Ms) * 100).toFixed(1)) : null,
            beforeP95Ms: b?.p95Ms ?? null,
            afterP95Ms: a.p95Ms,
            p95DeltaPct: b && b.p95Ms > 0 ? Number((((a.p95Ms - b.p95Ms) / b.p95Ms) * 100).toFixed(1)) : null,
            beforeColdMs: b?.coldStartMs ?? null,
            afterColdMs: a.coldStartMs,
            afterCacheControl: a.cacheControl,
            afterBytes: a.transferredBytes,
          };
        })
      : [];
    writeFileSync(
      path.join(OUT_DIR, "DATABASE_QUERY_BENCHMARK.json"),
      JSON.stringify({ before: before?.db ?? null, after: dbBench }, null, 2) + "\n",
    );
    writeFileSync(
      path.join(OUT_DIR, "API_PERFORMANCE_BEFORE_AFTER.json"),
      JSON.stringify({
        generatedAt: snap.generatedAt,
        processRssBeforeMb: before?.processRssMb ?? null,
        processRssAfterMb: snap.processRssMb,
        before: before?.apis ?? null,
        after: apiResults,
        comparison: compare,
      }, null, 2) + "\n",
    );
  }
  console.log(`[${PHASE.toUpperCase()}] fullReadCoverage: ${dbBench.fullReadCoverage.queries} queries, ${dbBench.fullReadCoverage.rowsRead} rows, ${dbBench.fullReadCoverage.durationMs}ms | targetedBMY: ${dbBench.targetedSingleCompanyBmy.queries} queries, ${dbBench.targetedSingleCompanyBmy.rowsRead} rows, ${dbBench.targetedSingleCompanyBmy.durationMs}ms`);
  for (const r of apiResults) {
    console.log(`  ${r.endpoint.padEnd(44)} status=${r.statuses.join(",")} cold=${r.coldStartMs}ms p50=${r.p50Ms}ms p95=${r.p95Ms}ms bytes=${r.transferredBytes}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
