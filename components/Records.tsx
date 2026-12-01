"use client";
import { useCatalog } from "./Catalog";
import { useState } from "react";
import { score, forecast, type Program } from "../lib/research";
import Icon from "./Icon";
import { ClinicalEvidence, AssetHistory } from "./ClinicalEvidence";
import { FiltersPanel, defaults, qualifies, issuerInfo } from "./Screens";
import { protectionRecords } from "../lib/financials";
export const url = (view: string, id?: string) =>
  "/workspace?" + new URLSearchParams(id ? { view, id } : { view });

export const fmt = (n: number) =>
  Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(n);
export function A({
  v,
  id,
  children,
}: {
  v: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <a className="recordlink" href={url(v, id)}>
      {children}
    </a>
  );
}
export function Relations({ p }: { p: Program }) {
  const { drug, company, disease } = useCatalog();
  const a = drug(p.drugId),
    c = company(a.companyId);
  return (
    <div className="relation">
      <A v="companies" id={c.id}>
        {c.ticker}
      </A>{" "}
      ·{" "}
      <A v="drugs" id={a.id}>
        {a.name}
      </A>{" "}
      ·{" "}
      <A v="diseases" id={p.diseaseId}>
        {disease(p.diseaseId).name}
      </A>
    </div>
  );
}
export function Table({
  heads,
  rows,
}: {
  heads: string[];
  rows: React.ReactNode[][];
}) {
  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && (
        <p className="empty">No records match this selection.</p>
      )}
    </div>
  );
}
export function Dir({ view, ids }: { view: string; ids?: string[] }) {
  const catalog = useCatalog();
  const {
    companies,
    trials,
    program,
    drug,
    disease,
    company,
    diseases,
    drugs,
    programs,
    catalysts,
  } = useCatalog();
  const [q, setQ] = useState(""),
    [area, setArea] = useState("All areas"),
    [sort, setSort] = useState("Company name"),
    [cards, setCards] = useState(false),
    [extra, setExtra] = useState(false),
    [minCap, setMin] = useState(0),
    [minScore, setScore] = useState(0);
  const [filters, setFilters] = useState(defaults);
  const match = (...terms: (string | number)[]) =>
    terms.join(" ").toLowerCase().includes(q.toLowerCase());
  const cf = companies
    .filter(
      (c) =>
        (!ids || ids.includes(c.id)) &&
        (area === "All areas" || c.area === area) &&
        match(c.name, c.ticker, c.area) &&
        c.cap >= minCap &&
        score(c) >= minScore &&
        qualifies(c, filters, catalog),
    )
    .sort((a, b) =>
      sort === "Market cap"
        ? b.cap - a.cap
        : sort === "Fundamental score"
          ? score(b) - score(a)
          : a.name.localeCompare(b.name),
    );
  const isCompany = ["companies", "screener", "watchlist"].includes(view);
  const tf = trials.filter((t) => {
    const p = program(t.programId),
      a = drug(p.drugId),
      d = disease(p.diseaseId),
      c = company(a.companyId);
    return (
      match(
        t.id,
        t.title,
        t.status,
        a.name,
        d.name,
        c.name,
        c.ticker,
        d.area,
        p.stage,
        "United States",
      ) &&
      (area === "All areas" || d.area === area)
    );
  });
  return (
    <>
      <div className="toolbar">
        <label className="fieldsearch">
          <Icon name="search" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search records…"
            aria-label="Search records"
          />
        </label>
        <select
          aria-label="Therapeutic area"
          value={area}
          onChange={(e) => setArea(e.target.value)}
        >
          {["All areas", ...new Set(diseases.map((d) => d.area))].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        {isCompany && (
          <>
            <select
              aria-label="Sort companies"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              {["Company name", "Market cap", "Fundamental score"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button onClick={() => setCards(!cards)}>
              {cards ? "Table view" : "Card view"}
            </button>
            <button onClick={() => setExtra(!extra)}>
              {extra ? "Fewer columns" : "More columns"}
            </button>
          </>
        )}
      </div>
      {isCompany && (
        <FiltersPanel
          value={filters}
          change={setFilters}
          screen={{ filters, area, sort, q, cap: minCap, score: minScore }}
          restore={(s) => {
            setFilters(s.filters);
            setArea(s.area);
            setSort(s.sort);
            setQ(s.q);
            setMin(s.cap);
            setScore(s.score);
          }}
        />
      )}
      {isCompany && (
        <div className="panel toolbar">
          <label>
            Minimum market cap ($B){" "}
            <input
              type="number"
              min="0"
              value={minCap}
              onChange={(e) => setMin(+e.target.value)}
            />
          </label>
          <label>
            Minimum score{" "}
            <input
              type="number"
              min="0"
              max="100"
              value={minScore}
              onChange={(e) => setScore(+e.target.value)}
            />
          </label>
        </div>
      )}
      {isCompany &&
        (cards ? (
          <div className="cardgrid">
            {cf.map((c) => (
              <a className="panel" key={c.id} href={url("companies", c.id)}>
                <span className="eyebrow">{c.ticker}</span>
                <h3>{c.name}</h3>
                <p>{c.area} · Commercial stage</p>
                <strong>${c.cap}B</strong> market cap · {score(c)}/100
              </a>
            ))}
            {!cf.length && <p>No matching companies.</p>}
          </div>
        ) : (
          <Table
            heads={[
              "Company",
              "Ticker",
              "Therapeutic area",
              "Market cap",
              "Annual revenue",
              "Score",
              ...(extra
                ? [
                    "Exchange",
                    "Country",
                    "Share price",
                    "Marketed assets",
                    "Clinical programs",
                  ]
                : []),
            ]}
            rows={cf.map((c) => [
              <A v="companies" id={c.id}>
                {c.name}
              </A>,
              c.ticker,
              c.area,
              "$" + c.cap + "B",
              "$" + c.revenue + "B",
              score(c) + "/100",
              ...(extra
                ? [
                    ...(issuerInfo[c.id] || ["Unavailable", "Unavailable"]),
                    "$" + c.price,
                    drugs.filter((x) => x.companyId === c.id && x.sales > 0)
                      .length,
                    programs.filter(
                      (p) =>
                        drug(p.drugId).companyId === c.id &&
                        p.stage.includes("Phase"),
                    ).length,
                  ]
                : []),
            ])}
          />
        ))}
      {view === "drugs" && (
        <Table
          heads={[
            "Asset",
            "Rights holder",
            "Modality",
            "Indications",
            "Annual sales",
          ]}
          rows={drugs
            .filter(
              (a) =>
                (area === "All areas" || company(a.companyId).area === area) &&
                match(
                  a.name,
                  a.modality,
                  company(a.companyId).name,
                  ...programs
                    .filter((p) => p.drugId === a.id)
                    .map((p) => disease(p.diseaseId).name),
                ),
            )
            .map((a) => [
              <A v="drugs" id={a.id}>
                {a.name}
              </A>,
              <A v="companies" id={a.companyId}>
                {company(a.companyId).name}
              </A>,
              a.modality,
              programs
                .filter((p) => p.drugId === a.id)
                .map((p) => (
                  <div key={p.id}>
                    <A v="diseases" id={p.diseaseId}>
                      {disease(p.diseaseId).name}
                    </A>
                  </div>
                )),
              a.sales ? "$" + a.sales + "B" : "Investigational",
            ])}
        />
      )}
      {view === "diseases" && (
        <Table
          heads={[
            "Indication",
            "Therapeutic area",
            "U.S. baseline",
            "10-year projection",
            "Model",
          ]}
          rows={diseases
            .filter(
              (d) =>
                (area === "All areas" || d.area === area) &&
                match(d.name, d.area),
            )
            .map((d) => [
              <A v="diseases" id={d.id}>
                {d.name}
              </A>,
              d.area,
              fmt(d.baseline),
              fmt(forecast(d, 10)),
              d.model,
            ])}
        />
      )}
      {view === "trials" && (
        <Table
          heads={[
            "Study",
            "Trial ID",
            "Company, asset & indication",
            "Phase",
            "Recruitment",
          ]}
          rows={tf.map((t) => [
            <A v="trials" id={t.id}>
              {t.title}
            </A>,
            t.id,
            <Relations p={program(t.programId)} />,
            program(t.programId).stage,
            t.status,
          ])}
        />
      )}
      {view === "catalysts" && (
        <Table
          heads={[
            "Expected date",
            "Milestone",
            "Related entities",
            "Type",
            "Date certainty",
          ]}
          rows={catalysts
            .filter((e) => {
              const p = program(e.programId),
                d = disease(p.diseaseId),
                a = drug(p.drugId);
              return (
                (area === "All areas" || d.area === area) &&
                match(
                  e.title,
                  e.type,
                  d.name,
                  a.name,
                  company(a.companyId).ticker,
                  e.date,
                  e.certainty,
                )
              );
            })
            .map((e) => [
              e.date,
              <A v="catalysts" id={e.id}>
                {e.title}
              </A>,
              <Relations p={program(e.programId)} />,
              e.type,
              <span className="pill">{e.certainty}</span>,
            ])}
        />
      )}
    </>
  );
}
export function Asset({ id }: { id: string }) {
  const { drug, programs, company, disease, trials } = useCatalog();
  const a = drug(id),
    ps = programs.filter((p) => p.drugId === id),
    others = programs.filter(
      (p) => p.drugId !== id && ps.some((o) => o.diseaseId === p.diseaseId),
    );
  return (
    <>
      <div className="panel">
        <span className="eyebrow">Asset overview</span>
        <h2>{a.name}</h2>
        <p>
          {a.modality} · {a.mechanism}
        </p>
        <A v="companies" id={a.companyId}>
          {company(a.companyId).name}
        </A>
        <p>
          Annual commercial sales ·{" "}
          {a.sales ? "$" + a.sales + "B" : "No marketed sales"}
        </p>
      </div>
      <h3>Indication-specific development</h3>
      <Table
        heads={["Indication", "Patient subgroup", "Stage", "Study"]}
        rows={ps.map((p) => [
          <A v="diseases" id={p.diseaseId}>
            {disease(p.diseaseId).name}
          </A>,
          p.subgroup,
          p.stage,
          trials
            .filter((t) => t.programId === p.id)
            .map((t) => (
              <A key={t.id} v="trials" id={t.id}>
                {t.title}
              </A>
            )),
        ])}
      />
      <h3>Competing programs</h3>
      <Table
        heads={["Company, asset & indication", "Subgroup", "Stage"]}
        rows={others.map((p) => [<Relations p={p} />, p.subgroup, p.stage])}
      />
      <h3>Development milestones</h3>
      <Milestones ids={ps.map((p) => p.id)} />
      <AssetHistory drugId={id} />
      <div className="panel">
        <h3>U.S. patent and regulatory protection</h3>
        <Table
          heads={[
            "Illustrative patent",
            "Patent expiration",
            "Exclusivity end",
            "Modeled entry",
          ]}
          rows={protectionRecords(company(a.companyId))
            .filter((r) => r.drugId === id)
            .map((r) => [
              r.patentId,
              r.patentEnd,
              r.exclusivityEnd,
              r.marketEntry || "Undisclosed",
            ])}
        />
        <p>Settlement terms not publicly disclosed.</p>
        <a href={url("sources")}>View data sources</a>
      </div>
    </>
  );
}
function Milestones({ ids }: { ids: string[] }) {
  const { catalysts } = useCatalog();
  return (
    <Table
      heads={["Milestone", "Date", "Certainty"]}
      rows={catalysts
        .filter((x) => ids.includes(x.programId))
        .map((x) => [
          <A v="catalysts" id={x.id}>
            {x.title}
          </A>,
          x.date,
          x.certainty,
        ])}
    />
  );
}
export function EventRecord({ id, view }: { id: string; view: string }) {
  const { trials, catalysts, program, drug, company, provenance } =
    useCatalog();
  const t = trials.find((x) => x.id === id),
    e = catalysts.find((x) => x.id === id),
    record = view === "trials" ? t : e;
  if (!record) return <p>Record unavailable.</p>;
  const p = program(record.programId);
  return (
    <>
      <div className="panel">
        <span className="eyebrow">
          {view === "trials" ? "Study record" : "Catalyst record"}
        </span>
        <h2>{record.title}</h2>
        <Relations p={p} />
      </div>
      <Table
        heads={["Field", "Value"]}
        rows={
          t
            ? [
                ["Internal identifier", t.id],
                [
                  "Sponsor",
                  <A v="companies" id={drug(p.drugId).companyId}>
                    {company(drug(p.drugId).companyId).name}
                  </A>,
                ],
                ["Stage of related program", p.stage],
                ["Recruitment status", t.status],
                ["Enrollment", t.enrollment],
                ["Primary outcome measure", t.endpoint],
                ["Population", p.subgroup],
                [
                  "Registry identifier",
                  "Fictional study with no registry record",
                ],
              ]
            : [
                ["Type", e!.type],
                ["Expected date", e!.date],
                ["Date certainty", e!.certainty],
                ["Event status", "Upcoming in the example snapshot"],
                [
                  "Related study",
                  trials
                    .filter((x) => x.programId === p.id)
                    .map((x) => (
                      <A key={x.id} v="trials" id={x.id}>
                        {x.title}
                      </A>
                    )),
                ],
              ]
        }
      />
      {t && (
        <>
          <ClinicalEvidence trialId={t.id} />
          <h3>Related catalysts</h3>
          <Milestones ids={[p.id]} />
        </>
      )}
      <p className="muted">
        Source · {provenance.label} · {provenance.asOf}
      </p>
    </>
  );
}
