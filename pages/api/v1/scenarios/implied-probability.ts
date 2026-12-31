import type { NextApiRequest, NextApiResponse } from "next";
import {
  solveMarketImpliedProbability,
  type ImpliedPosInput,
} from "../../../../lib/implied-probability";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const body = (req.body ?? {}) as Partial<ImpliedPosInput>;
  const reqFields: Array<keyof ImpliedPosInput> = [
    "marketCapUsd",
    "otherNetAssetValueUsd",
    "targetSuccessValueUsd",
    "targetFailureValueUsd",
  ];
  for (const field of reqFields) {
    if (typeof body[field] !== "number" || !Number.isFinite(body[field])) {
      return res
        .status(400)
        .json({ error: `Missing or non-finite numeric field '${field}'.` });
    }
  }
  const result = solveMarketImpliedProbability({
    marketCapUsd: body.marketCapUsd!,
    otherNetAssetValueUsd: body.otherNetAssetValueUsd!,
    targetSuccessValueUsd: body.targetSuccessValueUsd!,
    targetFailureValueUsd: body.targetFailureValueUsd!,
    activeClinicalProgramCount:
      typeof body.activeClinicalProgramCount === "number" &&
      Number.isFinite(body.activeClinicalProgramCount) &&
      body.activeClinicalProgramCount >= 1
        ? Math.floor(body.activeClinicalProgramCount)
        : 1,
    historicalBaseRate:
      typeof body.historicalBaseRate === "number" ? body.historicalBaseRate : null,
  });

  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-API-Version", "1.0");
  return res.status(200).json({
    schemaVersion: "1.0",
    resource: "scenario_implied_probability",
    asOf: new Date().toISOString().slice(0, 10),
    result,
  });
}
