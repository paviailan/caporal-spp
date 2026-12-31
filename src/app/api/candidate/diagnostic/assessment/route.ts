import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function respond(result: { status: number; body: unknown }) {
  return privateJson(result.body, { status: result.status });
}
export async function GET(request: Request) {
  const { candidateObjectiveDiagnosticService } = await getRequestServices(request, "diagnostic");
  return respond(await candidateObjectiveDiagnosticService.getDiagnostic());
}
export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); }
  catch { return respond({ status: 400, body: { error: { code: "invalid_json", message: "Requête JSON invalide." } } }); }
  const { candidateObjectiveDiagnosticService } = await getRequestServices(request, "diagnostic");
  return respond(await candidateObjectiveDiagnosticService.performAction(body));
}
