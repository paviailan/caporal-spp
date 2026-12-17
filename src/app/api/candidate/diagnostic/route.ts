import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request): Promise<Response> {
  const { candidateDiagnosticSessionService } = await getRequestServices(request, "candidate");
  const result = await candidateDiagnosticSessionService.getActiveSession();
  return Response.json(result.body, { status: result.status });
}
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try { body = await request.json(); }
  catch { return Response.json({ error: { code: "invalid_json", message: "Le corps doit être un JSON valide." } }, { status: 400 }); }
  const track = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).track : undefined;
  const { candidateDiagnosticSessionService } = await getRequestServices(request, "candidate");
  const result = await candidateDiagnosticSessionService.startSession(track);
  return Response.json(result.body, { status: result.status });
}
