import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: { params: Promise<{ sessionId: string }> }): Promise<Response> {
  const { sessionId } = await context.params;
  let body: unknown;
  try { body = await request.json(); }
  catch { return Response.json({ error: { code: "invalid_json", message: "Le corps doit être un JSON valide." } }, { status: 400 }); }
  const { candidateDiagnosticSessionService } = await getRequestServices(request, "candidate");
  const result = await candidateDiagnosticSessionService.submitAnswer(sessionId, body);
  return Response.json(result.body, { status: result.status });
}
