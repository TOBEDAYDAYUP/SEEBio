"use client";

import { useEffect, useMemo, useRef } from "react";
import type { RegistryTrial } from "../lib/coverage-types";
import type { PublicCompany, PublicDrug } from "../lib/public-types";
import {
  formatQualityUsd,
  modelCompanyProducts,
  type ModeledProduct,
} from "../lib/valuation";
import Icon from "./Icon";
import { RegionalEconomicsPanel } from "./RegionalEconomicsPanel";

function drugTypeLabel(drug: PublicDrug) {
  if (drug.regulatoryPathway) return drug.regulatoryPathway;
  const t = (drug.applType || "").toUpperCase();
  if (t === "BLA") return "BLA · Biologic";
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
  const isBiosim = Boolean(drug.regulatoryPathway?.includes("351(k)"));
  const cliffSummary =
    rem === null
      ? isBiosim
        ? `Biosimilar / interchangeable product${drug.referenceProduct ? ` referencing ${drug.referenceProduct}` : ""} — does NOT carry a 12-year reference product exclusivity period.`
        : drug.applType === "ANDA"
          ? "Generic product — competes on price without brand patent exclusivity."
          : drug.regulatoryPathway === "BLA 351(a)"
            ? "Exclusivity expiration is not published/verified in the current FDA Purple Book release; no deterministic expiry date is assumed."
            : "No active FDA patent or exclusivity date listed in the current Orange Book / Purple Book snapshot."
      : rem < 0
        ? "Verified patent or regulatory exclusivity has expired — open to generic or biosimilar competition."
        : rem <= 5
          ? `Patent cliff watch: about ${rem.toFixed(1)} years of verified protection remain before expiration.`
          : `Protected runway: about ${rem.toFixed(1)} years remaining before verified exclusivity ends.`;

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
            {drugTypeLabel(drug)}
          </span>
          {drug.referenceProduct && (
            <span className="badge badge-accent">
              Ref: {drug.referenceProduct}
            </span>
          )}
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
            <strong>{drug.protectionExpiry || "Unverified / None listed"}</strong>
            <small>
              {rem !== null
                ? rem >= 0
                  ? `${rem.toFixed(1)} years remaining`
                  : "Protection expired"
                : "No deterministic expiry published"}
              {drug.protectionKind ? ` · ${drug.protectionKind}` : ""}
            </small>
            {drug.orphanExclusivityExpiry && (
              <small style={{ display: "block", marginTop: "4px", color: "var(--accent-ink)" }}>
                Orphan exclusivity (indication-specific): {drug.orphanExclusivityExpiry}
              </small>
            )}
          </div>
          <div className="product-stat">
            <span>Est. Annual Sales</span>
            <strong>
              {modeled
                ? formatQualityUsd(
                    modeled.estSalesUsd,
                    modeled.qualityGrade,
                    modeled.salesRangeLowUsd,
                    modeled.salesRangeHighUsd,
                  )
                : "N/A"}
            </strong>
            <small>
              {modeled?.qualityLabel || "Grade E · N/A"}
              {modeled?.basis === "SEC revenue-anchored"
                ? " · Top-down SEC range (±35%)"
                : ""}
            </small>
          </div>
          <div className="product-stat">
            <span>Est. 10-Year Value</span>
            <strong>
              {modeled
                ? formatQualityUsd(
                    modeled.estDcfUsd,
                    modeled.qualityGrade,
                    modeled.dcfRangeLowUsd,
                    modeled.dcfRangeHighUsd,
                  )
                : "N/A"}
            </strong>
            <small>
              {modeled && modeled.qualityGrade !== "E" && modeled.estSalesUsd > 0
                ? `${modeled.estMarginPct.toFixed(1)}% est. margin · 10% discount rate`
                : "No active commercial forecast"}
            </small>
          </div>
        </div>

        {modeled && (
          <section className="study-section">
            <h3>
              Data Quality &amp; Caveats{" "}
              <span
                className={
                  modeled.qualityGrade === "E"
                    ? "badge badge-neutral"
                    : "badge badge-accent"
                }
                style={{ marginLeft: "6px" }}
              >
                {modeled.qualityLabel}
              </span>
            </h3>
            <p className="muted" style={{ fontSize: "13px", marginBottom: 0 }}>
              {modeled.qualityReason} Want to test bottom-up market share, net price, or launch timing? Click <strong>Customize Revenue Forecast</strong> below to build your own Grade C scenario.
            </p>
          </section>
        )}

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

        <section className="study-section">
          <RegionalEconomicsPanel
            ticker={company.ticker}
            drugQuery={{
              companyId: company.ticker,
              drugId: drug.application || undefined,
              drugName: drug.name,
              activeIngredient: drug.ingredient || undefined,
              aliases: [
                drug.name,
                ...(drug.ingredient ? drug.ingredient.split(/[;,+/]/) : []),
              ]
                .map((s) => s.trim())
                .filter((s) => s.length >= 3),
            }}
            asOf={asOf}
            compact
          />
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
