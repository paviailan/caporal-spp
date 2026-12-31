import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request): Promise<Response> {
  const { candidateDiagnosticService } = await getRequestServices(request, "diagnostic");
  const result = await candidateDiagnosticService.getDiagnostic();
  return privateJson(result.body, { status: result.status });
}
export async function POST(request: Request): Promise<Response> {
  const { candidateDiagnosticService } = await getRequestServices(request, "diagnostic");
  let body: unknown;
  try { body = await request.json(); }
  catch {
    return privateJson({ error: { code: "invalid_json", message: "Le corps de la requête doit être un JSON valide." } }, { status: 400 });
  }
  const result = await candidateDiagnosticService.saveDiagnostic(body);
  return privateJson(result.body, { status: result.status });
}
