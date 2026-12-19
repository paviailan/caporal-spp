import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toResponse(result: EditorialQcmServiceResponse): Response {
  return Response.json(result.body, { status: result.status });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const { neonEditorialQcmService } = await import("@/auth/neon-editorial-service");
  return toResponse(await neonEditorialQcmService.listReports({
    status: url.searchParams.get("status") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined
  }));
}
