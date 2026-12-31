import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import type { RegistryTrial } from "../lib/coverage-types";

const req = createRequire(import.meta.url);
const {
  formatSectorLabel,
  extractConciseLead,
  extractFocusAreas,
  countActiveTrials,
  formatShortDatePreservePrecision,
  selectCompanyMilestones,
} = req("../lib/company-overview.ts") as typeof import("../lib/company-overview");

test("formatSectorLabel converts shouty ALL-CAPS strings into calm editorial labels", () => {
  assert.equal(
    formatSectorLabel("BIOTECHNOLOGY: PHARMACEUTICAL PREPARATIONS"),
    "Biotechnology · Pharmaceutical Preparations",
  );
  assert.equal(
    formatSectorLabel("LIFE SCIENCES; R&D AND AI THERAPEUTICS"),
    "Life Sciences · R&D and AI Therapeutics",
  );
  assert.equal(formatSectorLabel(""), null);
  assert.equal(formatSectorLabel(null), null);
});

test("extractConciseLead returns at most one concise sentence and sets hasMore truthfully", () => {
  const sanofi =
    "Sanofi is an R&D-driven, AI-powered biopharma company committed to improving people's lives and delivering compelling growth. We apply our deep understanding of the immune system to invent medicines.";
  const res = extractConciseLead(sanofi, 155);
  assert.equal(
    res.lead,
    "Sanofi is an R&D-driven, AI-powered biopharma company committed to improving people's lives and delivering compelling growth.",
  );
  assert.equal(res.hasMore, true);

  const short = extractConciseLead("Focuses on rare metabolic disorders.");
  assert.equal(short.lead, "Focuses on rare metabolic disorders.");
  assert.equal(short.hasMore, false);

  const longSingle = extractConciseLead(
    "A biopharmaceutical company developing targeted therapies across oncology, immunology, hematology, neurology, ophthalmology, and rare genetic disorders worldwide with commercial teams in over sixty countries",
    90,
  );
  assert.ok(longSingle.lead.endsWith("…"));
  assert.ok(longSingle.lead.length <= 91);
  assert.equal(longSingle.hasMore, true);
  assert.deepEqual(extractConciseLead("  "), { lead: "", hasMore: false });
});

function makeTrial(overrides: Partial<RegistryTrial>): RegistryTrial {
  return {
    id: "NCT00000001",
    ticker: "sny",
    sponsor: "Sanofi",
    title: "Phase 3 Study",
    date: "2026-12-20",
    status: "RECRUITING",
    phase: "PHASE3",
    source: "https://clinicaltrials.gov/study/NCT00000001",
    conditions: ["Asthma"],
    interventions: ["Dupilumab"],
    completion: "2027-06-15",
    certainty: "ESTIMATED",
    ...overrides,
  };
}

test("extractFocusAreas filters generic healthy labels, deduplicates, and sorts by count", () => {
  const trials = [
    makeTrial({ id: "NCT1", conditions: ["Healthy Volunteers", "Asthma"] }),
    makeTrial({ id: "NCT2", conditions: ["asthma", "CIDP"] }),
    makeTrial({ id: "NCT3", conditions: ["Atopic Dermatitis", "Asthma"] }),
    makeTrial({ id: "NCT4", conditions: ["Multiple Sclerosis", "CIDP"] }),
    makeTrial({ id: "NCT5", conditions: ["Pharmacokinetics", "Normal"] }),
  ];
  assert.deepEqual(extractFocusAreas(trials, 3), [
    "Asthma",
    "CIDP",
    "Atopic Dermatitis",
  ]);
});

test("countActiveTrials and selectCompanyMilestones exclude inactive studies and preserve date precision", () => {
  const trials = [
    makeTrial({ id: "NCT_TERM", status: "TERMINATED", completion: "2027-01-01" }),
    makeTrial({ id: "NCT_DONE", status: "COMPLETED", completion: "2026-09-01" }),
    makeTrial({ id: "NCT_SUSP", status: "SUSPENDED", completion: "2027-02-01" }),
    makeTrial({
      id: "NCT_LATE",
      status: "RECRUITING",
      phase: "PHASE3",
      completion: "2027-08",
      interventions: ["Placebo", "Riliprubart"],
      conditions: ["CIDP"],
    }),
    makeTrial({
      id: "NCT_SOON",
      status: "ACTIVE_NOT_RECRUITING",
      phase: "PHASE2",
      completion: "2027-03-14",
      interventions: ["SAR441566"],
      conditions: ["Psoriasis"],
    }),
  ];
  assert.equal(countActiveTrials(trials), 2);
  const rows = selectCompanyMilestones("sny", trials, "2026-12-31", 4);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].id, "NCT_SOON");
  assert.equal(rows[0].dateLabel, "MAR 14");
  assert.equal(rows[0].primaryAsset, "SAR441566");
  assert.equal(
    rows[0].href,
    "/workspace?view=companies&id=sny&tab=pipeline&trial=NCT_SOON",
  );
  // Month precision strictly preserved without inventing a calendar day
  assert.equal(rows[1].id, "NCT_LATE");
  assert.equal(rows[1].dateLabel, "AUG 2027");
  assert.equal(rows[1].primaryAsset, "Riliprubart");
  assert.equal(formatShortDatePreservePrecision("Q2 2027", 2026), "Q2 2027");
});
