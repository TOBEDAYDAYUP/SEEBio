import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { convertToUsd, computeAdrSafeMarketCap } = require("../lib/fx.ts");

test("convertToUsd never coerces missing FX rate to 1.0", () => {
  assert.deepEqual(convertToUsd(100, "USD", null), { usdEquivalent: 100, status: "ok" });
  assert.deepEqual(convertToUsd(100, "EUR", null), { usdEquivalent: null, status: "missing_fx_rate" });
  const eurRes = convertToUsd(100, "EUR", 1.15);
  assert.equal(eurRes.status, "ok");
  assert.ok(Math.abs((eurRes.usdEquivalent ?? 0) - 115) < 1e-9);
  assert.deepEqual(convertToUsd(null, "EUR", 1.15), { usdEquivalent: null, status: "missing_amount" });
});

test("computeAdrSafeMarketCap blocks multiplying ADR price by raw global ordinary shares", () => {
  // Missing ordinaryPerAdr -> MUST block instead of producing 2x wrong market cap!
  const blocked = computeAdrSafeMarketCap({ tradingPriceUsd: 50, ordinaryShares: 1_200_000_000 });
  assert.equal(blocked.marketCapUsd, null);
  assert.equal(blocked.basis, "blocked_missing_adr_ratio");

  // SNY pattern: 1 ADS = 0.5 ordinary share => 1.2B ordinary = 2.4B ADS
  const sny = computeAdrSafeMarketCap({ tradingPriceUsd: 50, ordinaryShares: 1_200_000_000, ordinaryPerAdr: 0.5 });
  assert.equal(sny.marketCapUsd, 120_000_000_000);
  assert.equal(sny.basis, "ordinary_converted_by_adr_ratio");

  // Direct depositary share count wins cleanly
  const direct = computeAdrSafeMarketCap({ tradingPriceUsd: 50, ordinaryShares: 1_200_000_000, depositaryShares: 2_400_000_000, ordinaryPerAdr: 0.5 });
  assert.equal(direct.marketCapUsd, 120_000_000_000);
  assert.equal(direct.basis, "depositary_shares");
});
