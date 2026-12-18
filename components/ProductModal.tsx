"use client";

import { useEffect, useMemo, useRef } from "react";
import type { RegistryTrial } from "../lib/coverage-types";
import type { PublicCompany, PublicDrug } from "../lib/public-types";
import { modelCompanyProducts, type ModeledProduct } from "../lib/valuation";
import Icon from "./Icon";

function compactUsd(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v) || v <= 0)
    return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(v) >= 1e6 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(v) >= 1e6 ? 2 : 0,
  }).format(v);
}

function drugTypeLabel(applType?: string | null) {
  const t = (applType || "").toUpperCase();
  if (t === "BLA") return "BLA · Biologic Therapy";
  if (t === "NDA") return "NDA · Branded Drug";
  if (t === "ANDA") return "ANDA · Generic Drug";
  return t || "FDA Application";
}

function statusLabel(status?: string | null) {
  if (!status) return "Listed";
  if (status === "Rx") return "Active Prescription";
  if (status === "OTC") return "Over-the-Counter";
  return status;
}

function formatStage(value?: string | null) {
  if (!value || value === "NA") return "Unspecified";
  return value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/phase\s*(\d)/gi, "Phase $1")
    .replace(/^\w/, (c) => c.toUpperCase());
}

export function ProductModal({
  company,
  drug,
  modeled: providedModeled,
  trials,
  asOf,
  onClose,
  onCustomizeForecast,
}: {
  company: PublicCompany;
  drug: PublicDrug;
  modeled?: ModeledProduct;
  trials: RegistryTrial[];
  asOf: string;
  onClose: () => void;
  onCustomizeForecast: (drugName: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const modeled = useMemo(() => {
    if (providedModeled) return providedModeled;
    const all = modelCompanyProducts(company, asOf);
    return (
      all.find(
        (m) =>
          m.drug.application === drug.application && m.drug.name === drug.name,
      ) || all.find((m) => m.drug.name === drug.name)
    );
  }, [providedModeled, company, drug, asOf]);

  const relatedTrials = useMemo(() => {
    const tokens = [drug.name, ...(drug.ingredient || "").split(/[;,+/]/)]
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length >= 4);
    if (!tokens.length) return [];
    return trials
      .filter((t) => {
        const hay = `${t.title} ${t.interventions.join(" ")}`.toLowerCase();
        return tokens.some((tok) => hay.includes(tok));
      })
      .slice(0, 6);
  }, [trials, drug.name, drug.ingredient]);

  const rem = modeled?.remainingProtectionYears ?? null;
  const cliffSummary =
    rem === null
      ? drug.applType === "ANDA"
        ? "Generic product — already competing on price without patent exclusivity."
        : "No active FDA patent or exclusivity date listed in the current snapshot."
      : rem < 0
        ? "Patent and regulatory exclusivity have expired — open to generic or biosimilar competition."
        : rem <= 5
          ? `Patent cliff watch: about ${rem.toFixed(1)} years of protected pricing remain before generic or biosimilar entry.`
          : `Protected runway: about ${rem.toFixed(1)} years remaining before exclusivity ends.`;

  const retentionPct = modeled
    ? Math.round((1 - modeled.decayAfterCliff) * 100)
    : 65;

  return (
    <dialog
      ref={ref}
      className="study-dialog"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="product-dialog-title"
    >
      <div className="study-dialog-head">
        <div
          style={{
            display: "flex",
            gap: "8px",
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <span className="ticker-tag">{company.ticker}</span>
          <span className="badge badge-neutral">
            {drugTypeLabel(drug.applType)}
          </span>
          <span
            className={
              drug.status === "Discontinued"
                ? "badge badge-neutral"
                : "badge badge-up"
            }
          >
            {statusLabel(drug.status)}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
        >
          <Icon name="close" />
        </button>
      </div>

      <div className="study-dialog-body">
        <h2 id="product-dialog-title">{drug.name}</h2>
        <p className="muted" style={{ fontSize: "13px", marginBottom: "16px" }}>
          {drug.ingredient && (
            <>
              Active ingredient: <strong>{drug.ingredient}</strong> ·{" "}
            </>
          )}
          {drug.form && <>{drug.form} · </>}
          FDA Applicant: <strong>{drug.applicant}</strong> (Appl #
          {drug.application})
        </p>

        <div className="product-grid">
          <div className="product-stat">
            <span>FDA Approval Date</span>
            <strong>{drug.approvalDate || "Not listed"}</strong>
            <small>Official Drugs@FDA record</small>
          </div>
          <div className="product-stat">
            <span>Patent / Exclusivity Ends</span>
            <strong>{drug.protectionExpiry || "None listed"}</strong>
            <small>
              {rem !== null
                ? rem >= 0
                  ? `${rem.toFixed(1)} years remaining`
                  : "Protection expired"
                : "No active expiry listed"}
              {drug.protectionKind ? ` · ${drug.protectionKind}` : ""}
            </small>
          </div>
          <div className="product-stat">
            <span>Est. Annual Sales</span>
            <strong>{compactUsd(modeled?.estSalesUsd)}</strong>
            <small>
              {modeled?.basis === "SEC revenue-anchored"
                ? "Anchored to company SEC revenue"
                : modeled?.basis === "Discontinued"
                  ? "Discontinued product"
                  : "Industry category estimate"}
            </small>
          </div>
          <div className="product-stat">
            <span>Est. 10-Year Value</span>
            <strong>{compactUsd(modeled?.estDcfUsd)}</strong>
            <small>
              {modeled && modeled.estSalesUsd > 0
                ? `${modeled.estMarginPct.toFixed(1)}% est. profit margin · 10% discount rate`
                : "No active commercial forecast"}
            </small>
          </div>
        </div>

        <section className="study-section">
          <h3>Commercial Outlook &amp; Patent Protection</h3>
          <p style={{ fontSize: "13.5px", marginBottom: "8px" }}>
            {cliffSummary}
          </p>
          {modeled && (
            <p className="muted" style={{ fontSize: "13px", marginBottom: 0 }}>
              Category: <strong>{modeled.archetype.name}</strong> · Estimated
              operating margin:{" "}
              <strong>{modeled.estMarginPct.toFixed(1)}%</strong> · After
              exclusivity ends, the base forecast assumes{" "}
              <strong>{retentionPct}%</strong> annual revenue retention per
              year. You can adjust patient volume, market share, pricing, and
              margin in the Valuation &amp; Forecast calculator.
            </p>
          )}
        </section>

        <section className="study-section">
          <h3>
            Related Clinical Trials{" "}
            {relatedTrials.length > 0 ? `(${relatedTrials.length})` : ""}
          </h3>
          {relatedTrials.length > 0 ? (
            <ul className="study-list">
              {relatedTrials.map((t) => (
                <li key={t.id}>
                  <a href={t.source} target="_blank" rel="noreferrer">
                    <strong>{t.id}</strong> · {t.title} ↗
                  </a>
                  <small className="subline muted">
                    {formatStage(t.phase)} · {formatStage(t.status)}
                    {t.conditions.length
                      ? ` · ${t.conditions.slice(0, 2).join(", ")}`
                      : ""}
                    {t.completion ? ` · Est. completion ${t.completion}` : ""}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted" style={{ fontSize: "13px", marginBottom: 0 }}>
              No active label-expansion trials matched this drug name in the
              current ClinicalTrials.gov snapshot.
            </p>
          )}
        </section>
      </div>

      <div className="study-dialog-foot">
        <a
          className="secondary small"
          href={drug.source}
          target="_blank"
          rel="noreferrer"
        >
          Official FDA Record ↗
        </a>
        <button
          type="button"
          className="primary small"
          onClick={() => {
            onClose();
            onCustomizeForecast(drug.name);
          }}
        >
          Customize Revenue Forecast →
        </button>
      </div>
    </dialog>
  );
}
