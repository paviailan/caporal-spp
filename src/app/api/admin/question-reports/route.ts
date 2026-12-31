import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toResponse(result: EditorialQcmServiceResponse): Response {
  return privateJson(result.body, { status: result.status });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const { editorialQcmService: neonEditorialQcmService } = await getRequestServices(request, "editorial");
  return toResponse(await neonEditorialQcmService.listReports({
    status: url.searchParams.get("status") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined
  }));
}
