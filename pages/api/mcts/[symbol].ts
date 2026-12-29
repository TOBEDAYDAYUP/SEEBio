import type { NextApiRequest, NextApiResponse } from "next";
import { openResearchDatabase } from "../../../lib/sqlite";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }
  const symbol = req.query.symbol;
  if (typeof symbol !== "string" || !/^[a-z0-9.-]{1,12}$/i.test(symbol)) {
    return res.status(400).json({ error: "Invalid ticker." });
  }
  const id = symbol.toLowerCase();
  try {
    const db = openResearchDatabase("mcts.sqlite");
    try {
      const rows = db
        .prepare("SELECT * FROM company_mcts WHERE ticker = ?")
        .all(id);
      const numOrNull = (v: unknown) =>
        v === null || v === undefined ? null : Number(v);
      const scenarios: Record<string, unknown> = {};
      for (const r of rows) {
        const status = r.model_status ? String(r.model_status) : "completed";
        const budgetRaw = r.budget_json ? JSON.parse(String(r.budget_json)) : null;
        const excludedRaw = r.excluded_json
          ? JSON.parse(String(r.excluded_json))
          : null;
        const rightsCoverageRaw = r.rights_coverage_json
          ? JSON.parse(String(r.rights_coverage_json))
          : (excludedRaw?.rightsCoverage ?? null);
        scenarios[String(r.scenario)] = {
          modelVersion: r.model_version ? String(r.model_version) : "legacy-v1",
          modelStatus: status,
          statusReason: r.status_reason ? String(r.status_reason) : null,
          asOf: String(r.as_of),
          rollouts: Number(r.rollouts),
          paths: Number(r.paths),
          commercialDcfUsd: Number(r.commercial_dcf_usd),
          cliff5ySalesUsd: Number(r.cliff_5y_sales_usd),
          cashBudgetUsd: numOrNull(r.cash_budget_usd),
          pipelineMctsMeanUsd: numOrNull(r.mcts_mean_usd),
          pipelineMctsSeUsd: numOrNull(r.mcts_se_usd),
          pipelineP10Usd: numOrNull(r.mcts_p10_usd),
          pipelineP50Usd: numOrNull(r.mcts_p50_usd),
          pipelineP90Usd: numOrNull(r.mcts_p90_usd),
          pipelineRnpvPolicyMeanUsd: numOrNull(r.rnpv_mean_usd),
          pipelineRnpvPolicySeUsd: numOrNull(r.rnpv_se_usd),
          pipelineStaticRnpvUsd: numOrNull(r.static_rnpv_usd),
          cashDepletionRatePct: numOrNull(r.ruin_pct),
          rnpvDepletionRatePct: numOrNull(r.rnpv_ruin_pct),
          policyDiffMeanUsd: numOrNull(r.diff_mean_usd),
          policyDiffSeUsd: numOrNull(r.diff_se_usd),
          delayMonthsApplied: r.scenario === "delay" ? 6 : 0,
          delayQuartersRounded: r.scenario === "delay" ? 2 : 0,
          delaySemantics: "once_per_program_current_stage",
          budgetBreakdown: budgetRaw ?? {
            status: r.cash_budget_usd != null ? "ok" : "unavailable_cash",
            cashAvailableUsd: numOrNull(r.cash_available_usd),
            cashDate: r.cash_date ? String(r.cash_date) : null,
            cashPeriod: null,
            cashAgeDays: numOrNull(r.cash_age_days),
            cashStale: r.cash_stale === 1,
            futureDisclosure: false,
            allocationRatio: numOrNull(r.allocation_ratio) ?? 0.45,
            externalFinancingUsd: numOrNull(r.external_financing_usd) ?? 0,
            tightMultiplier: r.scenario === "tight" ? 0.5 : 1.0,
            baseBudgetUsd: null,
            budgetUsd: numOrNull(r.cash_budget_usd),
            assetSalePct: numOrNull(r.asset_sale_pct) ?? 0,
            note: null,
          },
          excludedPrograms: excludedRaw ?? {
            totalTrials: 0,
            excludedInactive: 0,
            excludedHealthyPk: 0,
            excludedComparatorOrBackground: 0,
            excludedThirdPartyOwned: 0,
            excludedVerifiedAssetAssociation: 0,
            excludedInferredSponsorAssociation: 0,
            excludedPartneredUnverifiedSplit: 0,
            excludedUnverifiedOwnership: 0,
            excludedDuplicateStem: 0,
            excludedTruncatedOverCap: 0,
            includedPrograms: 0,
            samples: [],
          },
          rightsCoverage: rightsCoverageRaw,
          containsHypotheticalAssumptions: false,
          hypotheticalProgramCount: 0,
          mctsOptimalAction: String(r.optimal_action),
          programs: JSON.parse(String(r.programs_json)),
        };
      }
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.json({ ticker: id.toUpperCase(), scenarios });
    } finally {
      db.close();
    }
  } catch {
    res.setHeader("Cache-Control", "public, max-age=60");
    return res.json({ ticker: id.toUpperCase(), scenarios: {} });
  }
}
