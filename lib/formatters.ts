/**
 * Shared financial & market display formatters (R8-04 / R8-07 deduplication).
 */

export function formatCompactUsd(
  v: number | null | undefined,
  fallback = "Suppressed",
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return fallback;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
}

export function formatPct(
  v: number | null | undefined,
  digits = 1,
  fallback = "—",
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return fallback;
  return `${(v * 100).toFixed(digits)}%`;
}

export function formatPerShare(
  v: number | null | undefined,
  fallback = "Suppressed",
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return fallback;
  return `$${v.toFixed(2)}`;
}

export function formatCurrencyPrice(value: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatSignedPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

export function formatVolumeCompact(volume: number): string {
  if (volume >= 1e9) return `${(volume / 1e9).toFixed(1)}B`;
  if (volume >= 1e6) return `${(volume / 1e6).toFixed(1)}M`;
  if (volume >= 1e3) return `${(volume / 1e3).toFixed(1)}K`;
  return String(Math.round(volume));
}
