import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toResponse(result: EditorialQcmServiceResponse): Response {
  return Response.json(result.body, { status: result.status });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ questionId: string }> }
): Promise<Response> {
  const { questionId } = await context.params;
  const { neonEditorialAdminService } = await import("@/auth/neon-editorial-admin-service");
  return toResponse(await neonEditorialAdminService.getQuestion(questionId));
}

export async function POST(
  request: Request,
  context: { params: Promise<{ questionId: string }> }
): Promise<Response> {
  const { questionId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: { code: "invalid_json", message: "Le corps de la requête doit être un JSON valide." } },
      { status: 400 }
    );
  }
  const { neonEditorialQcmService } = await import("@/auth/neon-editorial-service");
  return toResponse(await neonEditorialQcmService.reviewQuestion({ questionId, body }));
}
