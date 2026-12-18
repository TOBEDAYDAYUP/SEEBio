import { clerkClient } from "@clerk/nextjs/server";
import { researchAccess } from "../../../../lib/plan";
import { createClient } from "@supabase/supabase-js";
import { account } from "../../../../lib/account";
import { valid } from "../../../../lib/workspace-state";

function reply(status: number, data: unknown = null) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
async function handle(req: Request) {
  const id = await account();
  if (!id) return reply(401);
  if (req.headers.get("x-workspace-owner") !== id) return reply(403);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return reply(503);
  const billing = process.env.BILLING_ENABLED === "true";
  const plan = billing
    ? (await (await clerkClient()).users.getUser(id)).publicMetadata.plan
    : undefined;
  const { valuationSync } = researchAccess(billing, plan);
  const table = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).from("user_workspace_state");
  if (req.method === "GET") {
    const { data, error } = await table
      .select(
        "watchlist,holdings,screener_presets,chart_drawings,valuation_overrides,preferences,revision",
      )
      .eq("clerk_user_id", id)
      .maybeSingle();
    if (error) return reply(503);
    if (!data) return reply(200, { state: null, revision: 0, valuationSync });
    const { revision, ...state } = data;
    if (!valuationSync) state.valuation_overrides = {};
    return reply(200, { state, revision, valuationSync });
  }
  const body = await req.text();
  if (Buffer.byteLength(body) > 512000) return reply(413);
  let input;
  try {
    input = JSON.parse(body);
  } catch {
    return reply(400);
  }
  if (
    !valid(input?.state) ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 0
  )
    return reply(400);
  const { revision, state } = input;
  // Omit this column entirely on downgrade, preserving the previous Pro snapshot.
  const { valuation_overrides, ...basic } = state;
  const changes = valuationSync ? state : basic;
  const query =
    revision === 0
      ? table.insert({ ...changes, clerk_user_id: id })
      : table
          .update({
            ...changes,
            revision: revision + 1,
            updated_at: new Date().toISOString(),
          })
          .eq("clerk_user_id", id)
          .eq("revision", revision);
  const { data, error } = await query.select("revision").maybeSingle();
  if (error) return reply(error.code === "23505" ? 409 : 503);
  return data ? reply(200, data) : reply(409);
}
export { handle as GET, handle as PUT };
