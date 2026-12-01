"use client";
import { createContext, useContext, useMemo } from "react";
import type { ResearchSnapshot } from "../lib/research";
function indexSnapshot(snapshot: ResearchSnapshot) {
  const { companies, drugs, diseases, trials, catalysts, programs } = snapshot;
  const entries = [
    ...companies.map((x) => ({
      v: "companies",
      id: x.id,
      n: x.name,
      sub: x.ticker,
    })),
    ...drugs.map((x) => ({ v: "drugs", id: x.id, n: x.name, sub: x.modality })),
    ...diseases.map((x) => ({
      v: "diseases",
      id: x.id,
      n: x.name,
      sub: x.area,
    })),
    ...trials.map((x) => ({ v: "trials", id: x.id, n: x.title, sub: x.id })),
    ...catalysts.map((x) => ({
      v: "catalysts",
      id: x.id,
      n: x.title,
      sub: x.date,
    })),
  ];
  return {
    ...snapshot,
    entries,
    year: snapshot.provenance.baselineYear,
    company: (id: string) => companies.find((x) => x.id === id)!,
    drug: (id: string) => drugs.find((x) => x.id === id)!,
    disease: (id: string) => diseases.find((x) => x.id === id)!,
    program: (id: string) => programs.find((x) => x.id === id)!,
  };
}
const Context = createContext<ReturnType<typeof indexSnapshot> | null>(null);
export function Catalog({
  snapshot,
  children,
}: {
  snapshot: ResearchSnapshot;
  children: React.ReactNode;
}) {
  const data = useMemo(() => indexSnapshot(snapshot), [snapshot]);
  return <Context.Provider value={data}>{children}</Context.Provider>;
}
export function useCatalog() {
  const context = useContext(Context);
  if (!context) throw new Error("Research catalog is unavailable.");
  return context;
}
