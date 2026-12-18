"use client";
import { useEffect, useRef, useState } from "react";
import type { RegistryTrial } from "../lib/coverage-types";
import type { StudyDetail } from "../pages/api/trial/[nct]";
import Icon from "./Icon";

function formatLabel(value?: string | null) {
  if (!value || value === "NA") return "Unspecified";
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/phase\s*(\d)/gi, "Phase $1")
    .replace(/^\w/, (c) => c.toUpperCase());
}

export function StudyModal({
  trial,
  onClose,
}: {
  trial: RegistryTrial;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [detail, setDetail] = useState<StudyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setErr("");
    setDetail(null);
    const url =
      process.env.NEXT_PUBLIC_STATIC_COVERAGE === "1"
        ? `https://clinicaltrials.gov/api/v2/studies/${trial.id}`
        : `/api/trial/${encodeURIComponent(trial.id)}`;
    fetch(url, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error("Failed to fetch study details.");
        const d = await r.json();
        if (d.protocolSection) {
          const p = d.protocolSection;
          setDetail({
            nctId: trial.id,
            briefTitle: p.identificationModule?.briefTitle || trial.title,
            officialTitle: p.identificationModule?.officialTitle || null,
            briefSummary: p.descriptionModule?.briefSummary || null,
            studyType: p.designModule?.studyType || null,
            phases: p.designModule?.phases || [],
            overallStatus: p.statusModule?.overallStatus || trial.status,
            enrollment: p.designModule?.enrollmentInfo || null,
            design: p.designModule?.designInfo || null,
            arms: p.armsInterventionsModule?.armGroups || [],
            interventions: p.armsInterventionsModule?.interventions || [],
            primaryOutcomes: p.outcomesModule?.primaryOutcomes || [],
            secondaryOutcomes: p.outcomesModule?.secondaryOutcomes || [],
            eligibility: p.eligibilityModule
              ? {
                  sex: p.eligibilityModule.sex,
                  minimumAge: p.eligibilityModule.minimumAge,
                  maximumAge: p.eligibilityModule.maximumAge,
                  healthyVolunteers: p.eligibilityModule.healthyVolunteers,
                  criteria: p.eligibilityModule.eligibilityCriteria,
                }
              : null,
            startDate: p.statusModule?.startDateStruct?.date || null,
            primaryCompletionDate:
              p.statusModule?.primaryCompletionDateStruct?.date || trial.completion,
            leadSponsor: p.sponsorCollaboratorsModule?.leadSponsor?.name || trial.sponsor,
            collaborators: [],
          });
        } else {
          setDetail(d);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setErr("Live protocol summary unavailable; showing cached registry metadata.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [trial.id, trial.sponsor, trial.status, trial.title, trial.completion]);

  return (
    <dialog
      ref={ref}
      className="study-dialog"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="study-dialog-title"
    >
      <div className="study-dialog-head">
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <span className="ticker-tag">{trial.ticker.toUpperCase()}</span>
          <span className="badge badge-accent">{trial.id}</span>
          <span className="badge badge-neutral">{formatLabel(trial.phase)}</span>
          <span className="badge badge-neutral">{formatLabel(trial.status)}</span>
        </div>
        <button type="button" onClick={onClose} aria-label="Close study details">
          <Icon name="close" />
        </button>
      </div>
      <div className="study-dialog-body">
        <h2 id="study-dialog-title">{detail?.officialTitle || trial.title}</h2>
        <p className="muted" style={{ fontSize: "13px", marginBottom: "14px" }}>
          Lead Sponsor: <strong>{detail?.leadSponsor || trial.sponsor}</strong>
          {trial.completion ? ` · Primary completion: ${trial.completion} (${formatLabel(trial.certainty)})` : ""}
          {detail?.enrollment?.count ? ` · Enrollment: ${detail.enrollment.count.toLocaleString("en-US")} (${formatLabel(detail.enrollment.type)})` : ""}
        </p>

        {loading && <p role="status" className="muted">Loading full ClinicalTrials.gov protocol…</p>}
        {err && <p className="muted">{err}</p>}

        {detail?.briefSummary && (
          <section className="study-section">
            <h3>What this study investigates</h3>
            <p>{detail.briefSummary}</p>
          </section>
        )}

        <section className="study-section">
          <h3>Conditions &amp; Interventions</h3>
          <div className="chips" style={{ marginBottom: "10px" }}>
            {trial.conditions.map((c) => (
              <span key={c} className="badge badge-neutral">{c}</span>
            ))}
          </div>
          {(detail?.interventions?.length ?? 0) > 0 ? (
            <ul className="study-list">
              {detail!.interventions.map((iv) => (
                <li key={iv.name}>
                  <strong>{iv.name}</strong>{" "}
                  <small className="badge badge-neutral">{formatLabel(iv.type)}</small>
                  {iv.description && <p className="muted">{iv.description}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p>{trial.interventions.join(", ") || "Interventions not listed"}</p>
          )}
        </section>

        {detail?.design && (
          <section className="study-section">
            <h3>Trial design &amp; Arms</h3>
            <div className="chips" style={{ marginBottom: "10px" }}>
              {detail.studyType && <span className="badge badge-neutral">Type: {formatLabel(detail.studyType)}</span>}
              {detail.design.allocation && <span className="badge badge-neutral">Allocation: {formatLabel(detail.design.allocation)}</span>}
              {detail.design.interventionModel && <span className="badge badge-neutral">Model: {formatLabel(detail.design.interventionModel)}</span>}
              {detail.design.masking && <span className="badge badge-neutral">Masking: {formatLabel(detail.design.masking)}</span>}
              {detail.design.primaryPurpose && <span className="badge badge-neutral">Purpose: {formatLabel(detail.design.primaryPurpose)}</span>}
            </div>
            {detail.arms.length > 0 && (
              <ul className="study-list">
                {detail.arms.slice(0, 6).map((arm) => (
                  <li key={arm.label}>
                    <strong>{arm.label}</strong>{" "}
                    <small className="badge badge-neutral">{formatLabel(arm.type)}</small>
                    {arm.description && <p className="muted">{arm.description}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {(detail?.primaryOutcomes?.length ?? 0) > 0 && (
          <section className="study-section">
            <h3>Primary endpoints</h3>
            <ul className="study-list">
              {detail!.primaryOutcomes.map((o, i) => (
                <li key={i}>
                  <strong>{o.measure}</strong>
                  {o.timeFrame && <small className="subline muted">Time frame: {o.timeFrame}</small>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {detail?.eligibility && (
          <section className="study-section">
            <h3>Eligibility</h3>
            <p className="muted" style={{ fontSize: "13px" }}>
              Sex: {formatLabel(detail.eligibility.sex)} · Min age: {detail.eligibility.minimumAge || "N/A"} · Max age: {detail.eligibility.maximumAge || "N/A"}
            </p>
            {detail.eligibility.criteria && (
              <details>
                <summary>View full inclusion &amp; exclusion criteria</summary>
                <pre className="study-criteria">{detail.eligibility.criteria}</pre>
              </details>
            )}
          </section>
        )}
      </div>
      <div className="study-dialog-foot">
        <a
          className="secondary small"
          href={trial.source}
          target="_blank"
          rel="noreferrer"
        >
          Open ClinicalTrials.gov ↗
        </a>
        <a
          className="primary small"
          href={`/workspace?view=companies&id=${trial.ticker}&tab=markets`}
          onClick={onClose}
        >
          Open Valuation &amp; Forecast →
        </a>
      </div>
    </dialog>
  );
}
