"use client";

import Link from "next/link";

export function MethodologyView() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "18px", minWidth: 0 }}>
      <section className="panel">
        <div className="section-title" style={{ marginTop: 0 }}>
          <div>
            <h2>Institutional Methodology &amp; Data Audit Standards</h2>
            <p className="muted" style={{ fontSize: "13.5px", marginBottom: 0 }}>
              Full transparency on regulatory exclusivity rules, revenue data quality grades (A–E), quantitative valuation engines, and clinical catalyst date provenance.
            </p>
          </div>
          <span className="badge badge-up">Audited Dec 2026</span>
        </div>
      </section>

      {/* 1. Regulatory Exclusivity */}
      <section className="panel">
        <h3>1. FDA Regulatory Exclusivity Taxonomy (Orange Book &amp; Purple Book)</h3>
        <p className="muted" style={{ fontSize: "13.5px" }}>
          SEEBIO strictly distinguishes biologics and small-molecule pathways instead of applying a blanket statutory duration. If an expiration date cannot be verified in FDA official files, no date is fabricated.
        </p>
        <div className="tablewrap" style={{ marginBottom: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Regulatory Pathway</th>
                <th>Authoritative Source</th>
                <th>Exclusivity Rule Applied</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><span className="badge badge-neutral">NDA</span></td>
                <td>FDA Orange Book</td>
                <td>Latest verified patent or non-delisted exclusivity date; orphan ODE codes tracked separately. Unlisted dates remain blank.</td>
              </tr>
              <tr>
                <td><span className="badge badge-neutral">ANDA</span></td>
                <td>FDA Orange Book</td>
                <td>Generic competition product; only verified generic exclusivity dates shown (if any).</td>
              </tr>
              <tr>
                <td><span className="badge badge-accent">BLA 351(a)</span></td>
                <td>FDA Purple Book</td>
                <td>Reference biologic license. Uses only FDA-published Ref. Product Exclusivity, Exclusivity Exp. Date, Orphan Exclusivity, or Date of First Licensure (+12Y). Never defaults to Approval Date + 12Y.</td>
              </tr>
              <tr>
                <td><span className="badge badge-neutral">BLA 351(k) Biosimilar</span></td>
                <td>FDA Purple Book</td>
                <td>Biosimilar to a licensed reference product. <strong>Never receives 12Y reference product exclusivity.</strong> Reference product name is displayed explicitly.</td>
              </tr>
              <tr>
                <td><span className="badge badge-neutral">BLA 351(k) Interchangeable</span></td>
                <td>FDA Purple Book</td>
                <td>Interchangeable biosimilar. Displays only verified First Interchangeable or Orphan exclusivity if published in Purple Book; never 12Y reference exclusivity.</td>
              </tr>
              <tr>
                <td><span className="badge badge-up">Orphan Drug</span></td>
                <td>Orange Book (ODE) / Purple Book</td>
                <td>Indication-specific Orphan Drug Exclusivity stored separately in <code>orphanExclusivityExpiry</code>; does not block non-orphan indications.</td>
              </tr>
              <tr>
                <td><span className="badge badge-neutral">Unknown</span></td>
                <td>Unmatched in Purple Book</td>
                <td>Outputs no deterministic expiry date; explicitly flagged as unverified.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Data Quality Grades */}
      <section className="panel">
        <h3>2. Revenue &amp; Valuation Data Quality Grades (A–E)</h3>
        <p className="muted" style={{ fontSize: "13.5px" }}>
          Formatting precision scales strictly with source reliability so modeled allocations never masquerade as audited SEC product-level disclosures.
        </p>
        <div className="tablewrap" style={{ marginBottom: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Grade</th>
                <th>Data Nature</th>
                <th>Display Format</th>
                <th>Interpretation</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><span className="badge badge-up">Grade A</span></td>
                <td>Company SEC Disclosed</td>
                <td><code>$423.28M</code></td>
                <td>Directly reported product-level revenue from audited SEC filings.</td>
              </tr>
              <tr>
                <td><span className="badge badge-up">Grade B</span></td>
                <td>Traceable External Est.</td>
                <td><code>~$420M</code></td>
                <td>Rounded consensus or external traceable market estimate.</td>
              </tr>
              <tr>
                <td><span className="badge badge-accent">Grade C</span></td>
                <td>Bottom-Up / Scenario Model</td>
                <td><code>$250M–$600M</code></td>
                <td>Pipeline archetype model or interactive user-configured Scenario Calculator assumptions.</td>
              </tr>
              <tr>
                <td><span className="badge badge-neutral">Grade D</span></td>
                <td>SEC Revenue Allocation</td>
                <td><code>$270M–$570M</code></td>
                <td>Illustrative top-down allocation of company-wide SEC revenue across active mature products (±35% rounded range). Reconciles to company revenue but does not audit product-level market share or royalties.</td>
              </tr>
              <tr>
                <td><span className="badge badge-neutral">Grade E</span></td>
                <td>Insufficient Data</td>
                <td><code>N/A</code></td>
                <td>Discontinued, newly approved (&lt;6 months post-approval, e.g., newly licensed biosimilars), or unanchored without SEC revenue.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Quantitative Valuation & MCTS Engine */}
      <section className="panel">
        <h3>3. Quantitative Valuation Engine, MCTS Fairness &amp; Statistical Uncertainty</h3>
        <p className="muted" style={{ fontSize: "13.5px" }}>
          SEEBIO maintains three transparently connected modeling layers:
        </p>
        <ul style={{ fontSize: "13.5px", lineHeight: 1.65, paddingLeft: "20px", marginBottom: "14px" }}>
          <li>
            <strong>Offline Precomputed Engine</strong> (<code>scripts/precompute-mcts.py</code> → <code>database/mcts.sqlite</code>): Runs <strong>4,096 UCT/CRN tree rollouts × 1,000 paired Monte Carlo paths</strong> per company and stress scenario (Base, +35% Cost, +6M Delay, −50% Cash) at 10% annual discount rate.
          </li>
          <li>
            <strong>Live Browser Custom Engine</strong> (<code>lib/valuation.ts</code>): Mirrors the exact same Python cash-flow, discounting, deduplication, and survival-reserve equations in TypeScript whenever users change discount rate or request custom live rollout depth.
          </li>
          <li>
            <strong>Offline Research Lab</strong> (<code>lab/</code>): Independent academic benchmark environment testing MCTS/PUCT and neural value-policy models on synthetic multi-stage biotech portfolios (used to audit exploration constants, FPU, and CRN control variates).
          </li>
        </ul>

        <div className="kpigrid" style={{ marginBottom: "14px" }}>
          <div className="kpicard">
            <span>10Y Commercial DCF</span>
            <strong style={{ fontSize: "14px", fontFamily: "ui-monospace, monospace" }}>
              PV = Σ [S × (1−d)^max(0, t−R) × m] / (1+r)^t
            </strong>
            <small>t = 1..10, post-cliff decay d, verified runway R, margin m, rate r</small>
          </div>
          <div className="kpicard">
            <span>Quarterly Discounting</span>
            <strong style={{ fontSize: "14px", fontFamily: "ui-monospace, monospace" }}>
              df(q) = (1 + r)^(-q / 4)
            </strong>
            <small>Horizon q = 0..32 (8 years), overhead $4M/quarter</small>
          </div>
          <div className="kpicard">
            <span>Wilson 95% CI (Depletion)</span>
            <strong style={{ fontSize: "14px", fontFamily: "ui-monospace, monospace" }}>
              SE = √[p(1−p) / n]
            </strong>
            <small>Exact Wilson score interval across n = 1,000 paths (sampling error only)</small>
          </div>
        </div>

        <p className="muted" style={{ fontSize: "13px", marginBottom: 0 }}>
          <strong>Fairness Controls &amp; Limitations:</strong> Pipeline programs include strictly <em>active</em> interventional trials (excluding Completed, Terminated, Withdrawn, and pure Healthy Volunteer PK studies). Backbone comparators (e.g., pembrolizumab, chemotherapy, placebo) are deprioritized in favor of sponsor investigational codes (e.g., <code>TEV-48574</code>) and deduplicated by normalized stem so one compound is never double-counted. Both Static rNPV Policy and Dynamic MCTS share identical quarterly cash flows, discounting, paired Common Random Numbers (zero lookahead), and an overhead survival reserve so static benchmarks cannot artificially trigger 1-quarter insolvency. Reported 95% confidence intervals measure <em>Monte Carlo sampling error only</em> and do not capture parameter estimation error (e.g., peak sales, PoS, pricing, or competitive entry).
        </p>
      </section>

      {/* 4. Catalyst Taxonomy */}
      <section className="panel">
        <h3>4. Clinical Milestone &amp; Catalyst Date Taxonomy</h3>
        <p className="muted" style={{ fontSize: "13.5px" }}>
          ClinicalTrials.gov defines <strong>Primary Completion Date</strong> as the final data collection date for the primary outcome measure — which often precedes sponsor topline press releases by weeks or months. SEEBIO separates five distinct milestone types:
        </p>
        <div className="tablewrap" style={{ marginBottom: "12px" }}>
          <table>
            <thead>
              <tr>
                <th>Event Type</th>
                <th>Source Provenance</th>
                <th>Definition</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><span className="badge badge-accent">Primary Completion Date</span></td>
                <td>ClinicalTrials.gov Registry</td>
                <td>Estimated last data-collection date for the primary endpoint.</td>
              </tr>
              <tr>
                <td><span className="badge badge-neutral">Expected Data Readout</span></td>
                <td>Model-Inferred Window</td>
                <td>Inferred announcement window (+2–4 mo for Phase 2/3, +1–3 mo for Phase 1) after Primary Completion.</td>
              </tr>
              <tr>
                <td><span className="badge badge-accent">Company-Guided Catalyst</span></td>
                <td>SEC Filing / Company Disclosure</td>
                <td>Explicit company filings referencing clinical readouts, PDUFA, BLA, NDA, or FDA decisions.</td>
              </tr>
              <tr>
                <td><span className="badge badge-up">Regulatory Decision Date</span></td>
                <td>FDA Official Approval</td>
                <td>Verified Drugs@FDA approval decision date.</td>
              </tr>
              <tr>
                <td><span className="badge badge-neutral">Actual Completed</span></td>
                <td>ClinicalTrials.gov Registry</td>
                <td>Recorded ACTUAL primary completion date on completed studies; verify public readout separately.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="actions">
          <Link className="secondary small" href="/workspace?view=catalysts">
            Open Catalyst Timeline →
          </Link>
          <Link className="secondary small" href="/workspace?view=sources">
            Inspect Data Sources →
          </Link>
          <a className="secondary small" href="/api/v1/catalysts?limit=25" target="_blank" rel="noreferrer">
            API v1 Catalysts (JSON) ↗
          </a>
          <a className="secondary small" href="/api/v1/companies?limit=25" target="_blank" rel="noreferrer">
            API v1 Companies (JSON) ↗
          </a>
        </div>
      </section>

      <section className="panel">
        <h3>5. P0–P2 Audit Remediation &amp; Licensing Boundaries</h3>
        <p className="muted" style={{ fontSize: "13.5px" }}>
          Model version <strong>p0-v2</strong> strictly separates spendable R&amp;D cash from 10-year commercial DCF valuation rewards (<code>assetSalePct = 0</code> by default), removes all synthetic budget floors/caps/fallbacks, flags cash older than 180 days as <code>stale_cash</code>, applies clinical delay stress <strong>once per program on its current active stage</strong> (never stacked across subsequent stages; unified across Catalyst Timeline, Cash Runway, Static rNPV, and MCTS), enforces independent OCF freshness (<code>&gt;180d</code> or <code>&gt;110d</code> behind cash date excluded from runway), and extracts balance-sheet debt strictly from a single reporting period without defaulting missing current/noncurrent components to zero. Only <strong>complete and explicitly fresh</strong> debt enters default equity valuation; stale, partial, unavailable, and unknown-freshness debt are excluded (historical figures preserved for reference) unless explicitly overridden as a <code>user_assumption</code>. Modeled valuations (Commercial DCF and Pipeline MCTS) are explicitly labeled <code>Model Estimate</code>, never <code>Verified</code> disclosures. Paid commercial feeds such as licensed options implied volatility (IV) and real-time SIP order books are marked <code>unavailable</code> rather than fabricated.
        </p>
        <p className="muted" style={{ fontSize: "12.5px", marginBottom: 0 }}>
          Read-only REST endpoints: <code>/api/v1/companies</code> (exposes raw historical debt alongside <code>debtFreshness</code>, <code>debtValuationEligible</code>, <code>debtValuationStatus</code>, and <code>valuationDebtUsd</code>), <code>/api/v1/catalysts</code> (JSON/CSV with exact active filter row counts; rate-limit header is advisory only, not enforced server-side). Event studies index strictly on the expected trading calendar (never compressing indices across missing trading bars), return <code>null</code> with per-window validity/reasons for affected endpoints, preserve fixed-endpoint returns with gap disclosure for internal-only gaps, exclude missing returns from aggregate statistics (never <code>0</code>), and disclose calendar uncertainty whenever no verified exchange calendar is supplied. MCP schemas are documentation only (no live MCP server deployed).
        </p>
      </section>
    </div>
  );
}
