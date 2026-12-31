import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toResponse(result: EditorialQcmServiceResponse): Response {
  return privateJson(result.body, { status: result.status });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ questionId: string }> }
): Promise<Response> {
  const { questionId } = await context.params;
  const { editorialAdminService } = await getRequestServices(request, "admin");
  return toResponse(await editorialAdminService.getQuestion(questionId));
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
    return privateJson(
      { error: { code: "invalid_json", message: "Le corps de la requête doit être un JSON valide." } },
      { status: 400 }
    );
  }
  const { editorialQcmService } = await getRequestServices(request, "editorial");
  return toResponse(await editorialQcmService.reviewQuestion({ questionId, body }));
}
