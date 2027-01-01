import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { BoundedVersionedCache } = require("../lib/cache.ts");
const entitlementsHandler = require("../pages/api/v1/entitlements.ts").default;

test("R8-09: BoundedVersionedCache enforces LRU eviction, TTL, version invalidation, and stats", () => {
  const c = new BoundedVersionedCache("test_lru", { maxEntries: 2, ttlMs: 1000 });
  c.set("k1", "v1", "v1", 100);
  c.set("k2", "v2", "v1", 100);
  assert.equal(c.get("k1", "v1", 200), "v1"); // hits=1, k2 becomes oldest
  c.set("k3", "v3", "v1", 200); // evicts k2
  assert.equal(c.get("k2", "v1", 250), undefined); // miss (evicted)
  assert.equal(c.get("k1", "v2", 250), undefined); // version invalidation
  assert.equal(c.get("k3", "v1", 2000), undefined); // TTL expired

  const st = c.stats();
  assert.equal(st.hits, 1);
  assert.equal(st.evictions, 1);
  assert.equal(st.versionInvalidations, 1);
  assert.equal(st.expiredEvictions, 1);
  assert.equal(st.misses, 3);
});

test("R8-09: Entitlements endpoint emits private, no-store Cache-Control", () => {
  const headers: Record<string, string> = {};
  let statusCode = 0;
  let body: unknown = null;
  const req = { method: "GET", query: { tier: "pro" } };
  const res = {
    setHeader: (k: string, v: string) => { headers[k.toLowerCase()] = v; },
    status: (code: number) => {
      statusCode = code;
      return { json: (data: unknown) => { body = data; return res; } };
    },
  };
  entitlementsHandler(req, res);
  assert.equal(statusCode, 200);
  assert.equal(headers["cache-control"], "private, no-store");
  assert.equal((body as { allowNonCommercialQuotesDuringTesting: boolean }).allowNonCommercialQuotesDuringTesting, true);
});
