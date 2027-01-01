/**
 * Unified data-fetching policy & React hook (R8-08).
 * Guarantees AbortController cancellation, timeout, bounded retries (never infinite),
 * in-flight deduplication, and explicit IDLE/LOADING/SUCCESS/EMPTY/PARTIAL/STALE/ERROR states.
 */

export type RequestStatus =
  | "IDLE"
  | "LOADING"
  | "SUCCESS"
  | "EMPTY"
  | "PARTIAL"
  | "STALE"
  | "ERROR";

export type FetchPolicyOptions = {
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  dedupe?: boolean;
};

export type ApiFetchResult<T> = {
  status: Exclude<RequestStatus, "IDLE" | "LOADING">;
  data: T | null;
  error: string | null;
  httpStatus: number | null;
  lastUpdatedAt: string | null;
  sourceFreshness: string | null;
  dataVersion: string | null;
};

const _inFlight = new Map<string, Promise<ApiFetchResult<unknown>>>();
const RETRYABLE_HTTP = new Set([502, 503, 504]);

function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === "AbortError" || err.message.includes("aborted"));
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function combineSignals(parent: AbortSignal | undefined, timeoutMs: number): { signal: AbortSignal; cleanup: () => void } {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);
  const onParent = () => ctrl.abort(parent?.reason);
  if (parent) {
    if (parent.aborted) ctrl.abort(parent.reason);
    else parent.addEventListener("abort", onParent, { once: true });
  }
  return {
    signal: ctrl.signal,
    cleanup: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", onParent);
    },
  };
}

export async function fetchJsonWithPolicy<T>(
  url: string,
  opts: FetchPolicyOptions = {},
): Promise<ApiFetchResult<T>> {
  const timeoutMs = opts.timeoutMs ?? 12_000;
  const maxRetries = Math.min(2, Math.max(0, opts.maxRetries ?? 1));
  const retryDelayMs = opts.retryDelayMs ?? 300;
  const useDedupe = opts.dedupe !== false && !opts.signal;

  if (useDedupe && _inFlight.has(url)) {
    return _inFlight.get(url) as Promise<ApiFetchResult<T>>;
  }

  const run = async (): Promise<ApiFetchResult<T>> => {
    let lastError = "Request failed";
    let lastStatus: number | null = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (opts.signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const { signal, cleanup } = combineSignals(opts.signal, timeoutMs);
      try {
        const res = await fetch(url, { signal });
        lastStatus = res.status;
        if (!res.ok) {
          lastError = `HTTP ${res.status} loading ${url}`;
          if (RETRYABLE_HTTP.has(res.status) && attempt < maxRetries) {
            await sleep(retryDelayMs * (attempt + 1), opts.signal);
            continue;
          }
          return {
            status: "ERROR",
            data: null,
            error: lastError,
            httpStatus: res.status,
            lastUpdatedAt: null,
            sourceFreshness: null,
            dataVersion: res.headers.get("x-data-version"),
          };
        }
        const json = (await res.json()) as T;
        const asOf =
          json && typeof json === "object" && "asOf" in (json as Record<string, unknown>)
            ? String((json as Record<string, unknown>).asOf ?? "") || null
            : null;
        const dataArr =
          json && typeof json === "object" && "data" in (json as Record<string, unknown>)
            ? (json as Record<string, unknown>).data
            : undefined;
        const isEmpty = Array.isArray(dataArr) && dataArr.length === 0;
        return {
          status: isEmpty ? "EMPTY" : "SUCCESS",
          data: json,
          error: null,
          httpStatus: res.status,
          lastUpdatedAt: new Date().toISOString(),
          sourceFreshness: asOf,
          dataVersion: res.headers.get("x-data-version"),
        };
      } catch (err) {
        if (opts.signal?.aborted) throw err;
        lastError = isAbortError(err)
          ? `Request timed out after ${timeoutMs}ms`
          : err instanceof Error
            ? err.message
            : "Network error";
        if (attempt < maxRetries) {
          await sleep(retryDelayMs * (attempt + 1), opts.signal);
          continue;
        }
      } finally {
        cleanup();
      }
    }
    return {
      status: "ERROR",
      data: null,
      error: lastError,
      httpStatus: lastStatus,
      lastUpdatedAt: null,
      sourceFreshness: null,
      dataVersion: null,
    };
  };

  const p = run();
  if (useDedupe) {
    _inFlight.set(url, p as Promise<ApiFetchResult<unknown>>);
    p.finally(() => _inFlight.delete(url));
  }
  return p;
}
