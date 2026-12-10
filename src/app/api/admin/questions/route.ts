import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const { neonEditorialAdminService } = await import("@/auth/neon-editorial-admin-service");
  const result: EditorialQcmServiceResponse = await neonEditorialAdminService.listQuestions({
    status: url.searchParams.get("status") ?? undefined,
    track: url.searchParams.get("track") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined
  });
  return Response.json(result.body, { status: result.status });
}
