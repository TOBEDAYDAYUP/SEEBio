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
      const scenarios: Record<string, unknown> = {};
      for (const r of rows) {
        scenarios[String(r.scenario)] = {
          asOf: String(r.as_of),
          rollouts: Number(r.rollouts),
          paths: Number(r.paths),
          commercialDcfUsd: Number(r.commercial_dcf_usd),
          cliff5ySalesUsd: Number(r.cliff_5y_sales_usd),
          cashBudgetUsd: Number(r.cash_budget_usd),
          pipelineMctsMeanUsd: Number(r.mcts_mean_usd),
          pipelineMctsSeUsd: Number(r.mcts_se_usd),
          pipelineP10Usd: Number(r.mcts_p10_usd),
          pipelineP50Usd: Number(r.mcts_p50_usd),
          pipelineP90Usd: Number(r.mcts_p90_usd),
          pipelineRnpvPolicyMeanUsd: Number(r.rnpv_mean_usd),
          pipelineRnpvPolicySeUsd:
            r.rnpv_se_usd != null ? Number(r.rnpv_se_usd) : 0,
          pipelineStaticRnpvUsd: Number(r.static_rnpv_usd),
          cashDepletionRatePct: Number(r.ruin_pct),
          rnpvDepletionRatePct:
            r.rnpv_ruin_pct != null ? Number(r.rnpv_ruin_pct) : 0,
          policyDiffMeanUsd:
            r.diff_mean_usd != null ? Number(r.diff_mean_usd) : 0,
          policyDiffSeUsd: r.diff_se_usd != null ? Number(r.diff_se_usd) : 0,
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
