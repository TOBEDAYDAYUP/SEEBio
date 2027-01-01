"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchJsonWithPolicy, type RequestStatus } from "../lib/api-fetch";

export type UseApiResourceResult<T> = {
  status: RequestStatus;
  data: T | null;
  error: string | null;
  httpStatus: number | null;
  lastUpdatedAt: string | null;
  sourceFreshness: string | null;
  dataVersion: string | null;
  retry: () => void;
};

/**
 * React hook with AbortController race protection so switching companies/tabs
 * never allows a slower previous response to overwrite newer state (R8-08).
 */
export function useApiResource<T>(
  url: string | null,
  opts: { timeoutMs?: number; maxRetries?: number } = {},
): UseApiResourceResult<T> {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<Omit<UseApiResourceResult<T>, "retry">>({
    status: url ? "LOADING" : "IDLE",
    data: null,
    error: null,
    httpStatus: null,
    lastUpdatedAt: null,
    sourceFreshness: null,
    dataVersion: null,
  });

  const retry = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!url) {
      setState({
        status: "IDLE",
        data: null,
        error: null,
        httpStatus: null,
        lastUpdatedAt: null,
        sourceFreshness: null,
        dataVersion: null,
      });
      return;
    }
    const ctrl = new AbortController();
    setState((prev) => ({
      ...prev,
      status: "LOADING",
      data: null,
      error: null,
    }));
    fetchJsonWithPolicy<T>(url, {
      signal: ctrl.signal,
      timeoutMs: opts.timeoutMs ?? 12_000,
      maxRetries: opts.maxRetries ?? 1,
      dedupe: false,
    })
      .then((res) => {
        if (ctrl.signal.aborted) return;
        setState({
          status: res.status,
          data: res.data,
          error: res.error,
          httpStatus: res.httpStatus,
          lastUpdatedAt: res.lastUpdatedAt,
          sourceFreshness: res.sourceFreshness,
          dataVersion: res.dataVersion,
        });
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setState({
          status: "ERROR",
          data: null,
          error: err instanceof Error ? err.message : "Network error",
          httpStatus: null,
          lastUpdatedAt: null,
          sourceFreshness: null,
          dataVersion: null,
        });
      });
    return () => ctrl.abort();
  }, [url, nonce, opts.timeoutMs, opts.maxRetries]);

  return { ...state, retry };
}
