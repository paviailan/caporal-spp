import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: { params: Promise<{ sessionId: string }> }): Promise<Response> {
  const { sessionId } = await context.params;
  const { candidateDiagnosticSessionService } = await getRequestServices(request, "candidate");
  const result = await candidateDiagnosticSessionService.completeSession(sessionId);
  return Response.json(result.body, { status: result.status });
}
