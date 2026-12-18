"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { useUser } from "@clerk/nextjs";
import {
  keys,
  prefs,
  valid,
  merge,
  type Snapshot,
} from "../lib/workspace-state";

import { researchAccess } from "../lib/plan";
export const BillingEnabled = createContext(false);
export const DeepSimulation = createContext(true);
const guest = {
  getItem: (key: string) => localStorage.getItem(key),
  setItem: (key: string, value: string) => localStorage.setItem(key, value),
  removeItem: (key: string) => localStorage.removeItem(key),
};
const StorageContext = createContext(guest);
export const useWorkspaceStorage = () => useContext(StorageContext);
export const SyncStatus = createContext("Saved on this device");
function read(prefix: string): Snapshot {
  const entries = Object.entries(keys).map(([name, key]) => [
    name,
    JSON.parse(
      localStorage.getItem(prefix + key) ??
        (name === "watchlist" ? "[]" : "{}"),
    ),
  ]);
  const preferences = Object.fromEntries(
    Object.entries(prefs).flatMap(([name, key]) => {
      const v = localStorage.getItem(prefix + key);
      return v === null ? [] : [[name, v]];
    }),
  );
  const state = { ...Object.fromEntries(entries), preferences };
  if (!valid(state)) throw Error("Invalid workspace");
  return state;
}
function save(prefix: string, state: Snapshot) {
  if (!valid(state)) throw Error("Invalid snapshot");
  for (const [name, key] of Object.entries(keys))
    localStorage.setItem(
      prefix + key,
      JSON.stringify(state[name as keyof Snapshot]),
    );
  for (const [name, key] of Object.entries(prefs)) {
    const v = state.preferences[name];
    if (typeof v === "string") localStorage.setItem(prefix + key, v);
    else localStorage.removeItem(prefix + key);
  }
}
export function WorkspaceSync({ children }: { children: ReactNode }) {
  const billing = useContext(BillingEnabled);
  const { isLoaded, user } = useUser();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (isLoaded) return;
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, [isLoaded]);
  if (!isLoaded) return slow ? <><p role="status">Account connection delayed. Guest mode only.</p>{children}</> : <p role="status">Opening workspace…</p>;
  const canRun = researchAccess(
    billing,
    user?.publicMetadata.plan,
  ).deepSimulation;
  return (
    <DeepSimulation.Provider value={canRun}>
      {user ? (
        <Account key={user.id} id={user.id}>
          {children}
        </Account>
      ) : (
        <>{children}</>
      )}
    </DeepSimulation.Provider>
  );
}
function Account({ id, children }: { id: string; children: ReactNode }) {
  const [store, setStore] = useState<typeof guest>();
  const [status, setStatus] = useState("Opening workspace…");
  useEffect(() => {
    const prefix = "seebio:" + id + ":";
    const headers = {
      "x-workspace-owner": id,
      "Content-Type": "application/json",
    };
    const endpoint = "/api/user/state";
    const dirty = prefix + "pending",
      version = prefix + "revision";
    let revision = 0,
      active = true,
      online = false,
      busy = false,
      changes = 0;
    let valuationSync = false;
    const savedStatus = () =>
      valuationSync
        ? "Cloud synced"
        : "Cloud synced · custom valuations on device only";
    let timer: ReturnType<typeof setTimeout>;
    function paused(conflict = false) {
      online = false;
      setStatus(
        conflict
          ? "Sync conflict. Export a backup before resolving changes."
          : "Device only · cloud sync unavailable",
      );
    }
    async function flush() {
      if (!online || busy || !active || !localStorage.getItem(dirty)) return;
      busy = true;
      const start = changes;
      try {
        const state = read(prefix);
        if (!valuationSync) state.valuation_overrides = {};
        const body = JSON.stringify({ state, revision });
        const res = await fetch(endpoint, {
          method: "PUT",
          headers,
          body,
          keepalive: body.length < 50000,
        });
        if (!res.ok) return paused(res.status === 409);
        revision = (await res.json()).revision;
        localStorage.setItem(version, String(revision));
        if (start === changes) {
          localStorage.removeItem(dirty);
          setStatus(savedStatus());
        } else if (active) schedule();
      } catch {
        paused();
      } finally {
        busy = false;
      }
    }
    function schedule() {
      changes++;
      localStorage.setItem(dirty, "1");
      if (!online) return;
      setStatus("Saving…");
      clearTimeout(timer);
      timer = setTimeout(flush, 800);
    }
    async function open() {
      try {
        const res = await fetch(endpoint, {
          headers,
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw Error();
        const result = await res.json();
        if (!active) return;
        revision = result.revision;
        const prior = localStorage.getItem(version);
        const pending = localStorage.getItem(dirty);
        if (pending && Number(prior) !== revision) return paused(true);
        valuationSync = result.valuationSync === true;
        online = true;
        setStatus(savedStatus());
        if (!pending) {
          let state: Snapshot = result.state ?? read(prefix);
          const localValues = read(prefix).valuation_overrides;
          if (!valuationSync) state.valuation_overrides = localValues;
          const upgrading =
            valuationSync &&
            localStorage.getItem(prefix + "local-values") === "1";
          if (upgrading)
            state.valuation_overrides = {
              ...localValues,
              ...state.valuation_overrides,
            };
          let imported = false;
          if (
            prior === null &&
            !localStorage.getItem("seebio-import-decided")
          ) {
            const local = read("");
            const populated = Object.values(keys).some(
              (k) => localStorage.getItem(k) !== null,
            );
            if (
              !populated ||
              window.confirm(
                "Merge this browser’s guest data, including holdings, into your signed-in account? Existing cloud entries take priority.",
              )
            ) {
              state = merge(local, state);
              imported = true;
            }
            localStorage.setItem("seebio-import-decided", "1");
          }
          save(prefix, state);
          localStorage.setItem(version, String(revision));
          if (!valuationSync)
            localStorage.setItem(prefix + "local-values", "1");
          else localStorage.removeItem(prefix + "local-values");
          if (!revision || imported || upgrading) schedule();
        } else schedule();
      } catch {
        if (active) paused();
      } finally {
        if (active)
          setStore({
            getItem: (key) => localStorage.getItem(prefix + key),
            setItem(key, value) {
              localStorage.setItem(prefix + key, value);
              schedule();
            },
            removeItem(key) {
              localStorage.removeItem(prefix + key);
              schedule();
            },
          });
      }
    }
    void open();
    const send = () => void flush();
    window.addEventListener("pagehide", send);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", send);
      active = false;
    };
  }, [id]);
  if (!store) return <p role="status">{status}</p>;
  return (
    <SyncStatus.Provider value={status}>
      <StorageContext.Provider value={store}>
        {children}
      </StorageContext.Provider>
    </SyncStatus.Provider>
  );
}
