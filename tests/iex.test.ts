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
    symbol = "LLY",
    opts: { host?: string; origin?: string; method?: string } = {},
  ) {
    let status = 0;
    const host = opts.host ?? "localhost:3000";
    const headers: Record<string, string> = { host };
    if (opts.origin) headers.origin = opts.origin;
    return handler(
      {
        headers,
        socket: { remoteAddress: "127.0.0.1" },
        method: opts.method ?? "GET",
        query: { symbol },
      } as never,
      {
        setHeader() {},
        status(n: number) { status = n; return this; },
        end() {},
        json() {},
      } as never,
    ).then(() => status);
  }

  const fetchMock = t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.hostname, "data.alpaca.markets");
    assert.equal(url.searchParams.get("feed"), "iex");
    return Response.json({ trades: {} });
  });

  assert.equal(await request(), 204);
  assert.equal(await request("LLY", { method: "POST" }), 405);
  assert.equal(await request("bad?"), 400);
  assert.equal(await request("LLY", { host: "seebio.vercel.app", origin: "https://evil.example" }), 403);

  process.env.APCA_API_KEY_ID = "AK-test";
  process.env.APCA_API_SECRET_KEY = "test";
  assert.equal(await request(), 403);

  process.env.APCA_API_KEY_ID = "PK-test";
  assert.deepEqual(await Promise.all([request(), request()]), [200, 200]);
  assert.equal(fetchMock.mock.callCount(), 1);

  Object.assign(process.env, { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production" });
  assert.equal(await request("LLY", { host: "seebio.vercel.app", origin: "https://seebio.vercel.app" }), 200);
  assert.equal(fetchMock.mock.callCount(), 1);
});
