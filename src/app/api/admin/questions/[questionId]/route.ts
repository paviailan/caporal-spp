import { getRequestServices } from "@/auth/request-runtime";
import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ questionId: string }> }
): Promise<Response> {
  const { questionId } = await context.params;
  const { editorialAdminService: neonEditorialAdminService } = await getRequestServices(request, "admin");
  const result: EditorialQcmServiceResponse = await neonEditorialAdminService.getQuestion(questionId);
  return Response.json(result.body, { status: result.status });
}
