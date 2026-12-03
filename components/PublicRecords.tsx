"use client";
import { useState } from "react";
import type { Coverage } from "../lib/coverage-types";
import { Table } from "./Records";
import { stockLink } from "./StockDesk";

export function PublicRecords({
  data,
  view,
}: {
  data: Coverage;
  view: string;
}) {
  const [q, set] = useState(""),
    [page, setPage] = useState(0);
  const text = q.trim().toLowerCase();
  const companyLink = (id: string, tab: string) => {
    const c = data.companies.find((x) => x.id === id)!;
    return <a href={stockLink(c, tab)}>{c.ticker}</a>;
  };
  const matches = (...s: string[]) => s.join(" ").toLowerCase().includes(text);
  let heads: string[], rows: React.ReactNode[][];
  if (view === "drugs") {
    heads = ["Product", "Listing", "FDA applicant", "Application"];
    rows = data.companies.flatMap((c) =>
      c.drugs
        .filter((p) => matches(p.name, c.ticker, c.name, p.applicant))
        .map((p) => [
          p.name,
          companyLink(c.id, "products"),
          p.applicant,
          <a href={p.source}>Drugs@FDA record</a>,
        ]),
    );
  } else if (view === "diseases") {
    heads = ["Registered condition", "Linked stocks", "Studies"];
    const conditions = new Map<string, { ids: Set<string>; n: number }>();
    for (const t of data.trials)
      for (const name of new Set(t.conditions)) {
        const item = conditions.get(name) || { ids: new Set<string>(), n: 0 };
        item.ids.add(t.ticker);
        item.n++;
        conditions.set(name, item);
      }
    rows = [...conditions]
      .filter(([name, s]) => matches(name, ...s.ids))
      .sort((a, b) => b[1].n - a[1].n)
      .map(([name, s]) => [
        name,
        <span>
          {[...s.ids].map((id) => (
            <span key={id}>{companyLink(id, "pipeline")} </span>
          ))}
        </span>,
        s.n,
      ]);
  } else {
    heads = [
      "Study",
      "Listing",
      "Conditions",
      view === "catalysts"
        ? "Registered primary completion"
        : "Latest registry update",
      "Status",
    ];
    rows = data.trials
      .filter(
        (t) =>
          matches(
            t.id,
            t.title,
            t.ticker,
            ...t.conditions,
            ...t.interventions,
          ) &&
          (view !== "catalysts" ||
            (t.certainty === "ESTIMATED" &&
              t.completion &&
              t.completion >= data.asOf)),
      )
      .sort((a, b) =>
        view === "catalysts"
          ? (a.completion || "").localeCompare(b.completion || "")
          : b.date.localeCompare(a.date),
      )
      .map((t) => [
        <a href={t.source}>{t.title}</a>,
        companyLink(t.ticker, "pipeline"),
        t.conditions.join(", "),
        view === "catalysts" ? t.completion + " · Estimated" : t.date,
        t.status.replaceAll("_", " "),
      ]);
  }
  const last = Math.max(0, Math.ceil(rows.length / 30) - 1),
    p = Math.min(page, last);
  return (
    <>
      <div className="toolbar">
        <input
          aria-label="Search records"
          placeholder="Search records or ticker"
          value={q}
          onChange={(e) => {
            set(e.target.value);
            setPage(0);
          }}
        />
        <small>{rows.length.toLocaleString()} records</small>
      </div>
      {view === "catalysts" && (
        <p className="muted">
          Expected primary completion dates come from the registry. Results
          publication dates are tracked separately when available.
        </p>
      )}
      <Table heads={heads} rows={rows.slice(p * 30, p * 30 + 30)} />
      <div className="toolbar">
        <button disabled={!p} onClick={() => setPage(p - 1)}>
          Previous
        </button>
        <small>
          {p + 1} / {last + 1}
        </small>
        <button disabled={p >= last} onClick={() => setPage(p + 1)}>
          Next
        </button>
      </div>
    </>
  );
}
