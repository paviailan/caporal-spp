import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ questionId: string }> }
): Promise<Response> {
  const { questionId } = await context.params;
  const { neonEditorialAdminService } = await import("@/auth/neon-editorial-admin-service");
  const result: EditorialQcmServiceResponse = await neonEditorialAdminService.getQuestion(questionId);
  return Response.json(result.body, { status: result.status });
}
