import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
import type { NeonCandidateQcmResponse } from "@/planning/neon-candidate-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string; deliveryId: string }> }
): Promise<Response> {
  const { sessionId, deliveryId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return privateJson(
      { error: { code: "invalid_json", message: "Le corps de la requête doit être un JSON valide." } },
      { status: 400 }
    );
  }
  const { candidateQcmService: neonCandidateQcmService } = await getRequestServices(request, "candidate");
  const result: NeonCandidateQcmResponse = await neonCandidateQcmService.submitReport({
    sessionId, deliveryId, body
  });
  return privateJson(result.body, { status: result.status });
}
