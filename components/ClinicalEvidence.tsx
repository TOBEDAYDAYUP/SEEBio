import { useCatalog } from "./Catalog";

import {
  clinicalSources,
  designs,
  studySources,
  type ClinicalSource,
} from "../lib/clinical";
import styles from "./ClinicalEvidence.module.css";

const url = (view: string, id: string, anchor?: string) =>
  "/workspace?" +
  new URLSearchParams({ view, id }) +
  (anchor ? "#source-" + anchor : "");
const sourceLink = (s: ClinicalSource) => url("trials", s.trialId, s.id);
const date = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value + "T12:00:00Z"));
const latest = (a: ClinicalSource, b: ClinicalSource) =>
  b.date.localeCompare(a.date);

export function ClinicalEvidence({ trialId }: { trialId: string }) {
  const { trials } = useCatalog();
  const trial = trials.find((t) => t.id === trialId);
  const design = designs[trialId],
    sources = studySources(trialId);
  if (!trial || !design || !sources.length) return null;
  const reported = sources.find((s) => s.type === "Registered results");
  const protocol = sources[0];
  const fields = [
    ["Study phase", design.phase],
    ["Study type", "Interventional"],
    ["Allocation", design.allocation],
    ["Masking", design.masking],
    ["Intervention groups", design.groups],
    ["Assessment window", design.duration],
    ["Primary endpoint", trial.endpoint],
    ["Secondary endpoint", design.secondary],
    ["Study start", date(design.start)],
    [
      "Primary completion",
      design.primary ? date(design.primary) : "Date unavailable",
    ],
    [
      "Study completion",
      design.completion ? date(design.completion) : "Date unavailable",
    ],
    ["Latest source update", date(sources[sources.length - 1].date)],
  ];
  return (
    <div className={styles.stack}>
      <section className="panel">
        <div className="eyebrow">Illustrative protocol</div>
        <h3>Study design and outcome measures</h3>
        <dl className={styles.fields}>
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <a className="recordlink" href={"#source-" + protocol.id}>
          View original demonstration entry
        </a>
      </section>
      <section className="panel">
        <div className="eyebrow">Aggregate clinical evidence</div>
        <h3>Reported outcomes and safety</h3>
        {reported ? (
          <>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    <th>Week 52 measure</th>
                    <th>VP-108</th>
                    <th>Placebo</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Participants per arm</td>
                    <td>351</td>
                    <td>351</td>
                  </tr>
                  <tr>
                    <td>Mean body weight change</td>
                    <td>−8.4%</td>
                    <td>−3.1%</td>
                  </tr>
                  <tr>
                    <td>Discontinuations due to adverse events</td>
                    <td>17 / 351 (4.8%)</td>
                    <td>9 / 351 (2.6%)</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              The descriptive difference in mean weight change is −5.3
              percentage points at week 52. The illustrative extract omits
              confidence intervals, significance testing, missing-data methods,
              and a full adverse-event breakdown.
            </p>
            <a className="recordlink" href={"#source-" + reported.id}>
              Registered results · {date(reported.date)}
            </a>
          </>
        ) : (
          <p>
            The available demonstration sources cover study design and
            recruitment. Arm-level efficacy estimates, confidence intervals,
            safety counts, and peer-reviewed publications are unavailable.
          </p>
        )}
      </section>
      <section className="panel">
        <div className="eyebrow">Fictional source extracts</div>
        <h3>Source and record history</h3>
        <ol className={styles.timeline}>
          {sources
            .slice()
            .reverse()
            .map((s) => (
              <li key={s.id} id={"source-" + s.id}>
                <div className={styles.meta}>
                  <time dateTime={s.date}>{date(s.date)}</time>
                  <span className="pill">{s.type}</span>
                </div>
                <strong>{s.title}</strong>
                <p>{s.excerpt}</p>
                <small>SEEBIO example document · {s.id}</small>
              </li>
            ))}
        </ol>
      </section>
    </div>
  );
}

export function AssetHistory({ drugId }: { drugId: string }) {
  const { programs, trials, catalysts, diseases } = useCatalog();
  const tracks = programs.filter((p) => p.drugId === drugId);
  const trackFor = (programId: string) =>
    tracks.find((p) => p.id === programId);
  const observations = clinicalSources
    .filter((s) =>
      trials.some((t) => t.id === s.trialId && trackFor(t.programId)),
    )
    .sort(latest);
  const upcoming = catalysts.filter((c) => trackFor(c.programId));
  return (
    <section className="panel">
      <div className="eyebrow">Indication-specific history</div>
      <h3>Clinical development timeline</h3>
      {observations.length || upcoming.length ? (
        <ol className={styles.timeline}>
          {upcoming.map((c) => (
            <li key={c.id}>
              <div className={styles.meta}>
                <time dateTime={c.date}>{date(c.date)}</time>
                <span className="pill">{c.certainty} future event</span>
              </div>
              <a className="recordlink" href={url("catalysts", c.id)}>
                {c.title}
              </a>
              <p>
                {
                  diseases.find(
                    (d) => d.id === trackFor(c.programId)?.diseaseId,
                  )?.name
                }{" "}
                · Fictional catalyst calendar
              </p>
            </li>
          ))}
          {observations.map((s) => (
            <li key={s.id}>
              <div className={styles.meta}>
                <time dateTime={s.date}>{date(s.date)}</time>
                <span>{s.type}</span>
              </div>
              <a className="recordlink" href={sourceLink(s)}>
                {s.title}
              </a>
              <p>{s.excerpt}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p>
          No dated milestone document is available for this demonstration asset.
        </p>
      )}
    </section>
  );
}

export function Developments() {
  const { trials, programs, drugs } = useCatalog();
  return (
    <>
      <div className="section-title">
        <h2>Recent research developments</h2>
      </div>
      <div className="panel">
        <ol className={styles.timeline}>
          {[...clinicalSources]
            .sort(latest)
            .slice(0, 4)
            .map((s) => {
              const t = trials.find((x) => x.id === s.trialId)!,
                p = programs.find((x) => x.id === t.programId)!,
                asset = drugs.find((x) => x.id === p.drugId)!;
              return (
                <li key={s.id}>
                  <div className={styles.meta}>
                    <time dateTime={s.date}>{date(s.date)}</time>
                    <span className="pill">{s.type}</span>
                  </div>
                  <a className="recordlink" href={sourceLink(s)}>
                    {s.title}
                  </a>
                  <p>{s.excerpt}</p>
                  <small>
                    <a className="recordlink" href={url("drugs", asset.id)}>
                      {asset.name}
                    </a>{" "}
                    · Fictional source {s.id}
                  </small>
                </li>
              );
            })}
        </ol>
      </div>
    </>
  );
}
