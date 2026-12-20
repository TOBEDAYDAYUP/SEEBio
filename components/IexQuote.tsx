import { useEffect, useState } from "react";

const eastern = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", month: "short", day: "numeric",
  hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short",
});

export function IexQuote({ ticker }: { ticker: string }) {
  const symbol = ticker.toUpperCase();
  const [result, setResult] = useState<{ symbol: string; text: string }>();
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let busy = false;
    async function refresh() {
      clearTimeout(timer);
      if (document.hidden || busy || controller.signal.aborted) return;
      busy = true;
      let delay = 5000;
      try {
        const res = await fetch("/api/iex?symbol=" + encodeURIComponent(symbol), {
          signal: controller.signal, cache: "no-store",
        });
        if (res.status === 204 || res.status === 404) {
          setResult(undefined);
          return;
        }
        if (res.status === 401 || res.status === 403) {
          setResult({symbol, text: "Check Alpaca paper API keys"});
          return;
        }
        if (!res.ok) throw Error();
        const { quote } = await res.json();
        if (controller.signal.aborted) return;
        const fresh = quote && Date.now() - Date.parse(quote.time) < 60000;
        if (!fresh) delay = 30000;
        setResult({symbol, text: quote?.symbol === symbol
          ? "Last trade $" + quote.price.toFixed(2) + " · " + eastern.format(new Date(quote.time))
            + (fresh ? "" : " · No recent trade")
          : "No trade available"});
      } catch {
        if (controller.signal.aborted) return;
        delay = 60000;
        setResult({symbol, text: "Quote unavailable · retrying in 1 min"});
      } finally {
        busy = false;
      }
      timer = setTimeout(refresh, delay);
    }
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [symbol]);
  if (result?.symbol !== symbol) return null;
  return <div style={{fontSize: 13, marginTop: 8}}>
    <strong>Alpaca · IEX</strong> · {result.text}
  </div>;
}
