import { researchProvider } from "../../../lib/provider";
export const dynamic = "force-static";
export async function GET() {
  return Response.json(await researchProvider.getSnapshot());
}
