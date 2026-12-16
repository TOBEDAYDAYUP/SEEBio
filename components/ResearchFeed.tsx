"use client";
import { useEffect, useState } from "react";
import type { Coverage, Update } from "../lib/coverage-types";
import type { PublicCompany } from "../lib/public-types";
import { listingUpdates } from "../lib/filing-feed";
type Study = {
  protocolSection: {
    identificationModule: { nctId: string; briefTitle: string };
    sponsorCollaboratorsModule: { leadSponsor: { name: string } };
    statusModule: { lastUpdatePostDateStruct: { date: string } };
  };
};
const cache = new Map<string, { time: number; rows: Update[] }>();
async function registry(
  ticker: string,
  sponsor: string,
  signal: AbortSignal,
  force: boolean,
) {
  const existing = cache.get(ticker);
  if (!force && existing && Date.now() - existing.time < 15 * 60_000)
    return existing.rows;
  const params = new URLSearchParams({
    "query.term": 'AREA[LeadSponsorName]"' + sponsor + '"',
    pageSize: "10",
    sort: "LastUpdatePostDate:desc",
    fields: "NCTId,BriefTitle,LeadSponsorName,LastUpdatePostDate",
  });
  const res = await fetch(
    "https://clinicaltrials.gov/api/v2/studies?" + params,
    { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) },
  );
  if (!res.ok) throw new Error("Registry unavailable");
  const result = (await res.json()) as { studies: Study[] };
  const rows = result.studies
    .map((x) => x.protocolSection)
    .filter(
      (x) =>
        x.sponsorCollaboratorsModule.leadSponsor.name.toLowerCase() ===
        sponsor.toLowerCase(),
    )
    .map((x) => ({
      ticker,
      date: x.statusModule.lastUpdatePostDateStruct.date,
      title: x.identificationModule.briefTitle,
      kind: "Registry update",
      source:
        "https://clinicaltrials.gov/study/" + x.identificationModule.nctId,
    }));
  cache.set(ticker, { time: Date.now(), rows });
  return rows;
}
export function ResearchFeed({
  companies,
  data,
}: {
  companies: PublicCompany[];
  data: Coverage;
}) {
  const [refresh, setRefresh] = useState(0),
    [extra, setExtra] = useState<Update[]>([]),
    [message, setMessage] = useState(""),
    [pending, setPending] = useState(false);
  const [feedScope, setFeedScope] = useState("following");
  const market = !companies.length || feedScope === "coverage";
  const visibleCompanies = market ? data.companies : companies;
  const ids = (market ? [] : companies)
    .map((c) => c.id)
    .sort()
    .join("|");
  const sponsors = JSON.stringify(
    Object.fromEntries(
      data.trials
        .filter((t) => ids.split("|").includes(t.ticker))
        .map((t) => [t.ticker, t.sponsor]),
    ),
  );
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function check(force: boolean) {
      const sponsorMap = JSON.parse(sponsors) as Record<string, string>;
      const selected = ids ? ids.split("|") : [];
      if (!selected.length) {
        setExtra([]);
        setMessage("");
        setPending(false);
        return;
      }
      setPending(true);
      setMessage("Checking followed sources…");
      const jobs = selected.flatMap((ticker) => {
        const filing = async () => {
          const key = "filings/" + ticker,
            old = cache.get(key);
          if (old && !force && Date.now() - old.time < 15 * 60_000)
            return old.rows;
          const signal = AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(9000),
          ]);
          let rows: Update[];
          if (process.env.NEXT_PUBLIC_STATIC_COVERAGE === "1")
            rows = await listingUpdates(ticker, signal);
          else {
            const r = await fetch(
              "/api/filings/" + encodeURIComponent(ticker),
              { signal },
            );
            if (!r.ok) throw Error();
            rows = await r.json();
          }
          cache.set(key, { time: Date.now(), rows });
          return rows;
        };
        return sponsorMap[ticker]
          ? [
              filing,
              () =>
                registry(ticker, sponsorMap[ticker], controller.signal, force),
            ]
          : [filing];
      });
      let cursor = 0,
        ok = 0;
      const rows: Update[] = [];
      async function worker() {
        while (cursor < jobs.length && !controller.signal.aborted) {
          const job = jobs[cursor++];
          try {
            rows.push(...(await job()));
            ok++;
          } catch {
            /* Imported records remain visible. */
          }
        }
      }
      await Promise.all([worker(), worker()]);
      if (active) {
        setExtra(rows);
        setPending(false);
        setMessage(
          ok
            ? "Checked " +
                ok +
                "/" +
                jobs.length +
                " sources at " +
                new Date().toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
            : "Sources unavailable · showing imported records.",
        );
        timer = setTimeout(() => void check(false), 15 * 60_000);
      }
    }
    void check(refresh > 0);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [refresh, sponsors, ids]);
  const selectedIds = new Set(visibleCompanies.map((c) => c.id));
  const imported: Update[] = [
    ...visibleCompanies.flatMap((c) =>
      (c.filings || []).map((f) => ({
        ...f,
        ticker: c.id,
        kind: "SEC filing",
      })),
    ),
    ...data.trials
      .filter((t) => selectedIds.has(t.ticker))
      .map((t) => ({
        date: t.date,
        title: t.title,
        source: t.source,
        ticker: t.ticker,
        kind: "Registry update",
      })),
  ];
  const ordered = [
    ...(market ? [] : extra).filter((e) => selectedIds.has(e.ticker)),
    ...imported,
  ].sort((a, b) => b.date.localeCompare(a.date));
  const seen = new Set<string>();
  const rows = ordered
    .filter((r) => {
      if (seen.has(r.source)) return false;
      seen.add(r.source);
      return true;
    })
    .slice(0, 18);
  return (
    <section className="panel research-feed">
      <div className="section-title">
        <div>
          <span className="eyebrow">{market ? "All covered companies" : "Followed companies"}</span>
          <h2>Latest research updates</h2>
        </div>
        <select aria-label="Research feed coverage" value={market ? "coverage" : "following"} onChange={e => setFeedScope(e.target.value)}>
          {companies.length > 0 && <option value="following">Followed stocks</option>}
          <option value="coverage">All coverage</option>
        </select>
        {!market && <button
          disabled={pending}
          onClick={() => setRefresh((n) => n + 1)}
        >
          Refresh
        </button>}
      </div>
      {!market && <small role="status">{message}</small>}
      {rows.map((r) => (
        <article key={r.source}>
          <div>
            <a
              className="ticker-tag"
              href={"/workspace?view=companies&id=" + r.ticker}
            >
              {r.ticker.toUpperCase()}
            </a>
            <span className="badge badge-neutral">{r.kind}</span>
            <small>{r.date}</small>
          </div>
          <a
            className="feed-title"
            title={r.title}
            href={r.source}
            target="_blank"
            rel="noreferrer"
          >
            {r.title}
          </a>
        </article>
      ))}
      {!rows.length && (
        <p className="muted">
          {companies.length
            ? "No linked filings or registry updates in the current database."
            : "Follow a stock to see its filings and clinical registry updates here."}
        </p>
      )}
    </section>
  );
}
