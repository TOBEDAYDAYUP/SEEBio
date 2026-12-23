import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { Coverage } from "../lib/coverage-types";

const { inferReadoutWindow, buildCatalystTimeline } = createRequire(import.meta.url)(
  "../lib/catalysts.ts",
) as typeof import("../lib/catalysts");

test("inferReadoutWindow adds realistic buffer after Primary Completion Date", () => {
  const ph3 = inferReadoutWindow("2027-06-01", "PHASE3");
  assert.ok(ph3);
  assert.equal(ph3.startIso, "2027-07-31");
  assert.equal(ph3.endIso, "2027-09-29");
  assert.match(ph3.windowLabel, /Est\. \+2–4m/);

  const ph1 = inferReadoutWindow("2027-06-01", "PHASE1");
  assert.ok(ph1);
  assert.equal(ph1.startIso, "2027-07-01");
  assert.equal(ph1.endIso, "2027-08-30");
  assert.match(ph1.windowLabel, /Est\. \+1–3m/);
});

test("buildCatalystTimeline strictly separates Primary Completion, Expected Readout, FDA Approval, SEC Guided, and Actual Completed", () => {
  const coverage: Coverage = {
    asOf: "2026-12-21",
    companies: [
      {
        id: "teva",
        ticker: "TEVA",
        name: "Teva Pharmaceutical",
        exchange: "NYSE",
        source: "https://example.com",
        drugs: [
          {
            name: "DEGEVMA",
            applicant: "TEVA",
            application: "761481",
            regulatoryPathway: "BLA 351(k) Interchangeable",
            referenceProduct: "Xgeva",
            approvalDate: "2026-09-25",
            source: "https://example.com/fda",
          },
        ],
        filings: [
          {
            date: "2026-11-05",
            title: "Form 8-K: Phase 3 topline readout expected Q2 2027",
            source: "https://example.com/8k",
          },
          {
            date: "2026-11-04",
            title: "Form 8-K: Phase 3 topline readout update",
            source: "https://example.com/8k-vague",
          },
          {
            date: "2026-11-01",
            title: "Form 4 Insider Transaction",
            source: "https://example.com/form4",
          },
        ],
      },
    ],
    trials: [
      {
        id: "NCT00000001",
        ticker: "teva",
        sponsor: "Teva",
        title: "Upcoming Phase 3 Trial",
        date: "2026-12-01",
        status: "ACTIVE_NOT_RECRUITING",
        phase: "PHASE3",
        source: "https://example.com/ct1",
        conditions: ["Asthma"],
        interventions: ["TEV-12345"],
        completion: "2027-06-30",
        certainty: "ESTIMATED",
      },
      {
        id: "NCT00000002",
        ticker: "teva",
        sponsor: "Teva",
        title: "Completed Phase 2 Trial",
        date: "2026-10-01",
        status: "COMPLETED",
        phase: "PHASE2",
        source: "https://example.com/ct2",
        conditions: ["Migraine"],
        interventions: ["TEV-99999"],
        completion: "2026-05-15",
        certainty: "ACTUAL",
      },
      {
        id: "NCT06952686",
        ticker: "srpt",
        sponsor: "Sarepta",
        title: "Withdrawn Study With Future Estimated Date",
        date: "2026-10-01",
        status: "WITHDRAWN",
        phase: "PHASE3",
        source: "https://example.com/ct3",
        conditions: ["DMD"],
        interventions: ["SRP-001"],
        completion: "2030-11-30",
        certainty: "ESTIMATED",
      },
      {
        id: "NCT00000004",
        ticker: "teva",
        sponsor: "Teva",
        title: "Terminated Study With Future Date",
        date: "2026-10-01",
        status: "TERMINATED",
        phase: "PHASE2",
        source: "https://example.com/ct4",
        conditions: ["Pain"],
        interventions: ["TEV-004"],
        completion: "2028-09-01",
        certainty: "ESTIMATED",
      },
      {
        id: "NCT00000005",
        ticker: "teva",
        sponsor: "Teva",
        title: "Suspended Study",
        date: "2026-11-01",
        status: "SUSPENDED",
        phase: "PHASE2",
        source: "https://example.com/ct5",
        conditions: ["Anxiety"],
        interventions: ["TEV-005"],
        completion: "2028-02-01",
        certainty: "ESTIMATED",
      },
    ],
    prices: {},
  };

  const timeline = buildCatalystTimeline(coverage);
  const byKind = (k: string) => timeline.filter((e) => e.kind === k);

  assert.equal(byKind("primary_completion").length, 1);
  assert.equal(byKind("primary_completion")[0].provenance, "ClinicalTrials.gov Registry");
  assert.equal(byKind("primary_completion")[0].trial?.id, "NCT00000001");

  assert.equal(byKind("expected_readout").length, 1);
  assert.equal(byKind("expected_readout")[0].provenance, "Model-Inferred Window");

  assert.equal(byKind("regulatory_decision").length, 1);
  assert.equal(byKind("regulatory_decision")[0].provenance, "FDA Official Approval");
  assert.match(byKind("regulatory_decision")[0].title, /DEGEVMA.*Xgeva/);

  assert.equal(byKind("company_guided").length, 1);
  assert.equal(byKind("company_guided")[0].provenance, "SEC Filing / Company Disclosure");
  assert.equal(byKind("company_guided")[0].disclosureDate, "2026-11-05");
  assert.ok(byKind("company_guided")[0].targetDate);

  assert.equal(byKind("actual_results").length, 1);
  assert.equal(byKind("actual_results")[0].provenance, "ClinicalTrials.gov Registry");

  assert.equal(byKind("suspended").length, 1);
  assert.equal(byKind("suspended")[0].trial?.id, "NCT00000005");

  // Withdrawn and terminated trials must never appear in any future catalyst list
  assert.equal(timeline.some((e) => e.trial?.id === "NCT06952686"), false);
  assert.equal(timeline.some((e) => e.trial?.id === "NCT00000004"), false);
});
