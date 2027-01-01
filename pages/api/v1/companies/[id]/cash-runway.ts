import type { NextApiRequest, NextApiResponse } from "next";
import { readCoverage } from "../../../../../lib/coverage";
import { buildCatalystTimeline } from "../../../../../lib/catalysts";
import {
  buildForwardCashBudget,
  buildFundingSensitivityMatrix,
  evaluateCatalystFundingCoverage,
  type BurnRateMode,
} from "../../../../../lib/cash-budget";
import { resolveAvailableCashForValuation } from "../../../../../lib/biotech-finance";
import { buildVersionedExportEnvelope } from "../../../../../lib/export-api";

const ALLOWED_MODES = new Set<BurnRateMode>([
  "latest_quarter",
  "trailing_4q_avg",
  "conservative_max_burn",
  "user_defined",
]);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const idRaw = typeof req.query.id === "string" ? req.query.id.trim() : "";
  if (!/^[a-z0-9.-]{1,16}$/i.test(idRaw)) {
    return res.status(400).json({ error: "Invalid company identifier." });
  }
  const modeRaw =
    typeof req.query.burnMode === "string" ? req.query.burnMode.trim() : "latest_quarter";
  const burnMode: BurnRateMode = ALLOWED_MODES.has(modeRaw as BurnRateMode)
    ? (modeRaw as BurnRateMode)
    : "latest_quarter";
  const floorMRaw = Number(req.query.minCashFloorM ?? 0);
  const minCashFloorUsd =
    Number.isFinite(floorMRaw) && floorMRaw >= 0 ? floorMRaw * 1e6 : 0;

  const coverage = await readCoverage();
  const key = idRaw.toUpperCase();
  const company = coverage.companies.find(
    (c) => c.ticker.toUpperCase() === key || c.id.toUpperCase() === key,
  );
  if (!company) {
    return res.status(404).json({ error: `Company '${key}' not found.` });
  }

  const fin = company.financials;
  const cashRes = resolveAvailableCashForValuation({
    cashUsd: fin?.cashUsd ?? null,
    cashDate: fin?.cashDate ?? null,
    cashBasis: fin?.cashBasis ?? null,
    restrictedCashUsd: fin?.restrictedCashUsd ?? null,
    restrictedCashDate: fin?.restrictedCashDate ?? null,
    cashBasisUncertain: fin?.cashBasisUncertain ?? null,
  });
  const stiUsd =
    typeof fin?.shortTermInvUsd === "number" &&
    Number.isFinite(fin.shortTermInvUsd) &&
    fin.shortTermInvUsd > 0
      ? fin.shortTermInvUsd
      : 0;
  const availableLiquidityUsd =
    cashRes.availableCashUsd !== null ? cashRes.availableCashUsd + stiUsd : null;

  const cashStale = Boolean(
    fin?.cashDate &&
      (Date.parse(coverage.asOf + "T00:00:00Z") -
        Date.parse(fin.cashDate.slice(0, 10) + "T00:00:00Z")) /
        86_400_000 >
        180,
  );
  const isOcfStale =
    fin?.ocfIsStale === true || fin?.ocfMethod === "stale_standalone_ocf";

  const budgetInput = {
    asOf: coverage.asOf,
    availableLiquidityUsd,
    cashBasisUncertain: cashRes.uncertain,
    cashStale,
    ocfLatestQUsd: fin?.ocfQUsd ?? null,
    ocf4qAvgUsd: fin?.ocf4qCount === 4 ? (fin?.ocf4qAvgUsd ?? null) : null,
    ocfIsStale: isOcfStale,
    ocfMethod: fin?.ocfMethod ?? null,
    burnMode,
    minCashFloorUsd,
    quarters: 12,
  };

  const base = buildForwardCashBudget(budgetInput, "base");
  const bear = buildForwardCashBudget(budgetInput, "bear");
  const bull = buildForwardCashBudget(budgetInput, "bull");

  const companyTrials = coverage.trials.filter((t) => t.ticker === company.id);
  const upcoming = buildCatalystTimeline({
    asOf: coverage.asOf,
    companies: [company],
    trials: companyTrials,
    prices: {},
  })
    .filter(
      (ev) =>
        (ev.kind === "expected_readout" ||
          ev.kind === "primary_completion" ||
          ev.kind === "company_guided" ||
          ev.kind === "regulatory_decision") &&
        ev.sortDate >= coverage.asOf,
    )
    .slice(0, 6)
    .map((ev) => ({
      id: ev.id,
      title: ev.title,
      date: ev.date,
      kind: ev.kind,
    }));

  const catalystCoverageBase = evaluateCatalystFundingCoverage(
    base,
    upcoming,
    coverage.asOf,
    0,
  );
  const catalystCoverageBear = evaluateCatalystFundingCoverage(
    bear,
    upcoming,
    coverage.asOf,
    6,
  );
  const nextMonths = catalystCoverageBase[0]?.monthsUntilCatalyst ?? null;
  const sensitivityMatrix = buildFundingSensitivityMatrix(
    budgetInput,
    nextMonths,
    [0, 3, 6, 12],
    [0, 10, 20, 50],
  );

  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json(
    buildVersionedExportEnvelope(
      "company_cash_runway",
      coverage.asOf,
      [
        {
          ticker: company.ticker,
          name: company.name,
          provenance: {
            cashDate: fin?.cashDate ?? null,
            cashFiledDate: fin?.cashFiledDate ?? null,
            cashFilingAccn: fin?.cashFilingAccn ?? null,
            cashBasis: fin?.cashBasis ?? null,
            ocfMethod: fin?.ocfMethod ?? null,
            ocfQPeriod: fin?.ocfQPeriod ?? null,
            ocfIsStale: isOcfStale,
          },
          scenarios: { base, bear, bull },
          catalystCoverage: {
            base: catalystCoverageBase,
            bearPlus6mDelay: catalystCoverageBear,
          },
          sensitivityMatrix,
        },
      ],
      { id: company.ticker, burnMode, minCashFloorUsd },
    ),
  );
}
