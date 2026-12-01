/** Authored example source extracts. Identifiers refer only to this local demonstration. */
export type SourceType =
  | "Registry entry"
  | "Registry amendment"
  | "Sponsor release"
  | "Registered results"
  | "Conference abstract";
export interface ClinicalSource {
  id: string;
  trialId: string;
  date: string;
  type: SourceType;
  title: string;
  excerpt: string;
}
export interface StudyDesign {
  allocation: string;
  masking: string;
  groups: string;
  duration: string;
  secondary: string;
  phase: string;
  start: string;
  primary: string | null;
  completion: string | null;
}
const randomized = {
  allocation: "Randomized, parallel groups",
  masking: "Double-blind",
};
export const designs: Record<string, StudyDesign> = {
  "SB-TR-001": {
    ...randomized,
    groups: "AT-101 with background care vs placebo with background care",
    duration: "24 weeks",
    secondary: "Physical function score",
    phase: "Phase III",
    start: "2025-03-19",
    primary: null,
    completion: null,
  },
  "SB-TR-002": {
    ...randomized,
    groups: "AT-202 vs placebo",
    duration: "16 weeks",
    secondary: "Change in affected skin area",
    phase: "Phase II",
    start: "2026-03-12",
    primary: null,
    completion: null,
  },
  "SB-TR-003": {
    allocation: "Randomized, parallel groups",
    masking: "Open-label",
    groups: "MB-320 plus background care vs background care alone",
    duration: "24 months planned",
    secondary: "Overall survival",
    phase: "Phase III",
    start: "2024-10-08",
    primary: null,
    completion: null,
  },
  "SB-TR-004": {
    ...randomized,
    groups: "VP-108 plus supportive care vs placebo plus supportive care",
    duration: "52 weeks",
    secondary: "Discontinuation due to adverse events",
    phase: "Phase III",
    start: "2023-11-08",
    primary: "2026-03-12",
    completion: "2026-06-04",
  },
  "SB-TR-005": {
    ...randomized,
    groups: "VP-240 vs placebo with stable background therapy",
    duration: "26 weeks",
    secondary: "Change in fasting glucose",
    phase: "Phase II",
    start: "2026-05-05",
    primary: null,
    completion: null,
  },
  "SB-TR-006": {
    allocation: "Single group",
    masking: "Open-label",
    groups: "NB-210 intervention cohort",
    duration: "12 weeks",
    secondary: "Study drug discontinuation",
    phase: "Phase I",
    start: "2026-07-13",
    primary: null,
    completion: null,
  },
  "SB-TR-007": {
    ...randomized,
    groups: "LT-307 vs placebo",
    duration: "24 weeks",
    secondary: "Patient-reported symptom change",
    phase: "Phase III",
    start: "2025-08-05",
    primary: null,
    completion: null,
  },
  "SB-TR-008": {
    allocation: "Single group",
    masking: "Open-label",
    groups: "OL-290 intervention cohort",
    duration: "12 months planned",
    secondary: "Duration of response",
    phase: "Phase II",
    start: "2026-06-09",
    primary: null,
    completion: null,
  },
};

const source = (
  id: string,
  trialId: string,
  date: string,
  type: SourceType,
  title: string,
  excerpt: string,
): ClinicalSource => ({ id, trialId, date, type, title, excerpt });

