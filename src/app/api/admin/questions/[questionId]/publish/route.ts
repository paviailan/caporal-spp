import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toResponse(result: EditorialQcmServiceResponse): Response {
  return privateJson(result.body, { status: result.status });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ questionId: string }> }
): Promise<Response> {
  const { questionId } = await context.params;
  const { editorialQcmService: neonEditorialQcmService } = await getRequestServices(request, "editorial");
  return toResponse(await neonEditorialQcmService.publishQuestion({ questionId }));
}
