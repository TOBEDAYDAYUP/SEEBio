"use client";
import { useState } from "react";
import type { Coverage } from "../lib/coverage-types";
import { Table } from "./Records";
import { stockLink } from "./StockDesk";

function statusClass(status: string) {
  if (/RECRUITING|ACTIVE/i.test(status) && !/NOT_RECRUITING/i.test(status))
    return "badge badge-up";
  return "badge badge-neutral";
}
function formatLabel(value: string) {
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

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
    const c = data.companies.find((x) => x.id === id);
    if (!c) return <span className="ticker-tag">{id.toUpperCase()}</span>;
    return (
      <a className="ticker-tag" href={stockLink(c, tab)}>
        {c.ticker}
      </a>
    );
  };
  const matches = (...s: string[]) => s.join(" ").toLowerCase().includes(text);
  let heads: string[], rows: React.ReactNode[][];
  if (view === "drugs") {
    heads = ["Product", "Listing", "FDA applicant", "Source"];
    rows = data.companies.flatMap((c) =>
      c.drugs
        .filter((p) => matches(p.name, c.ticker, c.name, p.applicant))
        .map((p) => [
          <strong>{p.name}</strong>,
          companyLink(c.id, "products"),
          p.applicant,
          <a href={p.source} target="_blank" rel="noreferrer">
            Drugs@FDA ↗
          </a>,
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
        <strong>{name}</strong>,
        <span className="chips">
          {[...s.ids].slice(0, 8).map((id) => (
            <span key={id}>{companyLink(id, "pipeline")}</span>
          ))}
          {s.ids.size > 8 && (
            <small className="muted">+{s.ids.size - 8} more</small>
          )}
        </span>,
        s.n,
      ]);
  } else {
    heads = [
      "Study",
      "Listing",
      "Conditions",
      view === "catalysts"
        ? "Primary completion"
        : "Registry update",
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
        <div>
          <a href={t.source} target="_blank" rel="noreferrer">
            {t.title}
          </a>
          <small className="subline">
            {t.id} · {formatLabel(t.phase || "NA")}
          </small>
        </div>,
        companyLink(t.ticker, "pipeline"),
        t.conditions.slice(0, 3).join(", ") || "Unspecified",
        view === "catalysts" ? (
          <span className="badge badge-accent">{t.completion} · Est.</span>
        ) : (
          t.date
        ),
        <span className={statusClass(t.status)}>{formatLabel(t.status)}</span>,
      ]);
  }
  const last = Math.max(0, Math.ceil(rows.length / 30) - 1),
    p = Math.min(page, last);
  return (
    <>
      <div className="toolbar">
        <input
          style={{ minWidth: "240px", flex: "1 1 260px", maxWidth: "420px" }}
          aria-label="Search records"
          placeholder="Search drug, trial NCT ID, condition, or ticker"
          value={q}
          onChange={(e) => {
            set(e.target.value);
            setPage(0);
          }}
        />
        <small>{rows.length.toLocaleString("en-US")} records</small>
      </div>
      {view === "catalysts" && (
        <p className="muted" style={{ marginBottom: "14px", fontSize: "13px" }}>
          Estimated primary completion dates come from ClinicalTrials.gov. Results publication dates are tracked separately.
        </p>
      )}
      <Table heads={heads} rows={rows.slice(p * 30, p * 30 + 30)} />
      <div className="toolbar">
        <button disabled={!p} onClick={() => setPage(p - 1)}>
          Previous
        </button>
        <small>
          Page {p + 1} of {last + 1}
        </small>
        <button disabled={p >= last} onClick={() => setPage(p + 1)}>
          Next
        </button>
      </div>
    </>
  );
}
