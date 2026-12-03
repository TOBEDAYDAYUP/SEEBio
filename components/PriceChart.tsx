"use client";
import { useState, useEffect } from "react";
import type { ClosePoint } from "../lib/coverage-types";
export function price(value: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    value,
  );
}
export function move(points: ClosePoint[]) {
  const a = points.at(-2),
    b = points.at(-1);
  return a && b && a.close > 0 ? (b.close / a.close - 1) * 100 : null;
}
export function percent(value: number | null) {
  return value === null ? "—" : (value > 0 ? "+" : "") + value.toFixed(2) + "%";
}
export function PriceChart({
  points: initial,
  ticker,
}: {
  points: ClosePoint[];
  ticker: string;
}) {
  const [full, setFull] = useState<ClosePoint[]>([]),
    [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    setFull([]);
    setUnavailable(false);
    if (initial.length > 2 || !initial.length) return;
    const controller = new AbortController();
    const key = encodeURIComponent(ticker.toLowerCase());
    const url =
      process.env.NEXT_PUBLIC_STATIC_COVERAGE === "1"
        ? "/history/" + key + ".json"
        : "/api/history/" + key;
    fetch(url, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((x: { source: string; closes: [string, number][] }) =>
        setFull(
          x.closes.map(([date, close]) => ({
            date,
            close,
            currency: "USD",
            source: x.source,
          })),
        ),
      )
      .catch(() => {
        if (!controller.signal.aborted) setUnavailable(true);
      });
    return () => controller.abort();
  }, [ticker, initial.length]);
  const points = full.length ? full : initial;
  const [period, setPeriod] = useState(90),
    [selected, setSelected] = useState<number | null>(null);
  const last = points.at(-1);
  if (!last)
    return (
      <div className="panel">
        <h3>{ticker} price history</h3>
        <p className="muted">
          No historical closes are available for this listing.
        </p>
      </div>
    );
  const since = new Date(Date.parse(last.date) - period * 86400000)
    .toISOString()
    .slice(0, 10);
  const series = points.filter((p) => p.date >= since),
    lo = Math.min(...series.map((p) => p.close)),
    hi = Math.max(...series.map((p) => p.close)),
    spread = hi - lo || Math.max(1, hi * 0.01);
  const x = (i: number) => 54 + (i / Math.max(1, series.length - 1)) * 610,
    y = (n: number) => 24 + ((hi - n) / spread) * 133;
  const path = series
    .map(
      (p, i) => (i ? "L" : "M") + x(i).toFixed(2) + " " + y(p.close).toFixed(2),
    )
    .join(" ");
  const i =
      selected === null
        ? series.length - 1
        : Math.min(selected, series.length - 1),
    p = series[i];
  return (
    <section className="panel prices">
      <div className="section-title">
        <div>
          <span className="eyebrow">
            {ticker} · {last.currency} close
          </span>
          <h2>{price(p.close, p.currency)}</h2>
          <small>{p.date}</small>
        </div>
        <div className="periods">
          {[
            [30, "1M"],
            [90, "3M"],
            [365, "1Y"],
          ].map(([n, label]) => (
            <button
              key={n}
              aria-pressed={period === n}
              onClick={() => {
                setPeriod(Number(n));
                setSelected(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <svg
        viewBox="0 0 685 183"
        role="img"
        aria-label={
          ticker +
          " historical closing prices, " +
          series[0].date +
          " to " +
          last.date
        }
        onMouseLeave={() => setSelected(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setSelected(
            Math.max(
              0,
              Math.min(
                series.length - 1,
                Math.round(
                  ((((e.clientX - rect.left) / rect.width) * 685 - 54) / 610) *
                    (series.length - 1),
                ),
              ),
            ),
          );
        }}
      >
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line
              x1={54}
              x2={664}
              y1={24 + 133 * f}
              y2={24 + 133 * f}
              stroke="var(--line)"
              strokeDasharray="4 4"
            />
            <text
              x={45}
              y={28 + 133 * f}
              fill="var(--muted)"
              fontSize="11"
              textAnchor="end"
            >
              {(hi - spread * f).toFixed(1)}
            </text>
          </g>
        ))}
        <path d={path} stroke="var(--teal)" strokeWidth="2.6" fill="none" />
        <circle cx={x(i)} cy={y(p.close)} r="3.5" fill="var(--teal)" />
        <text x="54" y="179" fill="var(--muted)" fontSize="11">
          {series[0].date}
        </text>
        <text
          x="664"
          y="179"
          textAnchor="end"
          fill="var(--muted)"
          fontSize="11"
        >
          {last.date}
        </text>
      </svg>
      <label className="scrubprice">
        Inspect close
        <input
          type="range"
          min={0}
          max={series.length - 1}
          value={i}
          onChange={(e) => setSelected(+e.target.value)}
        />
      </label>
      <small>
        {unavailable ? "Showing cached closes · " : ""}Historical observations
        through {last.date} ·{" "}
        <a href={last.source} target="_blank" rel="noreferrer">
          {last.source.includes("kaggle.com")
            ? "Gabriele Raspani / Kaggle"
            : "Nasdaq"}
        </a>
        {last.source.includes("kaggle.com") && (
          <>
            {" "}
            ·{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
          </>
        )}
      </small>
    </section>
  );
}
export default PriceChart;
