import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function respond(result: { status: number; body: unknown }) {
  return privateJson(result.body, { status: result.status });
}
export async function GET(request: Request) {
  const { candidatePhysicalPracticeService } = await getRequestServices(request,"physical-practice");
  return respond(await candidatePhysicalPracticeService.getWorkspace());
}
export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return respond({ status: 415, body: { error: { message: "Format JSON requis." } } });
  let body: unknown;
  try { body = await request.json(); } catch { return respond({ status: 400, body: { error: { message: "Requête JSON invalide." } } }); }
  const { candidatePhysicalPracticeService } = await getRequestServices(request,"physical-practice");
  return respond(await candidatePhysicalPracticeService.performAction(body));
}
