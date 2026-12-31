"use client";

import { useEffect, useState } from "react";
import {
  classifyLiveQuoteFreshness,
  formatLiveQuoteStamp,
  type LiveQuote,
} from "../lib/live-quotes";

export type LiveQuoteStatus =
  | "idle"
  | "ready"
  | "disabled"
  | "auth_error"
  | "error";

const SYMBOL_RE = /^[A-Z][A-Z0-9.-]{0,11}$/;
const MAX_BATCH = 25;
const CLIENT_QUOTE_CACHE = new Map<string, LiveQuote>();

function normalizeSymbols(tickers: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of tickers) {
    const sym = (raw || "").trim().toUpperCase();
    if (!SYMBOL_RE.test(sym) || seen.has(sym)) continue;
    seen.add(sym);
    out.push(sym);
    if (out.length >= MAX_BATCH) break;
  }
  return out;
}

function readCachedMap(symbols: string[]): Record<string, LiveQuote> {
  const out: Record<string, LiveQuote> = {};
  for (const sym of symbols) {
    const q = CLIENT_QUOTE_CACHE.get(sym);
    if (q) out[sym] = q;
  }
  return out;
}

export function useLiveQuotes(
  tickers: string[],
  enabled = true,
): { quotes: Record<string, LiveQuote>; status: LiveQuoteStatus } {
  const staticMode = process.env.NEXT_PUBLIC_STATIC_COVERAGE === "1";
  const key =
    enabled && !staticMode ? normalizeSymbols(tickers).join(",") : "";
  const [quotes, setQuotes] = useState<Record<string, LiveQuote>>({});
  const [status, setStatus] = useState<LiveQuoteStatus>(
    staticMode || !enabled ? "disabled" : "idle",
  );

  useEffect(() => {
    if (!key) {
      setStatus(staticMode || !enabled ? "disabled" : "idle");
      return;
    }
    const symbols = key.split(",");
    const initial = readCachedMap(symbols);
    if (Object.keys(initial).length > 0) {
      setQuotes(initial);
    }

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let stopped = false;

    async function refresh() {
      if (timer) clearTimeout(timer);
      if (stopped || document.hidden || busy || controller.signal.aborted) return;
      busy = true;
      let delay = 30_000;
      try {
        const res = await fetch(
          "/api/iex?symbols=" + encodeURIComponent(symbols.join(",")),
          { signal: controller.signal, cache: "no-store" },
        );
        if (res.status === 204 || res.status === 404) {
          stopped = true;
          setStatus("disabled");
          return;
        }
        if (res.status === 401 || res.status === 403) {
          stopped = true;
          setStatus("auth_error");
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as {
          quotes?: Record<string, LiveQuote>;
        };
        if (controller.signal.aborted) return;
        const incoming = body.quotes ?? {};
        let anyLive = false;
        const nowMs = Date.now();
        for (const [sym, quote] of Object.entries(incoming)) {
          if (quote && Number.isFinite(quote.price) && quote.price > 0) {
            CLIENT_QUOTE_CACHE.set(sym, quote);
            if (classifyLiveQuoteFreshness(quote.time, nowMs) === "live") {
              anyLive = true;
            }
          }
        }
        setQuotes(readCachedMap(symbols));
        setStatus("ready");
        delay = anyLive ? 5_000 : 30_000;
      } catch {
        if (controller.signal.aborted) return;
        setStatus("error");
        delay = 60_000;
      } finally {
        busy = false;
      }
      if (!stopped && !controller.signal.aborted) {
        timer = setTimeout(refresh, delay);
      }
    }

    void refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopped = true;
      controller.abort();
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [key, enabled, staticMode]);

  return { quotes, status };
}

export function useLiveQuote(
  ticker: string,
  enabled = true,
): { quote: LiveQuote | undefined; status: LiveQuoteStatus } {
  const symbol = (ticker || "").trim().toUpperCase();
  const { quotes, status } = useLiveQuotes(symbol ? [symbol] : [], enabled);
  return { quote: symbol ? quotes[symbol] : undefined, status };
}

export function IexQuote({ ticker }: { ticker: string }) {
  const symbol = ticker.toUpperCase();
  const { quote, status } = useLiveQuote(symbol);
  if (status === "disabled" || status === "idle") return null;
  if (status === "auth_error") {
    return (
      <div style={{ fontSize: 13, marginTop: 8 }}>
        <strong>Alpaca · IEX</strong> · Check Alpaca paper API keys
      </div>
    );
  }
  if (status === "error" && !quote) {
    return (
      <div style={{ fontSize: 13, marginTop: 8 }}>
        <strong>Alpaca · IEX</strong> · Quote unavailable · retrying in 1 min
      </div>
    );
  }
  if (!quote || quote.symbol !== symbol) {
    return (
      <div style={{ fontSize: 13, marginTop: 8 }}>
        <strong>Alpaca · IEX</strong> · No trade available
      </div>
    );
  }
  const stamp = formatLiveQuoteStamp(quote);
  return (
    <div style={{ fontSize: 13, marginTop: 8 }} className="ws-live-inline">
      {stamp.isLive && <span className="ws-live-dot" aria-hidden="true" />}
      <span>
        <strong>Alpaca · IEX</strong> · Last trade ${quote.price.toFixed(2)} ·{" "}
        {stamp.shortTime}
        {stamp.isLive ? "" : " · Market closed"}
      </span>
    </div>
  );
}
