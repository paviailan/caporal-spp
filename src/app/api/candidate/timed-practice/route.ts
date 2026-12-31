import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function respond(result: { status: number; body: unknown }) {
  return Response.json(result.body, { status: result.status, headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(request: Request) {
  const { candidateTimedPracticeService } = await getRequestServices(request,"timed-practice");
  return respond(await candidateTimedPracticeService.getWorkspace());
}
export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return respond({ status: 415, body: { error: { message: "Format JSON requis." } } });
  let body: unknown;
  try { body = await request.json(); } catch { return respond({ status: 400, body: { error: { message: "Requête JSON invalide." } } }); }
  const { candidateTimedPracticeService } = await getRequestServices(request,"timed-practice");
  return respond(await candidateTimedPracticeService.performAction(body));
}
