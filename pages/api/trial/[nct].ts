import type { NextApiRequest, NextApiResponse } from "next";

export type StudyDetail = {
  nctId: string;
  briefTitle: string;
  officialTitle: string | null;
  briefSummary: string | null;
  studyType: string | null;
  phases: string[];
  overallStatus: string | null;
  enrollment: { count: number | null; type: string | null } | null;
  design: {
    allocation?: string;
    interventionModel?: string;
    primaryPurpose?: string;
    masking?: string;
  } | null;
  arms: { label: string; type: string; description?: string; interventions?: string[] }[];
  interventions: { name: string; type: string; description?: string }[];
  primaryOutcomes: { measure: string; timeFrame?: string }[];
  secondaryOutcomes: { measure: string; timeFrame?: string }[];
  eligibility: {
    sex?: string;
    minimumAge?: string;
    maximumAge?: string;
    healthyVolunteers?: boolean;
    criteria?: string;
  } | null;
  startDate: string | null;
  primaryCompletionDate: string | null;
  leadSponsor: string | null;
  collaborators: string[];
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }
  const nct = req.query.nct;
  if (typeof nct !== "string" || !/^NCT\d{8}$/i.test(nct)) {
    return res.status(400).json({ error: "Invalid NCT identifier." });
  }
  const id = nct.toUpperCase();
  try {
    const r = await fetch(`https://clinicaltrials.gov/api/v2/studies/${id}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return res.status(r.status).json({ error: "Registry lookup failed." });
    const raw = await r.json();
    const p = raw.protocolSection || {};
    const idMod = p.identificationModule || {};
    const statusMod = p.statusModule || {};
    const descMod = p.descriptionModule || {};
    const designMod = p.designModule || {};
    const armMod = p.armsInterventionsModule || {};
    const outMod = p.outcomesModule || {};
    const eligMod = p.eligibilityModule || {};
    const sponMod = p.sponsorCollaboratorsModule || {};

    const payload: StudyDetail = {
      nctId: idMod.nctId || id,
      briefTitle: idMod.briefTitle || id,
      officialTitle: idMod.officialTitle || null,
      briefSummary: descMod.briefSummary || null,
      studyType: designMod.studyType || null,
      phases: designMod.phases || [],
      overallStatus: statusMod.overallStatus || null,
      enrollment: designMod.enrollmentInfo
        ? {
            count: designMod.enrollmentInfo.count ?? null,
            type: designMod.enrollmentInfo.type ?? null,
          }
        : null,
      design: designMod.designInfo
        ? {
            allocation: designMod.designInfo.allocation,
            interventionModel: designMod.designInfo.interventionModel,
            primaryPurpose: designMod.designInfo.primaryPurpose,
            masking: designMod.designInfo.maskingInfo?.masking,
          }
        : null,
      arms: (armMod.armGroups || []).map((a: Record<string, unknown>) => ({
        label: String(a.label || ""),
        type: String(a.type || ""),
        description: a.description ? String(a.description) : undefined,
        interventions: Array.isArray(a.interventionNames)
          ? a.interventionNames.map(String)
          : undefined,
      })),
      interventions: (armMod.interventions || []).map((x: Record<string, unknown>) => ({
        name: String(x.name || ""),
        type: String(x.type || ""),
        description: x.description ? String(x.description) : undefined,
      })),
      primaryOutcomes: (outMod.primaryOutcomes || [])
        .slice(0, 6)
        .map((o: Record<string, unknown>) => ({
          measure: String(o.measure || ""),
          timeFrame: o.timeFrame ? String(o.timeFrame) : undefined,
        })),
      secondaryOutcomes: (outMod.secondaryOutcomes || [])
        .slice(0, 4)
        .map((o: Record<string, unknown>) => ({
          measure: String(o.measure || ""),
          timeFrame: o.timeFrame ? String(o.timeFrame) : undefined,
        })),
      eligibility: eligMod
        ? {
            sex: eligMod.sex,
            minimumAge: eligMod.minimumAge,
            maximumAge: eligMod.maximumAge,
            healthyVolunteers: eligMod.healthyVolunteers,
            criteria: eligMod.eligibilityCriteria,
          }
        : null,
      startDate: statusMod.startDateStruct?.date || null,
      primaryCompletionDate: statusMod.primaryCompletionDateStruct?.date || null,
      leadSponsor: sponMod.leadSponsor?.name || null,
      collaborators: (sponMod.collaborators || []).map((c: Record<string, unknown>) =>
        String(c.name || ""),
      ),
    };
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.json(payload);
  } catch {
    return res.status(503).json({ error: "ClinicalTrials.gov unavailable." });
  }
}
