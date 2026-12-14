import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request): Promise<Response> {
  const track = new URL(request.url).searchParams.get("track");
  const { candidateDiagnosticService } = await getRequestServices(request, "candidate");
  const result = await candidateDiagnosticService.getReadiness(track);
  return Response.json(result.body, { status: result.status });
}
