import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request): Promise<Response> {
  const { candidateProgramService } = await getRequestServices(request, "program");
  const result = await candidateProgramService.getWeeklyReview();
  return Response.json(result.body, { status: result.status, headers: { "cache-control":"private, no-store" } });
}
