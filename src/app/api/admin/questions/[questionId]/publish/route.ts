import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toResponse(result: EditorialQcmServiceResponse): Response {
  return Response.json(result.body, { status: result.status });
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ questionId: string }> }
): Promise<Response> {
  const { questionId } = await context.params;
  const { neonEditorialQcmService } = await import("@/auth/neon-editorial-service");
  return toResponse(await neonEditorialQcmService.publishQuestion({ questionId }));
}
