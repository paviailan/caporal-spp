import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const { editorialAdminService: neonEditorialAdminService } = await getRequestServices(request, "admin");
  const result: EditorialQcmServiceResponse = await neonEditorialAdminService.listQuestions({
    status: url.searchParams.get("status") ?? undefined,
    track: url.searchParams.get("track") ?? undefined,
    domainId:url.searchParams.get("domainId")??undefined,
    chapterId:url.searchParams.get("chapterId")??undefined,
    objectiveId:url.searchParams.get("objectiveId")??undefined,
    order:url.searchParams.get("order")??undefined,
    unpublishedOnly:url.searchParams.get("unpublishedOnly")??undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined
  });
  return privateJson(result.body, { status: result.status });
}
