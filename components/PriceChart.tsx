"use client";
import { useWorkspaceStorage } from "./WorkspaceSync";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import type { ClosePoint } from "../lib/coverage-types";
import {
  formatLiveQuoteStamp,
  shouldUseLiveQuote,
} from "../lib/live-quotes";
import { useLiveQuote } from "./IexQuote";
import styles from "./PriceChart.module.css";

export function price(value: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: value < 1 ? 4 : 2,
  }).format(value);
}
export function move(points: ClosePoint[]) {
  const previous = points.at(-2),
    latest = points.at(-1);
  return previous && latest && previous.close > 0
    ? (latest.close / previous.close - 1) * 100
    : null;
}
export function percent(value: number | null) {
  return value === null ? "—" : (value > 0 ? "+" : "") + value.toFixed(2) + "%";
}

type Bar = [
  string,
  number | null,
  number | null,
  number | null,
  number,
  number | null,
];
type History = {
  source: string;
  currency?: string;
  closes: [string, number][];
  bars?: Bar[];
};
const empty: ClosePoint[] = [];

function useHistory(ticker: string, initial: ClosePoint[] = empty) {
  const [result, setResult] = useState<{
    ticker: string;
    rows: ClosePoint[];
    failed: boolean;
  } | null>(null);
  useEffect(() => {
    if (!ticker || initial.length > 2) return;
    const controller = new AbortController();
    const key = encodeURIComponent(ticker.toLowerCase());
    const url =
      process.env.NEXT_PUBLIC_STATIC_COVERAGE === "1"
        ? "/history/" + key + ".json"
        : "/api/history/" + key;
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error("History unavailable");
        const data: History = await response.json();
        const currency = data.currency ?? "USD",
          source = data.source;
        const rows = data.bars
          ? data.bars.map(([date, open, high, low, close, volume]) => ({
              date,
              open,
              high,
              low,
              close,
              volume,
              currency,
              source,
            }))
          : data.closes.map(([date, close]) => ({
              date,
              close,
              currency,
              source,
            }));
        if (!controller.signal.aborted)
          setResult({ ticker, rows, failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult({ ticker, rows: [], failed: true });
      });
    return () => controller.abort();
  }, [ticker, initial.length]);
  const current = result?.ticker === ticker ? result : null;
  return {
    rows: initial.length > 2 || !current?.rows.length ? initial : current.rows,
    loading: Boolean(ticker && initial.length <= 2 && !current),
    failed: current?.failed ?? false,
  };
}

const periods = ["5D", "1M", "3M", "6M", "YTD", "1Y", "2Y", "Max"] as const;
const compactPeriods = ["1M", "3M", "6M", "1Y", "Max"] as const;
type Period = (typeof periods)[number];

type Candle = ClosePoint & { open: number; high: number; low: number };
function isCandle(p: ClosePoint): p is Candle {
  return p.open != null && p.high != null && p.low != null;
}

function niceTicks(low: number, high: number, count = 5) {
  const span = high - low;
  if (span <= 0) return [low];
  const raw = span / Math.max(2, count - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step =
    norm <= 1
      ? mag
      : norm <= 2
        ? 2 * mag
        : norm <= 2.5
          ? 2.5 * mag
          : norm <= 5
            ? 5 * mag
            : 10 * mag;
  const start = Math.floor(low / step) * step;
  const end = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step * 1e-6; v += step) {
    ticks.push(Number(v.toPrecision(12)));
  }
  return ticks.length >= 2 ? ticks : [low, high];
}

function shortDate(date: string) {
  return date.slice(0, 7);
}

function periodBounds(rows: ClosePoint[], period: Period): [number, number] {
  const total = rows.length;
  if (!total) return [0, 0];
  if (period === "Max") return [0, total];
  if (period === "5D") return [Math.max(0, total - 5), total];
  const end = rows[total - 1].date;
  const day = new Date(end + "T12:00:00Z");
  if (period === "YTD") {
    day.setUTCMonth(0, 1);
  } else {
    const months = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "2Y": 24 }[period];
    const lastDay = day.getUTCDate();
    day.setUTCDate(1);
    day.setUTCMonth(day.getUTCMonth() - months + 1, 0);
    day.setUTCDate(Math.min(lastDay, day.getUTCDate()));
  }
  const begin = day.toISOString().slice(0, 10);
  const idx = rows.findIndex((r) => r.date >= begin);
  return [idx < 0 ? 0 : idx, total];
}

function computeSma(values: number[], window: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    if (i >= window - 1) out[i] = sum / window;
  }
  return out;
}

