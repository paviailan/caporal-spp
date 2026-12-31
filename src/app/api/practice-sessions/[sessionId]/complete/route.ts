import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
import type { NeonCandidateQcmResponse } from "@/planning/neon-candidate-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
): Promise<Response> {
  const { sessionId } = await context.params;
  const { candidateQcmService: neonCandidateQcmService } = await getRequestServices(request, "candidate");
  const result: NeonCandidateQcmResponse = await neonCandidateQcmService.completeSession({ sessionId });
  return privateJson(result.body, { status: result.status });
}
