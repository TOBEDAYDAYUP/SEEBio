import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { fetchJsonWithPolicy } = require("../lib/api-fetch.ts");
const { computeEma, computeMacd, computeRsi, computeSma, niceTicks, periodBounds } = require("../lib/chart-indicators.ts");

test("R8-08: fetchJsonWithPolicy handles HTTP 500 without retrying infinitely, and retries 503 up to maxRetries", async () => {
  const origFetch = globalThis.fetch;
  try {
    let calls500 = 0;
    globalThis.fetch = async () => {
      calls500 += 1;
      return new Response(JSON.stringify({ err: "boom" }), { status: 500 });
    };
    const r500 = await fetchJsonWithPolicy("https://mock.local/500", { maxRetries: 2, retryDelayMs: 1 });
    assert.equal(r500.status, "ERROR");
    assert.equal(calls500, 1);

    let calls503 = 0;
    globalThis.fetch = async () => {
      calls503 += 1;
      if (calls503 === 1) return new Response("temp", { status: 503 });
      return new Response(JSON.stringify({ asOf: "2027-01-01", data: [{ ok: true }] }), { status: 200 });
    };
    const r503 = await fetchJsonWithPolicy("https://mock.local/503", { maxRetries: 1, retryDelayMs: 1 });
    assert.equal(r503.status, "SUCCESS");
    assert.equal(calls503, 2);

    // Empty array yields EMPTY status
    globalThis.fetch = async () => new Response(JSON.stringify({ data: [] }), { status: 200 });
    const rEmpty = await fetchJsonWithPolicy("https://mock.local/empty", { maxRetries: 0 });
    assert.equal(rEmpty.status, "EMPTY");

    // In-flight deduplication coalesces simultaneous identical requests
    let callsDup = 0;
    globalThis.fetch = async () => {
      callsDup += 1;
      await new Promise((r) => setTimeout(r, 15));
      return new Response(JSON.stringify({ data: [1] }), { status: 200 });
    };
    const [a, b] = await Promise.all([
      fetchJsonWithPolicy("https://mock.local/dedupe", { dedupe: true }),
      fetchJsonWithPolicy("https://mock.local/dedupe", { dedupe: true }),
    ]);
    assert.equal(callsDup, 1);
    assert.equal(a.status, "SUCCESS");
    assert.equal(b.status, "SUCCESS");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("R8-07: Extracted chart indicator math computes SMA, EMA, RSI, MACD, niceTicks, and periodBounds", () => {
  const vals = Array.from({ length: 40 }, (_, i) => 100 + i * 0.5);
  const sma5 = computeSma(vals, 5);
  assert.equal(sma5[3], null);
  assert.equal(sma5[4], 101);
  const ema12 = computeEma(vals, 12);
  assert.equal(ema12[10], null);
  assert.ok(ema12[11] !== null && ema12[39]! > ema12[11]!);
  const rsi = computeRsi(vals, 14);
  assert.equal(rsi[14], 100); // monotonically increasing
  const { macd, signal, hist } = computeMacd(vals);
  assert.equal(macd.length, 40);
  assert.ok(signal[39] !== null && hist[39] !== null);
  assert.ok(niceTicks(10, 50, 5).length >= 2);
  const rows = vals.map((c, i) => ({ date: `2026-11-${String(Math.min(28, i + 1)).padStart(2, "0")}`, close: c, source: "x", currency: "USD" }));
  assert.deepEqual(periodBounds(rows, "5D"), [35, 40]);
});