function computeEma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function computeRsi(values: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let avgGain = 0,
    avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function computeMacd(values: number[]) {
  const fast = computeEma(values, 12);
  const slow = computeEma(values, 26);
  const macd: (number | null)[] = values.map((_, i) =>
    fast[i] != null && slow[i] != null ? fast[i]! - slow[i]! : null,
  );
  const validStart = macd.findIndex((v) => v != null);
  const signal: (number | null)[] = new Array(values.length).fill(null);
  const hist: (number | null)[] = new Array(values.length).fill(null);
  if (validStart >= 0) {
    const tail = macd.slice(validStart) as number[];
    const sigTail = computeEma(tail, 9);
    for (let i = 0; i < sigTail.length; i++) {
      const idx = validStart + i;
      signal[idx] = sigTail[i];
      if (sigTail[i] != null && macd[idx] != null) {
        hist[idx] = macd[idx]! - sigTail[i]!;
      }
    }
  }
  return { macd, signal, hist };
}

const formatVolume = (volume: number) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(volume);

function formatAxisTick(value: number, comparing: boolean, span: number) {
  if (comparing)
    return value.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%";
  if (Math.abs(value) >= 10000)
    return new Intl.NumberFormat("en-US", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  return value.toLocaleString("en-US", {
    maximumFractionDigits: span < 5 || value < 2 ? 2 : 2,
    minimumFractionDigits: span < 20 ? 2 : 0,
  });
}

type DrawTool = "cursor" | "trendline" | "hline" | "range";
type DataPoint = { index: number; price: number };
type Drawing =
  | { id: string; kind: "hline"; price: number }
  | { id: string; kind: "trendline"; a: DataPoint; b: DataPoint }
  | { id: string; kind: "range"; a: DataPoint; b: DataPoint };

type IndicatorsState = {
  currentPrice: boolean;
  volume: boolean;
  avg1d: boolean;
  ma5: boolean;
  ma20: boolean;
  rsi: boolean;
  macd: boolean;
  log: boolean;
};

export function PriceChart({
  points,
  ticker,
  compact = false,
  defaultPeer = "",
  eyebrowExtra,
}: {
  points: ClosePoint[];
  ticker: string;
  compact?: boolean;
  defaultPeer?: string;
  eyebrowExtra?: ReactNode;
}) {
  return (
    <InteractiveChart
      key={ticker + ":" + defaultPeer}
      points={points}
      ticker={ticker.toUpperCase()}
      compact={compact}
      defaultPeer={defaultPeer.toUpperCase()}
      eyebrowExtra={eyebrowExtra}
    />
  );
}

function InteractiveChart({
  points,
  ticker,
  compact = false,
  defaultPeer = "",
  eyebrowExtra,
}: {
  points: ClosePoint[];
  ticker: string;
  compact?: boolean;
  defaultPeer?: string;
  eyebrowExtra?: ReactNode;
}) {
  const storage = useWorkspaceStorage();
  const gradId = useId().replace(/:/g, "");
  const clipId = useId().replace(/:/g, "");
  const history = useHistory(ticker, points);
  const comparison = useHistory(defaultPeer);
  const { quote: liveQuote } = useLiveQuote(
    ticker,
    process.env.NEXT_PUBLIC_STATIC_COVERAGE !== "1" && !compact,
  );

  const [period, setPeriod] = useState<Period>("6M");
  const [style, setStyle] = useState<"line" | "candles">("candles");
  useEffect(() => {
    try {
      if (storage.getItem("seebio-chart-style") === "line") {
        setStyle("line");
      }
    } catch {}
  }, [storage]);
  const [indicators, setIndicators] = useState<IndicatorsState>({
    currentPrice: true,
    volume: true,
    avg1d: false,
    ma5: true,
    ma20: false,
    rsi: false,
    macd: false,
    log: true,
  });
  const [openMenu, setOpenMenu] = useState<"indicators" | "draw" | null>(null);
  const [drawTool, setDrawTool] = useState<DrawTool>("cursor");
  const [drawings, renderDrawings] = useState<Drawing[]>([]);
  const drawingKey = "seebio-drawings";
  useEffect(() => {
    try {
      const saved = JSON.parse(storage.getItem(drawingKey) || "{}")[ticker];
      if (Array.isArray(saved)) renderDrawings(saved);
    } catch {}
  }, [ticker, storage]);
  function setDrawings(change: Drawing[] | ((prev: Drawing[]) => Drawing[])) {
    const next = typeof change === "function" ? change(drawings) : change;
    renderDrawings(next);
    try {
      const saved = JSON.parse(storage.getItem(drawingKey) || "{}");
      storage.setItem(drawingKey, JSON.stringify({ ...saved, [ticker]: next }));
    } catch {}
  }
  const [pendingPt, setPendingPt] = useState<DataPoint | null>(null);

  // Viewport bounds over allRows [start, end)
  const [viewRange, setViewRange] = useState<[number, number] | null>(null);

  // Full-plot 2D hover crosshair
  const [hoverPos, setHoverPos] = useState<{
    barIdx: number;
    cursorY: number;
  } | null>(null);
  const [pinnedDate, setPinnedDate] = useState<string | null>(null);

  const containerRef = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);

  // Drag-to-pan ref
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startRange: [number, number];
    moved: boolean;
  } | null>(null);

  const latest = history.rows.at(-1);

  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(200, Math.round(entry.contentRect.width))),
    );
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [Boolean(latest)]);

  // Close popovers on outside click or Escape
  useEffect(() => {
    if (!openMenu) return;
    const onDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setPendingPt(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  // Base full series (aligned to peer dates only when comparing via defaultPeer)
  const peerMap = useMemo(
    () => new Map(comparison.rows.map((r) => [r.date, r])),
    [comparison.rows],
  );
  const allRows = useMemo(() => {
    if (defaultPeer && comparison.rows.length) {
      const common = history.rows.filter((r) => peerMap.has(r.date));
      if (common.length) return common;
    }
    return history.rows;
  }, [history.rows, defaultPeer, comparison.rows.length, peerMap]);

  const comparing = Boolean(
    defaultPeer && comparison.rows.length && allRows.length > 0 && peerMap.has(allRows[0].date),
  );

  // Reset custom pan/zoom when history finishes loading or period changes
  const defaultRange = useMemo(
    () => periodBounds(allRows, period),
    [allRows, period],
  );
  useEffect(() => {
    setViewRange(null);
    setPinnedDate(null);
    setHoverPos(null);
  }, [period, allRows.length, ticker]);

  // Precompute indicators over FULL history so left-edge bars are warmed up
  const computed = useMemo(() => {
    const closes = allRows.map((r) => r.close);
    const avg1d = allRows.map((r) =>
      r.high != null && r.low != null ? (r.high + r.low + r.close) / 3 : r.close,
    );
    const ma5 = computeSma(closes, 5);
    const ma20 = computeSma(closes, 20);
    const rsi = computeRsi(closes, 14);
    const macd = computeMacd(closes);
    return { avg1d, ma5, ma20, rsi, macd };
  }, [allRows]);

  const totalBars = allRows.length;
  const activeRange: [number, number] = viewRange ?? defaultRange;
  const startFloat = Math.max(0, Math.min(activeRange[0], Math.max(0, totalBars - 1)));
  const endFloat = Math.max(
    startFloat + Math.min(2, totalBars),
    Math.min(activeRange[1], totalBars),
  );
  const startIdx = Math.floor(startFloat);
  const endIdx = Math.min(totalBars, Math.ceil(endFloat));
  const series = allRows.slice(startIdx, endIdx);

  // Refs for smooth native wheel / gesture handlers without stale closures
  const panZoomRef = useRef({
    totalBars: 0,
    activeRange: [0, 0] as [number, number],
    left: 12,
    right: 640,
    compact: false,
  });

  const left = 12;
  const axisWidth = width < 440 ? 52 : 64;
  const right = Math.max(left + 80, width - axisWidth);
  const plotWidth = right - left;

  panZoomRef.current = {
    totalBars,
    activeRange: [startFloat, endFloat],
    left,
    right,
    compact,
  };

  function clampRange(s: number, e: number, total: number): [number, number] {
    if (total <= 1) return [0, total];
    const minSpan = Math.min(8, total);
    let span = Math.max(minSpan, Math.min(total, e - s));
    let ns = s;
    let ne = ns + span;
    if (ns < 0) {
      ns = 0;
      ne = span;
    }
    if (ne > total) {
      ne = total;
      ns = Math.max(0, total - span);
    }
    return [ns, ne];
  }

  function applyZoom(factor: number, anchorRatio = 0.5) {
    const { totalBars: total, activeRange: cur } = panZoomRef.current;
    if (total <= 2) return;
    const span = cur[1] - cur[0];
    const minSpan = Math.min(8, total);
    const nextSpan = Math.max(minSpan, Math.min(total, span * factor));
    const anchor = cur[0] + span * Math.max(0, Math.min(1, anchorRatio));
    const ns = anchor - nextSpan * Math.max(0, Math.min(1, anchorRatio));
    setViewRange(clampRange(ns, ns + nextSpan, total));
  }

  function applyPan(deltaBars: number) {
    const { totalBars: total, activeRange: cur } = panZoomRef.current;
    if (total <= 2) return;
    const span = cur[1] - cur[0];
    const ns = Math.max(0, Math.min(total - span, cur[0] + deltaBars));
    setViewRange([ns, ns + span]);
  }

  // Native non-passive wheel & Safari gesture handlers for smooth Mac trackpad two-finger pan & pinch zoom
  useEffect(() => {
    const el = stage.current;
    if (!el || compact) return;

    const onWheel = (e: WheelEvent) => {
      const { totalBars: total, activeRange: cur, left: l, right: r } =
        panZoomRef.current;
      if (total <= 2) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(
        0,
        Math.min(1, (e.clientX - rect.left - l) / Math.max(1, r - l)),
      );

      // Mac trackpad pinch-to-zoom (browsers deliver ctrlKey=true) or Alt/Meta wheel
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault();
        const factor = Math.exp(e.deltaY * 0.0085);
        applyZoom(factor, ratio);
        return;
      }

      // Mac trackpad two-finger horizontal swipe -> smooth left/right pan
      if (
        Math.abs(e.deltaX) > 1 &&
        Math.abs(e.deltaX) >= Math.abs(e.deltaY) * 0.55
      ) {
        e.preventDefault();
        const span = cur[1] - cur[0];
        const deltaBars = (e.deltaX / Math.max(1, r - l)) * span * 1.15;
        applyPan(deltaBars);
      }
    };

    let gestureBaseScale = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureBaseScale = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const scale = (e as unknown as { scale?: number }).scale ?? 1;
      if (scale > 0 && gestureBaseScale > 0) {
        const factor = gestureBaseScale / scale;
        gestureBaseScale = scale;
        applyZoom(factor, 0.5);
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart, { passive: false });
    el.addEventListener("gesturechange", onGestureChange, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
    };
  }, [compact, Boolean(latest)]);

  if (!latest || !series.length) {
    return (
      <section className="panel">
        <h3>{ticker} price history</h3>
        <p className="muted">
          {history.loading
            ? "Loading price history…"
            : "Daily prices are unavailable for this listing."}
        </p>
      </section>
    );
  }

  const plotCandles =
    !compact && style === "candles" && series.some(isCandle);
  const hasVolume = series.some((r) => r.volume != null);
  const showVolume = indicators.volume && hasVolume;
  const showRsi = !compact && !comparing && indicators.rsi && totalBars > 15;
  const showMacd = !compact && !comparing && indicators.macd && totalBars > 26;

  const base = series[0].close;
  const peerBase = peerMap.get(series[0].date)?.close;
  const norm = (v: number, origin = base) =>
    comparing ? (v / origin - 1) * 100 : v;

  // Main Y-scale values (include candles, overlays, and peer when comparing)
  const mainValues: number[] = [];
  for (let i = 0; i < series.length; i++) {
    const p = series[i];
    const gIdx = startIdx + i;
    if (plotCandles && isCandle(p)) {
      mainValues.push(norm(p.low), norm(p.high));
    } else {
      mainValues.push(norm(p.close));
    }
    if (comparing) {
      const pr = peerMap.get(p.date);
      if (pr && peerBase) mainValues.push(norm(pr.close, peerBase));
    } else {
      if (indicators.avg1d) mainValues.push(computed.avg1d[gIdx]);
      if (indicators.ma5 && computed.ma5[gIdx] != null)
        mainValues.push(computed.ma5[gIdx]!);
      if (indicators.ma20 && computed.ma20[gIdx] != null)
        mainValues.push(computed.ma20[gIdx]!);
    }
  }
  const low = Math.min(...mainValues);
  const high = Math.max(...mainValues);
  const useLog = !comparing && low > 0 && indicators.log;
  const tr = (val: number) => (useLog ? Math.log10(Math.max(1e-9, val)) : val);
  const inv = (tVal: number) => (useLog ? Math.pow(10, tVal) : tVal);

  const linearTicks = !useLog ? niceTicks(low, high, compact ? 4 : 5) : null;
  const tLow = linearTicks ? linearTicks[0] : tr(low);
  const tHigh = linearTicks ? linearTicks[linearTicks.length - 1] : tr(high);
  const tPad =
    (tHigh - tLow) * 0.06 ||
    (useLog ? 0.02 : Math.max(0.01, Math.abs(tHigh) * 0.01));
  const tFloor = tLow - tPad;
  const tCeil = tHigh + tPad;
  const yTicks =
    linearTicks ??
    (plotWidth < 215 ? [0, 1] : plotWidth < 450 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) => inv(tCeil - f * (tCeil - tFloor)));

  // Vertical layout stack: Main -> Volume -> RSI -> MACD -> X-Axis
  const top = 14;
  const mainBottom = compact
    ? width < 440
      ? 128
      : 152
    : width < 440
      ? 195
      : 268;
  let cursor = mainBottom;
  const vTop = cursor + 10;
  const vBottom = showVolume
    ? vTop + (compact ? 26 : width < 440 ? 34 : 46)
    : cursor;
  if (showVolume) cursor = vBottom;

  const rsiTop = cursor + 14;
  const rsiBottom = showRsi ? rsiTop + 66 : cursor;
  if (showRsi) cursor = rsiBottom;

  const macdTop = cursor + 14;
  const macdBottom = showMacd ? macdTop + 72 : cursor;
  if (showMacd) cursor = macdBottom;

  const totalPlotBottom = cursor;
  const height = totalPlotBottom + 28;

  const step = plotWidth / Math.max(1, series.length);
  const x = (i: number) => left + (i + 0.5) * step;
  const xGlobal = (gIdx: number) => left + (gIdx - startIdx + 0.5) * step;
  const y = (val: number) =>
    top + ((tCeil - tr(val)) / (tCeil - tFloor || 1)) * (mainBottom - top);
  const yToPrice = (py: number) => {
    const f = Math.max(0, Math.min(1, (py - top) / Math.max(1, mainBottom - top)));
    return inv(tCeil - f * (tCeil - tFloor));
  };

  const closeY = (i: number) => y(norm(series[i].close));
  const peerY = (i: number) =>
    y(norm(peerMap.get(series[i].date)!.close, peerBase));

  const buildPath = (fn: (i: number) => number | null) => {
    let d = "";
    let started = false;
    for (let i = 0; i < series.length; i++) {
      const py = fn(i);
      if (py == null || !Number.isFinite(py)) {
        started = false;
        continue;
      }
      d += (started ? "L" : "M") + x(i).toFixed(2) + " " + py.toFixed(2) + " ";
      started = true;
    }
    return d.trim();
  };

  const mainLinePath = buildPath((i) => closeY(i));
  const areaPath =
    series.length > 1
      ? `M${x(0).toFixed(2)} ${mainBottom.toFixed(2)} ` +
        series
          .map((_, i) => `L${x(i).toFixed(2)} ${closeY(i).toFixed(2)}`)
          .join(" ") +
        ` L${x(series.length - 1).toFixed(2)} ${mainBottom.toFixed(2)} Z`
      : "";

  const bodyWidth = Math.min(14, Math.max(1.8, step * 0.66));
  const maxVolume = Math.max(1, ...series.map((p) => p.volume ?? 0));

  // MACD visible bounds
  let macdAbsMax = 0.01;
  if (showMacd) {
    for (let i = 0; i < series.length; i++) {
      const g = startIdx + i;
      const m = computed.macd.macd[g];
      const s = computed.macd.signal[g];
      const h = computed.macd.hist[g];
      if (m != null) macdAbsMax = Math.max(macdAbsMax, Math.abs(m));
      if (s != null) macdAbsMax = Math.max(macdAbsMax, Math.abs(s));
      if (h != null) macdAbsMax = Math.max(macdAbsMax, Math.abs(h));
    }
  }
  const macdY = (val: number) =>
    macdTop +
    ((macdAbsMax - val) / (macdAbsMax * 2 || 1)) * (macdBottom - macdTop);
  const rsiY = (val: number) =>
    rsiTop + ((100 - val) / 100) * (rsiBottom - rsiTop);

  // Active inspected bar (hover takes priority, then pinned, else latest visible bar)
  const pinnedIdx = pinnedDate
    ? series.findIndex((r) => r.date === pinnedDate)
    : -1;
  const activeIdx =
    hoverPos != null
      ? Math.max(0, Math.min(series.length - 1, hoverPos.barIdx))
      : pinnedIdx >= 0
        ? pinnedIdx
        : series.length - 1;
  const isInspecting = hoverPos != null || pinnedIdx >= 0;
  const current = series[activeIdx];
  const currentGlobalIdx = startIdx + activeIdx;
  const prior = currentGlobalIdx > 0 ? allRows[currentGlobalIdx - 1] : null;
  const rangeReturn =
    series.length > 1 ? (series.at(-1)!.close / base - 1) * 100 : null;
  const sessionReturn = prior ? (current.close / prior.close - 1) * 100 : null;
  const isDown = !comparing && rangeReturn !== null && rangeReturn < 0;
  const trendColor = isDown ? "var(--negative-ink)" : "var(--accent-mark)";

  const xTickIndices =
    series.length <= 2
      ? series.map((_, i) => i)
      : [
          ...new Set(
            (plotWidth < 215 ? [0, 1] : plotWidth < 450 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) =>
              Math.round(f * (series.length - 1)),
            ),
          ),
        ];

  const isCustomViewport =
    viewRange !== null &&
    (Math.abs(viewRange[0] - defaultRange[0]) > 0.5 ||
      Math.abs(viewRange[1] - defaultRange[1]) > 0.5);

  const activeIndicatorCount = [
    indicators.currentPrice,
    indicators.volume,
    indicators.avg1d,
    indicators.ma5,
    indicators.ma20,
    indicators.rsi,
    indicators.macd,
    indicators.log,
  ].filter(Boolean).length;

  function clientToSvg(svg: SVGSVGElement, clientX: number, clientY: number) {
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / Math.max(1, rect.width)) * width;
    const py = ((clientY - rect.top) / Math.max(1, rect.height)) * height;
    return { px, py };
  }

  function handlePointerMove(e: PointerEvent<SVGSVGElement>) {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - dragRef.current.startClientX;
      if (Math.abs(dx) > 3) dragRef.current.moved = true;
      if (dragRef.current.moved) {
        const [s0, e0] = dragRef.current.startRange;
        const span = e0 - s0;
        const deltaBars = (-dx / Math.max(1, plotWidth)) * span;
        const nextS = Math.max(0, Math.min(totalBars - span, s0 + deltaBars));
        setViewRange([nextS, nextS + span]);
        return;
      }
    }

    const { px, py } = clientToSvg(e.currentTarget, e.clientX, e.clientY);
    if (
      px >= left - 24 &&
      px <= right + 24 &&
      py >= top - 8 &&
      py <= totalPlotBottom + 8
    ) {
      const barIdx = Math.max(
        0,
        Math.min(series.length - 1, Math.floor((px - left) / Math.max(0.01, step))),
      );
      const cursorY = Math.max(top, Math.min(totalPlotBottom, py));
      setHoverPos({ barIdx, cursorY });
    } else {
      setHoverPos(null);
    }
  }

  function handlePointerDown(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    setOpenMenu(null);
    const { px, py } = clientToSvg(e.currentTarget, e.clientX, e.clientY);
    const insideMain =
      px >= left - 20 && px <= right + 20 && py >= top && py <= mainBottom;

    if (!compact && drawTool !== "cursor" && insideMain) {
      const barIdx = Math.max(
        0,
        Math.min(series.length - 1, Math.floor((px - left) / Math.max(0.01, step))),
      );
      const pt: DataPoint = {
        index: startIdx + barIdx,
        price: yToPrice(py),
      };
      if (drawTool === "hline") {
        setDrawings((prev) => [
          ...prev,
          { id: String(Date.now()) + Math.random(), kind: "hline", price: pt.price },
        ]);
        setDrawTool("cursor");
        return;
      }
      if (!pendingPt) {
        setPendingPt(pt);
      } else {
        setDrawings((prev) => [
          ...prev,
          {
            id: String(Date.now()) + Math.random(),
            kind: drawTool,
            a: pendingPt,
            b: pt,
          },
        ]);
        setPendingPt(null);
        setDrawTool("cursor");
      }
      return;
    }

    if (!compact && totalBars > 2) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startRange: [startFloat, endFloat],
        moved: false,
      };
    }
  }

  function handlePointerUp(e: PointerEvent<SVGSVGElement>) {
    const drag = dragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      dragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      if (!drag.moved && drawTool === "cursor") {
        const { px, py } = clientToSvg(e.currentTarget, e.clientX, e.clientY);
        if (px >= left && px <= right && py >= top && py <= totalPlotBottom) {
          const barIdx = Math.max(
            0,
            Math.min(
              series.length - 1,
              Math.floor((px - left) / Math.max(0.01, step)),
            ),
          );
          const date = series[barIdx].date;
          setPinnedDate((prev) => (prev === date ? null : date));
        }
      }
    }
  }

  function handleKeyDown(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === "Escape") {
      setPinnedDate(null);
      setPendingPt(null);
      setDrawTool("cursor");
      setOpenMenu(null);
      return;
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      const next = Math.max(0, activeIdx - 1);
      setPinnedDate(series[next].date);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = Math.min(series.length - 1, activeIdx + 1);
      setPinnedDate(series[next].date);
    }
  }

  function toggleIndicator(key: keyof IndicatorsState) {
    setIndicators((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  // Hover readout for right-axis crosshair pill
  const crossY = hoverPos?.cursorY ?? closeY(activeIdx);
  let crossLabel = "";
  if (isInspecting) {
    if (crossY <= mainBottom) {
      const val = hoverPos ? yToPrice(crossY) : norm(current.close);
      crossLabel = formatAxisTick(val, comparing, tHigh - tLow);
    } else if (showRsi && crossY >= rsiTop && crossY <= rsiBottom) {
      const v = 100 - ((crossY - rsiTop) / (rsiBottom - rsiTop)) * 100;
      crossLabel = v.toFixed(1);
    } else if (showMacd && crossY >= macdTop && crossY <= macdBottom) {
      const v =
        macdAbsMax -
        ((crossY - macdTop) / (macdBottom - macdTop)) * (macdAbsMax * 2);
      crossLabel = v.toFixed(2);
    } else if (showVolume && crossY >= vTop && crossY <= vBottom) {
      crossLabel = formatVolume(current.volume ?? 0);
    }
  }

  const latestCloseY = y(norm(latest.close));
  const showCurrentPriceLine =
    indicators.currentPrice &&
    !comparing &&
    latestCloseY >= top - 4 &&
    latestCloseY <= mainBottom + 4;

  const toolNames: Record<DrawTool, string> = {
    cursor: "Draw",
    trendline: "Trendline",
    hline: "H-Line",
    range: "Price Range",
  };

  const showLiveHeadline =
    !compact &&
    !isInspecting &&
    !pinnedDate &&
    shouldUseLiveQuote(liveQuote, latest.date);
  const liveHeadlineStamp = showLiveHeadline
    ? formatLiveQuoteStamp(liveQuote)
    : null;

  return (
    <section
      ref={containerRef}
      className={"panel prices " + styles.chart}
      aria-label={ticker + " interactive market chart"}
    >
      {/* Header: Live Price + Session Delta + Period Return */}
      <div className={styles.title}>
        <div>
          <div className={styles.eyebrowRow}>
            <span className="eyebrow">
              {ticker} · {latest.currency} · Daily{useLog ? " · Log" : ""}
            </span>
            {eyebrowExtra}
          </div>
          <h2>
            {showLiveHeadline
              ? price(liveQuote.price, "USD")
              : price(current.close, current.currency)}
          </h2>
          <span className={styles.asof}>
            {showLiveHeadline && liveHeadlineStamp ? (
              <>
                <span className="ws-live-inline">
                  {liveHeadlineStamp.isLive && (
                    <span className="ws-live-dot" aria-hidden="true" />
                  )}
                  <span>{liveHeadlineStamp.label}</span>
                </span>
                {" · "}
                {liveQuote.changeUsd !== null
                  ? `${liveQuote.changeUsd > 0 ? "+" : liveQuote.changeUsd < 0 ? "−" : ""}$${Math.abs(liveQuote.changeUsd).toFixed(2)} (`
                  : ""}
                <b
                  className={
                    (liveQuote.changePct ?? 0) >= 0 ? styles.up : styles.down
                  }
                >
                  {percent(liveQuote.changePct)}
                </b>
                {liveQuote.changeUsd !== null ? ")" : ""} vs prev close
              </>
            ) : (
              <>
                {current.date}{" "}
                <b
                  className={(sessionReturn ?? 0) >= 0 ? styles.up : styles.down}
                >
                  {percent(sessionReturn)}
                </b>{" "}
                vs previous close
                {pinnedDate && (
                  <button
                    type="button"
                    className={styles.unpin}
                    onClick={() => setPinnedDate(null)}
                  >
                    Unpin
                  </button>
                )}
              </>
            )}
          </span>
        </div>
        <span className={styles.growth}>
          {isCustomViewport ? "Visible range" : period + " change"}{" "}
          <b
            className={
              rangeReturn !== null
                ? rangeReturn >= 0
                  ? styles.up
                  : styles.down
                : undefined
            }
          >
            {percent(rangeReturn)}
          </b>
        </span>
      </div>

      {/* Wealthsimple-inspired Level-1 Toolbar (Max Level-2 flat popovers, zero Level-3 menus) */}
      {!compact && (
        <div className={styles.toolbar}>
          <div className={styles.toolLeft}>
            {/* Indicators ▾ */}
            <div className={styles.menuWrap}>
              <button
                type="button"
                className={styles.menuBtn}
                aria-expanded={openMenu === "indicators"}
                onClick={() =>
                  setOpenMenu(openMenu === "indicators" ? null : "indicators")
                }
              >
                <span>Indicators</span>
                {activeIndicatorCount > 0 && (
                  <b className={styles.countBadge}>{activeIndicatorCount}</b>
                )}
                <span className={styles.caret} aria-hidden="true">
                  ▾
                </span>
              </button>
              {openMenu === "indicators" && (
                <div className={styles.popover} role="menu" aria-label="Chart indicators">
                  <div className={styles.popGroup}>Overlays</div>
                  <label className={styles.popItem}>
                    <input
                      type="checkbox"
                      checked={indicators.currentPrice}
                      onChange={() => toggleIndicator("currentPrice")}
                    />
                    <span>Current Price Line</span>
                    <i className={styles.swatch} style={{ background: "var(--accent-mark)" }} />
                  </label>
                  <label className={styles.popItem}>
                    <input
                      type="checkbox"
                      checked={indicators.avg1d}
                      disabled={comparing}
                      onChange={() => toggleIndicator("avg1d")}
                    />
                    <span>1D Avg (Session HLC/3)</span>
                    <i className={styles.swatch} style={{ background: "#22d3ee" }} />
                  </label>
                  <label className={styles.popItem}>
                    <input
                      type="checkbox"
                      checked={indicators.ma5}
                      disabled={comparing}
                      onChange={() => toggleIndicator("ma5")}
                    />
                    <span>5D Moving Average</span>
                    <i className={styles.swatch} style={{ background: "#f59e0b" }} />
                  </label>
                  <label className={styles.popItem}>
                    <input
                      type="checkbox"
                      checked={indicators.ma20}
                      disabled={comparing}
                      onChange={() => toggleIndicator("ma20")}
                    />
                    <span>20D Moving Average</span>
                    <i className={styles.swatch} style={{ background: "#a78bfa" }} />
                  </label>
                  <div className={styles.popGroup}>Studies &amp; Scale</div>
                  <label className={styles.popItem}>
                    <input
                      type="checkbox"
                      checked={indicators.volume}
                      disabled={!hasVolume}
                      onChange={() => toggleIndicator("volume")}
                    />
                    <span>Volume</span>
                  </label>
                  <label className={styles.popItem}>
                    <input
                      type="checkbox"
                      checked={indicators.rsi}
                      disabled={comparing || totalBars <= 15}
                      onChange={() => toggleIndicator("rsi")}
                    />
                    <span>RSI (14)</span>
                  </label>
                  <label className={styles.popItem}>
                    <input
                      type="checkbox"
                      checked={indicators.macd}
                      disabled={comparing || totalBars <= 26}
                      onChange={() => toggleIndicator("macd")}
                    />
                    <span>MACD (12, 26, 9)</span>
                  </label>
                  <label className={styles.popItem}>
                    <input
                      type="checkbox"
                      checked={indicators.log}
                      disabled={comparing || low <= 0}
                      onChange={() => toggleIndicator("log")}
                    />
                    <span>Logarithmic Scale</span>
                  </label>
                </div>
              )}
            </div>

            {/* Draw ▾ */}
            <div className={styles.menuWrap}>
              <button
                type="button"
                className={
                  styles.menuBtn +
                  (drawTool !== "cursor" ? " " + styles.menuActive : "")
                }
                aria-expanded={openMenu === "draw"}
                onClick={() => setOpenMenu(openMenu === "draw" ? null : "draw")}
              >
                <span>{toolNames[drawTool]}</span>
                {drawings.length > 0 && (
                  <b className={styles.countBadge}>{drawings.length}</b>
                )}
                <span className={styles.caret} aria-hidden="true">
                  ▾
                </span>
              </button>
              {openMenu === "draw" && (
                <div className={styles.popover} role="menu" aria-label="Drawing tools">
                  <div className={styles.popGroup}>Drawing tools</div>
                  {(
                    [
                      ["cursor", "Pointer / Drag Pan"],
                      ["trendline", "Trendline (2 clicks)"],
                      ["hline", "Horizontal Level (1 click)"],
                      ["range", "Price Range Box (2 clicks)"],
                    ] as [DrawTool, string][]
                  ).map(([tool, label]) => (
                    <button
                      key={tool}
                      type="button"
                      className={
                        styles.popAction +
                        (drawTool === tool ? " " + styles.popSelected : "")
                      }
                      onClick={() => {
                        setDrawTool(tool);
                        setPendingPt(null);
                        setOpenMenu(null);
                      }}
                    >
                      <span>{label}</span>
                      {drawTool === tool && <b>✓</b>}
                    </button>
                  ))}
                  <div className={styles.popFooter}>
                    <button
                      type="button"
                      disabled={!drawings.length}
                      onClick={() => setDrawings((d) => d.slice(0, -1))}
                    >
                      Undo
                    </button>
                    <button
                      type="button"
                      disabled={!drawings.length}
                      onClick={() => {
                        setDrawings([]);
                        setPendingPt(null);
                        setDrawTool("cursor");
                        setOpenMenu(null);
                      }}
                    >
                      Clear all
                    </button>
                  </div>
                </div>
              )}
            </div>

            {drawTool !== "cursor" && (
              <span className={styles.drawHint}>
                {drawTool === "hline"
                  ? "Click chart to place level"
                  : pendingPt
                    ? "Click second point"
                    : "Click start point"}
                <button
                  type="button"
                  onClick={() => {
                    setDrawTool("cursor");
                    setPendingPt(null);
                  }}
                >
                  Cancel
                </button>
              </span>
            )}
          </div>

          {/* Right side: Candles / Line toggle + Zoom − / + / Reset */}
          <div className={styles.toolRight}>
            <div className={styles.iconGroup} role="group" aria-label="Chart type">
              <button
                type="button"
                title="Candlestick chart"
                aria-label="Candlestick chart"
                aria-pressed={plotCandles}
                disabled={!series.some(isCandle)}
                onClick={() => setStyle("candles")}
              >
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                  <path d="M5 2v2M5 10v4M11 3v3M11 12v2" />
                  <rect x="3.5" y="4" width="3" height="6" rx="0.8" fill="currentColor" />
                  <rect x="9.5" y="6" width="3" height="6" rx="0.8" />
                </svg>
              </button>
              <button
                type="button"
                title="Line chart"
                aria-label="Line chart"
                aria-pressed={!plotCandles}
                onClick={() => setStyle("line")}
              >
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 11.5 6 7.5 9.2 9.8 14 4" />
                </svg>
              </button>
            </div>
            <div className={styles.iconGroup} role="group" aria-label="Zoom chart">
              <button
                type="button"
                title="Zoom out"
                aria-label="Zoom out"
                disabled={endFloat - startFloat >= totalBars - 0.5}
                onClick={() => applyZoom(1.35, 0.5)}
              >
                −
              </button>
              <button
                type="button"
                title="Zoom in"
                aria-label="Zoom in"
                disabled={endFloat - startFloat <= Math.min(8, totalBars) + 0.5}
                onClick={() => applyZoom(0.72, 0.5)}
              >
                +
              </button>
              {isCustomViewport && (
                <button
                  type="button"
                  title="Reset zoom and pan"
                  onClick={() => setViewRange(null)}
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* OHLC + Active Overlay Legend Strip */}
      {!compact && (
        <dl className={styles.ohlc} aria-label={"Trading session " + current.date}>
          {(
            [
              ["O", current.open],
              ["H", current.high],
              ["L", current.low],
              ["C", current.close],
              ["Vol", current.volume],
            ] as const
          ).map(([label, n]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {n == null
                  ? "—"
                  : label === "Vol"
                    ? formatVolume(n)
                    : price(n, current.currency)}
              </dd>
            </div>
          ))}
          {!comparing && indicators.avg1d && (
            <div style={{ color: "#22d3ee" }}>
              <dt>1D Avg</dt>
              <dd>{price(computed.avg1d[currentGlobalIdx], current.currency)}</dd>
            </div>
          )}
          {!comparing && indicators.ma5 && computed.ma5[currentGlobalIdx] != null && (
            <div style={{ color: "#f59e0b" }}>
              <dt>MA5</dt>
              <dd>{price(computed.ma5[currentGlobalIdx]!, current.currency)}</dd>
            </div>
          )}
          {!comparing && indicators.ma20 && computed.ma20[currentGlobalIdx] != null && (
            <div style={{ color: "#a78bfa" }}>
              <dt>MA20</dt>
              <dd>{price(computed.ma20[currentGlobalIdx]!, current.currency)}</dd>
            </div>
          )}
          {comparing && peerMap.get(current.date) && (
            <div className={styles.peerKey}>
              <dt>{defaultPeer}</dt>
              <dd>
                {percent(
                  (peerMap.get(current.date)!.close / (peerBase || 1) - 1) * 100,
                )}
              </dd>
            </div>
          )}
        </dl>
      )}

      {/* Main Interactive SVG Chart Stage (No blue focus ring, instant full-area crosshair, pan/zoom) */}
      <div
        ref={stage}
        className={
          styles.stage +
          (drawTool !== "cursor" ? " " + styles.drawingCursor : "")
        }
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          tabIndex={0}
          aria-label={ticker + " interactive price chart"}
          onKeyDown={handleKeyDown}
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setHoverPos(null);
          }}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={trendColor} stopOpacity="0.24" />
              <stop offset="100%" stopColor={trendColor} stopOpacity="0.01" />
            </linearGradient>
            <clipPath id={clipId}>
              <rect
                x={left}
                y={top}
                width={plotWidth}
                height={mainBottom - top}
              />
            </clipPath>
          </defs>

          {/* Horizontal Grid & Right-Side Y-Axis Labels (Wealthsimple layout) */}
          {yTicks.map((value, idx) => {
            const py = y(value);
            if (py < top - 4 || py > mainBottom + 4) return null;
            return (
              <g key={idx}>
                <line
                  x1={left}
                  x2={right}
                  y1={py}
                  y2={py}
                  className={styles.grid}
                />
                <text x={right + 8} y={py + 4} textAnchor="start">
                  {formatAxisTick(value, comparing, tHigh - tLow)}
                </text>
              </g>
            );
          })}

          {/* Clipped Main Price Series, Indicators & Drawings */}
          <g clipPath={`url(#${clipId})`}>
            {plotCandles ? (
              series.map((p, i) => {
                if (!isCandle(p))
                  return (
                    <circle
                      key={p.date}
                      cx={x(i)}
                      cy={closeY(i)}
                      r={2}
                      fill="var(--muted)"
                    />
                  );
                const op = y(norm(p.open)),
                  cl = closeY(i),
                  color =
                    p.close >= p.open
                      ? "var(--accent-mark)"
                      : "var(--negative-ink)";
                return (
                  <g key={p.date}>
                    <line
                      x1={x(i)}
                      x2={x(i)}
                      y1={y(norm(p.high))}
                      y2={y(norm(p.low))}
                      stroke={color}
                      strokeWidth={1.2}
                    />
                    <rect
                      x={x(i) - bodyWidth / 2}
                      y={Math.min(op, cl)}
                      width={bodyWidth}
                      height={Math.max(1.5, Math.abs(op - cl))}
                      fill={color}
                    />
                  </g>
                );
              })
            ) : (
              <>
                {!comparing && areaPath && (
                  <path d={areaPath} fill={`url(#${gradId})`} />
                )}
                <path
                  d={mainLinePath}
                  className={styles.mainLine}
                  style={comparing ? undefined : { stroke: trendColor }}
                />
                {series.length === 1 && (
                  <circle cx={x(0)} cy={closeY(0)} r={3.5} fill={trendColor} />
                )}
              </>
            )}

            {comparing && (
              <path d={buildPath((i) => peerY(i))} className={styles.peerLine} />
            )}

            {/* Moving Average / Session Avg Overlays */}
            {!comparing && indicators.avg1d && (
              <path
                d={buildPath((i) => y(computed.avg1d[startIdx + i]))}
                fill="none"
                stroke="#22d3ee"
                strokeWidth="1.4"
                strokeDasharray="3 2"
                opacity="0.9"
              />
            )}
            {!comparing && indicators.ma5 && (
              <path
                d={buildPath((i) => {
                  const v = computed.ma5[startIdx + i];
                  return v != null ? y(v) : null;
                })}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="1.6"
              />
            )}
            {!comparing && indicators.ma20 && (
              <path
                d={buildPath((i) => {
                  const v = computed.ma20[startIdx + i];
                  return v != null ? y(v) : null;
                })}
                fill="none"
                stroke="#a78bfa"
                strokeWidth="1.6"
              />
            )}

            {/* User Drawings (stored in data coordinates so they pan & zoom cleanly) */}
            {drawings.map((d) => {
              if (d.kind === "hline") {
                const py = y(norm(d.price));
                return (
                  <line
                    key={d.id}
                    x1={left}
                    x2={right}
                    y1={py}
                    y2={py}
                    stroke="#38bdf8"
                    strokeWidth="1.5"
                    strokeDasharray="5 3"
                  />
                );
              }
              const x1 = xGlobal(d.a.index),
                y1 = y(norm(d.a.price)),
                x2 = xGlobal(d.b.index),
                y2 = y(norm(d.b.price));
              if (d.kind === "trendline") {
                return (
                  <g key={d.id}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#38bdf8"
                      strokeWidth="1.8"
                    />
                    <circle cx={x1} cy={y1} r={3} fill="#38bdf8" />
                    <circle cx={x2} cy={y2} r={3} fill="#38bdf8" />
                  </g>
                );
              }
              const rx = Math.min(x1, x2),
                ry = Math.min(y1, y2),
                rw = Math.abs(x2 - x1),
                rh = Math.abs(y2 - y1);
              const diff = d.b.price - d.a.price;
              const pct = d.a.price > 0 ? (diff / d.a.price) * 100 : 0;
              const col = diff >= 0 ? "var(--accent-mark)" : "var(--negative-ink)";
              return (
                <g key={d.id}>
                  <rect
                    x={rx}
                    y={ry}
                    width={Math.max(2, rw)}
                    height={Math.max(2, rh)}
                    fill={col}
                    fillOpacity="0.14"
                    stroke={col}
                    strokeWidth="1.3"
                  />
                  <text
                    x={rx + rw / 2}
                    y={ry + Math.max(14, rh / 2 + 4)}
                    textAnchor="middle"
                    style={{ fill: "var(--fg)", fontWeight: 650, fontSize: "11px" }}
                  >
                    {`${diff >= 0 ? "+" : ""}${diff.toFixed(2)} (${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%)`}
                  </text>
                </g>
              );
            })}

            {/* Live Rubber-Band Preview while placing 2nd drawing point */}
            {pendingPt && hoverPos && hoverPos.cursorY <= mainBottom && (
              (() => {
                const x1 = xGlobal(pendingPt.index),
                  y1 = y(norm(pendingPt.price)),
                  x2 = x(hoverPos.barIdx),
                  y2 = hoverPos.cursorY;
                if (drawTool === "trendline") {
                  return (
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#38bdf8"
                      strokeWidth="1.6"
                      strokeDasharray="4 3"
                    />
                  );
                }
                if (drawTool === "range") {
                  return (
                    <rect
                      x={Math.min(x1, x2)}
                      y={Math.min(y1, y2)}
                      width={Math.max(2, Math.abs(x2 - x1))}
                      height={Math.max(2, Math.abs(y2 - y1))}
                      fill="#38bdf8"
                      fillOpacity="0.12"
                      stroke="#38bdf8"
                      strokeWidth="1.3"
                      strokeDasharray="4 3"
                    />
                  );
                }
                return null;
              })()
            )}
          </g>

          {/* Current Price Dotted Reference Line + Right-Axis Colored Pill */}
          {showCurrentPriceLine && (
            <g className={styles.currentPrice}>
              <line
                x1={left}
                x2={right}
                y1={latestCloseY}
                y2={latestCloseY}
                stroke={trendColor}
                strokeWidth="1"
                strokeDasharray="2 3"
                opacity="0.7"
              />
              <rect
                x={right + 3}
                y={latestCloseY - 9}
                width={axisWidth - 6}
                height={18}
                rx={4}
                fill={trendColor}
              />
              <text
                x={right + axisWidth / 2}
                y={latestCloseY + 3.5}
                textAnchor="middle"
                style={{ fill: "#041d15", fontWeight: 700, fontSize: "10px" }}
              >
                {formatAxisTick(latest.close, false, tHigh - tLow)}
              </text>
            </g>
          )}

          {/* Volume Sub-Pane */}
          {showVolume && (
            <g>
              <line
                x1={left}
                x2={right}
                y1={vTop}
                y2={vTop}
                className={styles.grid}
              />
              <text x={right + 8} y={vTop + 11} textAnchor="start">
                {formatVolume(maxVolume)}
              </text>
              {series.map((p, i) => {
                if (p.volume == null) return null;
                const vColor =
                  p.open != null && p.close < p.open
                    ? "var(--negative-ink)"
                    : "var(--accent-mark)";
                const h = (p.volume / maxVolume) * (vBottom - vTop);
                return (
                  <rect
                    key={p.date}
                    x={x(i) - bodyWidth / 2}
                    width={bodyWidth}
                    y={vBottom - h}
                    height={Math.max(1, h)}
                    fill={vColor}
                    opacity="0.42"
                  />
                );
              })}
            </g>
          )}

          {/* RSI (14) Sub-Pane */}
          {showRsi && (
            <g>
              <line
                x1={left}
                x2={right}
                y1={rsiTop}
                y2={rsiTop}
                className={styles.paneDivider}
              />
              <rect
                x={left}
                y={rsiY(70)}
                width={plotWidth}
                height={rsiY(30) - rsiY(70)}
                fill="#38bdf8"
                opacity="0.05"
              />
              <line
                x1={left}
                x2={right}
                y1={rsiY(70)}
                y2={rsiY(70)}
                className={styles.grid}
              />
              <line
                x1={left}
                x2={right}
                y1={rsiY(30)}
                y2={rsiY(30)}
                className={styles.grid}
              />
              <text x={right + 8} y={rsiY(70) + 3} textAnchor="start">
                70
              </text>
              <text x={right + 8} y={rsiY(30) + 3} textAnchor="start">
                30
              </text>
              <text
                x={left + 4}
                y={rsiTop + 11}
                textAnchor="start"
                style={{ fill: "#38bdf8", fontWeight: 600, fontSize: "10px" }}
              >
                RSI(14){" "}
                {computed.rsi[currentGlobalIdx] != null
                  ? computed.rsi[currentGlobalIdx]!.toFixed(1)
                  : "—"}
              </text>
              <path
                d={buildPath((i) => {
                  const v = computed.rsi[startIdx + i];
                  return v != null ? rsiY(v) : null;
                })}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* MACD (12, 26, 9) Sub-Pane */}
          {showMacd && (
            <g>
              <line
                x1={left}
                x2={right}
                y1={macdTop}
                y2={macdTop}
                className={styles.paneDivider}
              />
              <line
                x1={left}
                x2={right}
                y1={macdY(0)}
                y2={macdY(0)}
                className={styles.grid}
              />
              <text x={right + 8} y={macdY(0) + 3} textAnchor="start">
                0
              </text>
              <text
                x={left + 4}
                y={macdTop + 11}
                textAnchor="start"
                style={{ fill: "var(--muted)", fontWeight: 600, fontSize: "10px" }}
              >
                MACD{" "}
                {computed.macd.macd[currentGlobalIdx] != null
                  ? computed.macd.macd[currentGlobalIdx]!.toFixed(2)
                  : "—"}{" "}
                · Sig{" "}
                {computed.macd.signal[currentGlobalIdx] != null
                  ? computed.macd.signal[currentGlobalIdx]!.toFixed(2)
                  : "—"}
              </text>
              {series.map((p, i) => {
                const h = computed.macd.hist[startIdx + i];
                if (h == null) return null;
                const y0 = macdY(0),
                  yh = macdY(h);
                return (
                  <rect
                    key={p.date}
                    x={x(i) - bodyWidth / 2}
                    width={bodyWidth}
                    y={Math.min(y0, yh)}
                    height={Math.max(1, Math.abs(yh - y0))}
                    fill={h >= 0 ? "var(--accent-mark)" : "var(--negative-ink)"}
                    opacity="0.45"
                  />
                );
              })}
              <path
                d={buildPath((i) => {
                  const v = computed.macd.macd[startIdx + i];
                  return v != null ? macdY(v) : null;
                })}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.45"
              />
              <path
                d={buildPath((i) => {
                  const v = computed.macd.signal[startIdx + i];
                  return v != null ? macdY(v) : null;
                })}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="1.35"
              />
            </g>
          )}

          {/* Full-Area 2D Interactive Crosshair */}
          {isInspecting && (
            <g className={styles.crosshair}>
              <line
                x1={x(activeIdx)}
                x2={x(activeIdx)}
                y1={top}
                y2={totalPlotBottom}
              />
              <line x1={left} x2={right} y1={crossY} y2={crossY} />
              <circle cx={x(activeIdx)} cy={closeY(activeIdx)} r={3.8} />
              {/* Right-axis live crosshair price pill */}
              {crossLabel && (
                <g>
                  <rect
                    x={right + 3}
                    y={crossY - 9}
                    width={axisWidth - 6}
                    height={18}
                    rx={4}
                    fill="var(--fg)"
                  />
                  <text
                    x={right + axisWidth / 2}
                    y={crossY + 3.5}
                    textAnchor="middle"
                    style={{
                      fill: "var(--canvas)",
                      fontWeight: 700,
                      fontSize: "10px",
                    }}
                  >
                    {crossLabel}
                  </text>
                </g>
              )}
              {/* Bottom-axis live date pill */}
              <g>
                <rect
                  x={Math.max(
                    left,
                    Math.min(right - 74, x(activeIdx) - 37),
                  )}
                  y={totalPlotBottom + 6}
                  width={74}
                  height={18}
                  rx={4}
                  fill="var(--fg)"
                />
                <text
                  x={Math.max(
                    left + 37,
                    Math.min(right - 37, x(activeIdx)),
                  )}
                  y={totalPlotBottom + 18.5}
                  textAnchor="middle"
                  style={{
                    fill: "var(--canvas)",
                    fontWeight: 650,
                    fontSize: "10px",
                  }}
                >
                  {current.date}
                </text>
              </g>
            </g>
          )}

          {/* X-Axis Date Labels */}
          {xTickIndices.map((idx, pos) => {
            const anchor =
              pos === 0
                ? "start"
                : pos === xTickIndices.length - 1
                  ? "end"
                  : "middle";
            const tx =
              pos === 0
                ? left
                : pos === xTickIndices.length - 1
                  ? right
                  : x(idx);
            if (isInspecting) {
              const center = Math.max(left + 37, Math.min(right - 37, x(activeIdx)));
              const start = anchor === "start" ? tx : tx - (anchor === "end" ? 74 : 30);
              const end = anchor === "end" ? tx : tx + (anchor === "start" ? 74 : 30);
              if (start < center + 42 && end > center - 42) return null;
            }
            const label =
              pos === 0 || pos === xTickIndices.length - 1
                ? series[idx].date
                : shortDate(series[idx].date);
            return (
              <text
                key={series[idx].date}
                x={tx}
                y={height - 6}
                textAnchor={anchor}
              >
                {label}
              </text>
            );
          })}
        </svg>
      </div>

      {/* Bottom Timeframe Bar (Wealthsimple-style clean range selector) */}
      <div className={styles.bottomBar}>
        <div className={styles.group} role="group" aria-label="Chart period">
          {(compact ? compactPeriods : periods).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={!isCustomViewport && period === p}
              onClick={() => {
                setPeriod(p);
                setViewRange(null);
                setPinnedDate(null);
              }}
            >
              {p}
            </button>
          ))}
        </div>
        {!compact && (
          <small className={styles.gestureHint}>
            Drag or two-finger swipe to pan · Pinch or +/− to zoom
          </small>
        )}
      </div>

      <small className={styles.source}>
        {history.failed ? "Showing cached observations · " : ""}Daily
        observations through {latest.date} ·{" "}
        {Date.now() - Date.parse(latest.date + "T21:00:00Z") > 4 * 86400000 &&
          <strong>Delayed data · </strong>}
        Latest source ·{" "}
        <a href={latest.source} target="_blank" rel="noreferrer">
          {latest.source.includes("kaggle.com")
            ? "Gabriele Raspani / Kaggle"
            : latest.source.includes("finance.yahoo.com") ? "Yahoo Finance" : "Nasdaq"}
        </a>
        {latest.source.includes("kaggle.com") && (
          <>
            {" "}
            ·{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
          </>
        )}
        {comparing && comparison.rows.at(-1)?.source && (
          <>
            {" "}
            ·{" "}
            <a
              href={comparison.rows.at(-1)!.source}
              target="_blank"
              rel="noreferrer"
            >
              {defaultPeer} source
            </a>
          </>
        )}
      </small>
    </section>
  );
}
export default PriceChart;
