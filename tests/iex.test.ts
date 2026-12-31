import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const handler: typeof import("../pages/api/iex").default = createRequire(import.meta.url)("../pages/api/iex.ts").default;

test("IEX open access, validation, paper-key guard and deduplication", async (t) => {
  const prev = process.env;
  process.env = { ...prev, NODE_ENV: "development" };
  delete process.env.VERCEL;
  delete process.env.APCA_API_KEY_ID;
  delete process.env.APCA_API_SECRET_KEY;
  t.after(() => { process.env = prev; });

  function request(
    params: Record<string, string> = { symbol: "LLY" },
    opts: { host?: string; origin?: string; method?: string } = {},
  ) {
    let status = 0;
    let body: unknown = undefined;
    const host = opts.host ?? "localhost:3000";
    const headers: Record<string, string> = { host };
    if (opts.origin) headers.origin = opts.origin;
    return handler(
      {
        headers,
        socket: { remoteAddress: "127.0.0.1" },
        method: opts.method ?? "GET",
        query: params,
      } as never,
      {
        setHeader() {},
        status(n: number) { status = n; return this; },
        end() {},
        json(v: unknown) { body = v; },
      } as never,
    ).then(() => ({ status, body }));
  }

  const fetchMock = t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.hostname, "data.alpaca.markets");
    assert.equal(url.pathname, "/v2/stocks/snapshots");
    assert.equal(url.searchParams.get("feed"), "iex");
    const syms = (url.searchParams.get("symbols") || "").split(",");
    const payload: Record<string, unknown> = {};
    for (const sym of syms) {
      if (sym === "JNJ") {
        payload[sym] = {
          latestTrade: { p: 257.91, t: "2026-12-30T20:59:59.583Z" },
          dailyBar: { t: "2026-12-30T05:00:00Z", o: 259.0, h: 260.1, l: 257.1, c: 257.91, v: 512345 },
          prevDailyBar: { t: "2026-12-29T05:00:00Z", c: 259.82 },
        };
      } else if (sym === "NOPREV") {
        payload[sym] = {
          latestTrade: { p: 12.5, t: "2026-12-30T20:55:00.000Z" },
        };
      } else if (sym === "BARONLY") {
        payload[sym] = {
          dailyBar: { t: "2026-12-30T05:00:00Z", o: 40, h: 42, l: 39, c: 41.25, v: 1000 },
          prevDailyBar: { t: "2026-12-29T05:00:00Z", c: 40.0 },
        };
      } else if (sym === "EMPTY") {
        payload[sym] = {};
      } else {
        payload[sym] = { trades: {} };
      }
    }
    return Response.json(payload);
  });

  assert.equal((await request()).status, 204);
  assert.equal((await request({ symbol: "LLY" }, { method: "POST" })).status, 405);
  assert.equal((await request({ symbol: "bad?" })).status, 400);
  assert.equal((await request({})).status, 400);
  assert.equal((await request({ symbol: "LLY" }, { host: "seebio.vercel.app", origin: "https://evil.example" })).status, 403);

  process.env.APCA_API_KEY_ID = "AK-test";
  process.env.APCA_API_SECRET_KEY = "test";
  assert.equal((await request()).status, 403);

  // Batch validation
  process.env.APCA_API_KEY_ID = "PK-test";
  assert.equal((await request({ symbols: "" })).status, 400);
  assert.equal((await request({ symbols: "JNJ,bad?" })).status, 400);
  const tooMany = Array.from({ length: 26 }, (_, i) => `T${i}`).join(",");
  assert.equal((await request({ symbols: tooMany })).status, 400);

  // Deduplication on single symbol
  const [r1, r2] = await Promise.all([request({ symbol: "LLY" }), request({ symbol: "LLY" })]);
  assert.deepEqual([r1.status, r2.status], [200, 200]);
  assert.equal(fetchMock.mock.callCount(), 1);

  Object.assign(process.env, { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production" });
  const prodSingle = await request({ symbol: "LLY" }, { host: "seebio.vercel.app", origin: "https://seebio.vercel.app" });
  assert.equal(prodSingle.status, 200);
  assert.equal(fetchMock.mock.callCount(), 1);

  // Batch snapshot parsing, prevClose math, fallbacks, and cross-mode coalescing
  const batchRes = await request({ symbols: "JNJ,NOPREV,BARONLY,EMPTY,JNJ" });
  assert.equal(batchRes.status, 200);
  assert.equal(fetchMock.mock.callCount(), 2);
  const quotes = (batchRes.body as { quotes: Record<string, Record<string, unknown>> }).quotes;
  assert.equal(quotes.JNJ.price, 257.91);
  assert.equal(quotes.JNJ.prevClose, 259.82);
  assert.equal(quotes.JNJ.sessionDate, "2026-12-30");
  assert.ok(Math.abs(Number(quotes.JNJ.changeUsd) - (257.91 - 259.82)) < 1e-6);
  assert.ok(Math.abs(Number(quotes.JNJ.changePct) - ((257.91 / 259.82 - 1) * 100)) < 1e-6);
  // Missing prevDailyBar must return null (never 0)
  assert.equal(quotes.NOPREV.prevClose, null);
  assert.equal(quotes.NOPREV.changePct, null);
  assert.equal(quotes.NOPREV.changeUsd, null);
  // Missing latestTrade falls back to dailyBar close
  assert.equal(quotes.BARONLY.price, 41.25);
  assert.equal(quotes.BARONLY.prevClose, 40);
  // Missing both latestTrade and dailyBar omitted
  assert.equal("EMPTY" in quotes, false);

  // Single request for cached JNJ reuses batch cache (no extra fetch)
  const singleJnj = await request({ symbol: "JNJ" });
  assert.equal(singleJnj.status, 200);
  assert.equal(fetchMock.mock.callCount(), 2);
  assert.equal((singleJnj.body as { quote: { price: number } }).quote.price, 257.91);
});
