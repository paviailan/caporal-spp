import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request): Promise<Response> {
  const track = new URL(request.url).searchParams.get("track");
  const { candidateDiagnosticReadinessService } = await getRequestServices(request, "diagnostic");
  const result = await candidateDiagnosticReadinessService.getReadiness(track);
  return Response.json(result.body, { status: result.status });
}
