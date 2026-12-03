import type { NextApiRequest, NextApiResponse } from "next";
import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createClient } from "@supabase/supabase-js";
import { readCoverage } from "../../lib/coverage";
export const config = { api: { bodyParser: { sizeLimit: "8kb" } } };
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }
  const key = process.env.AI_PROVIDER_KEY,
    model = process.env.AI_MODEL,
    endpoint = process.env.NEXT_PUBLIC_SUPABASE_URL,
    pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !model || !endpoint || !pub)
    return res
      .status(503)
      .json({ error: "Generative interpretation is unconfigured." });
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token)
    return res
      .status(401)
      .json({ error: "Sign in to generate an interpretation." });
  const question = req.body?.question;
  if (
    typeof question !== "string" ||
    !question.trim() ||
    question.length > 1500
  )
    return res
      .status(400)
      .json({ error: "Enter a question of up to 1,500 characters." });
  try {
    const { data, error } = await createClient(endpoint, pub).auth.getUser(
      token,
    );
    if (error || !data.user)
      return res.status(401).json({ error: "Please sign in again." });
    const coverage = await readCoverage();
    const words: string[] = question.toLowerCase().match(/[a-z0-9-]+/g) || [];
    const issuers = coverage.companies
      .filter(
        (c) =>
          words.includes(c.id) ||
          question.toLowerCase().includes(c.name.toLowerCase()) ||
          c.drugs.some(
            (d) =>
              d.name.length > 2 &&
              question.toLowerCase().includes(d.name.toLowerCase()),
          ),
      )
      .slice(0, 6);
    if (!issuers.length)
      return res
        .status(400)
        .json({ error: "Include a covered stock ticker or company name." });
    const research = issuers.map((c) => ({
      ...c,
      drugs: c.drugs.slice(0, 20),
      trials: coverage.trials.filter((t) => t.ticker === c.id).slice(0, 5),
      lastClose: coverage.prices[c.id]?.at(-1),
    }));
    const provider = createOpenAI({
      apiKey: key,
      baseURL: process.env.AI_PROVIDER_BASE_URL,
    });
    const result = await generateText({
      model: provider.chat(model),
      maxOutputTokens: 600,
      abortSignal: AbortSignal.timeout(25000),
      system:
        "Summarize only the supplied public research snapshot. Cite its source URLs for every substantive observation. State missing evidence. Do not provide investment or medical advice. Distinguish model inferences from supplied values.",
      prompt: JSON.stringify({ question, research }),
    });
    return res.json({ answer: result.text });
  } catch {
    return res
      .status(502)
      .json({ error: "The interpretation provider is unavailable." });
  }
}
