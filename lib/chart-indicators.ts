import type { ClosePoint } from "./coverage-types";

export const CHART_PERIODS = ["5D", "1M", "3M", "6M", "YTD", "1Y", "2Y", "Max"] as const;
export const COMPACT_CHART_PERIODS = ["1M", "3M", "6M", "1Y", "Max"] as const;
export type ChartPeriod = (typeof CHART_PERIODS)[number];

export type CandlePoint = ClosePoint & { open: number; high: number; low: number };

export function price(value: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: value < 1 ? 4 : 2,
  }).format(value);
}

export function move(points: ClosePoint[]): number | null {
  const previous = points.at(-2);
  const latest = points.at(-1);
  return previous && latest && previous.close > 0
    ? (latest.close / previous.close - 1) * 100
    : null;
}

export function percent(value: number | null): string {
  return value === null ? "—" : (value > 0 ? "+" : "") + value.toFixed(2) + "%";
}

export function isCandle(p: ClosePoint): p is CandlePoint {
  return p.open != null && p.high != null && p.low != null;
}

export function niceTicks(low: number, high: number, count = 5): number[] {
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

export function shortDate(date: string): string {
  return date.slice(0, 7);
}

export function periodBounds(rows: ClosePoint[], period: ChartPeriod): [number, number] {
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

export function computeSma(values: number[], window: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    if (i >= window - 1) out[i] = sum / window;
  }
  return out;
}

export function computeEma(values: number[], period: number): (number | null)[] {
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

export function computeRsi(values: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let avgGain = 0;
  let avgLoss = 0;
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

export function computeMacd(values: number[]) {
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

export const formatVolume = (volume: number): string =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(volume);

export function formatAxisTick(value: number, comparing: boolean, span: number): string {
  if (comparing) {
    return value.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%";
  }
  if (Math.abs(value) >= 10000) {
    return new Intl.NumberFormat("en-US", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  }
  return value.toLocaleString("en-US", {
    maximumFractionDigits: span < 5 || value < 2 ? 2 : 2,
    minimumFractionDigits: span < 20 ? 2 : 0,
  });
}