export const clinicalSources: ClinicalSource[] = [
  source(
    "HZN-01",
    "SB-TR-001",
    "2025-03-19",
    "Registry entry",
    "HORIZON enrollment opens",
    "The example registry entry opened enrollment with a target of 600 adults and a 24-week primary assessment.",
  ),
  source(
    "HZN-02",
    "SB-TR-001",
    "2026-11-24",
    "Registry amendment",
    "HORIZON closes recruitment",
    "The record changed from recruiting to active, not recruiting, and updated enrollment from a target of 600 to 628 enrolled. Follow-up continues.",
  ),
  source(
    "CLR-01",
    "SB-TR-002",
    "2026-03-12",
    "Registry entry",
    "CLEAR study opens",
    "The sponsor listed a randomized study with a 16-week primary assessment and an enrollment target of 160.",
  ),
  source(
    "CLR-02",
    "SB-TR-002",
    "2026-10-14",
    "Registry amendment",
    "CLEAR increases enrollment target",
    "The target increased from 160 to 180. Recruitment remains open. The amendment supplies no efficacy analysis.",
  ),
  source(
    "SPC-01",
    "SB-TR-003",
    "2024-10-08",
    "Registry entry",
    "SPECTRUM begins enrollment",
    "The registry entry describes a two-group first-line oncology study with progression-free survival as its primary endpoint.",
  ),
  source(
    "SPC-02",
    "SB-TR-003",
    "2026-09-11",
    "Registry amendment",
    "SPECTRUM moves into follow-up",
    "The study closed enrollment with 514 participants. Follow-up for progression-free survival continues.",
  ),
  source(
    "SPC-03",
    "SB-TR-003",
    "2026-11-10",
    "Conference abstract",
    "SPECTRUM baseline cohort described",
    "The illustrative abstract describes the enrolled population and planned analyses. No comparative efficacy or safety results were presented.",
  ),
  source(
    "SUM-01",
    "SB-TR-004",
    "2023-11-08",
    "Registry entry",
    "SUMMIT begins enrollment",
    "The study compares VP-108 with placebo over 52 weeks in adults meeting the trial's weight criteria.",
  ),
  source(
    "SUM-02",
    "SB-TR-004",
    "2026-03-12",
    "Registry amendment",
    "SUMMIT primary assessment completes",
    "The last enrolled participant reached the primary assessment window. The record update contains no treatment comparisons.",
  ),
  source(
    "SUM-03",
    "SB-TR-004",
    "2026-06-04",
    "Registry amendment",
    "SUMMIT posts completion date",
    "Follow-up ended with 702 enrolled participants. The registry marked the study completed.",
  ),
  source(
    "SUM-04",
    "SB-TR-004",
    "2026-08-20",
    "Sponsor release",
    "SUMMIT sponsor issues topline summary",
    "The example sponsor release reports a larger average reduction in body weight with VP-108. The subsequent registered summary supplies arm-level figures.",
  ),
  source(
    "SUM-05",
    "SB-TR-004",
    "2026-11-18",
    "Registered results",
    "SUMMIT posts arm-level outcomes",
    "At week 52, mean weight change was −8.4% in the VP-108 arm and −3.1% in the placebo arm. Of 351 participants per arm, 17 and 9 respectively discontinued due to adverse events.",
  ),
  source(
    "FLD-01",
    "SB-TR-005",
    "2026-05-05",
    "Registry entry",
    "FIELD begins recruitment",
    "The registry entry describes a placebo-controlled study on stable background therapy with an enrollment target of 225.",
  ),
  source(
    "FLD-02",
    "SB-TR-005",
    "2026-10-06",
    "Registry amendment",
    "FIELD revises recruitment target",
    "The updated enrollment target is 245. The glycemic endpoint and planned 26-week assessment are unchanged.",
  ),
  source(
    "NTH-01",
    "SB-TR-006",
    "2026-07-13",
    "Registry entry",
    "NORTH opens a safety cohort",
    "The single-group study opened with a target of 54 adults and treatment-emergent adverse events as its primary measure.",
  ),
  source(
    "NTH-02",
    "SB-TR-006",
    "2026-11-04",
    "Sponsor release",
    "NORTH issues site-opening update",
    "The sponsor reported activation of another US study site. Enrollment totals and adverse-event rates were omitted.",
  ),
  source(
    "VST-01",
    "SB-TR-007",
    "2025-08-05",
    "Registry entry",
    "VISTA opens enrollment",
    "The registry entry describes a blinded trial with a skin severity outcome and a target of 420 adults.",
  ),
  source(
    "VST-02",
    "SB-TR-007",
    "2026-11-02",
    "Registry amendment",
    "VISTA completes recruitment",
    "The registry changed from recruiting to active, not recruiting, and recorded 426 enrolled participants. Primary results have yet to be posted.",
  ),
  source(
    "ORB-01",
    "SB-TR-008",
    "2026-06-09",
    "Registry entry",
    "ORBIT opens a recurrent disease cohort",
    "The single-group study opened with objective response rate as its primary endpoint.",
  ),
  source(
    "ORB-02",
    "SB-TR-008",
    "2026-10-22",
    "Registry amendment",
    "ORBIT updates the enrollment target",
    "The target increased from 174 to 192 adults. The recruitment status remains open.",
  ),
];

export function studySources(id: string) {
  return clinicalSources
    .filter((s) => s.trialId === id)
    .sort((a, b) => a.date.localeCompare(b.date));
}
