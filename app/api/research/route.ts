import { readCoverage } from "../../../lib/coverage";
export const dynamic = "force-static";
export async function GET() {
  return Response.json(await readCoverage());
}
