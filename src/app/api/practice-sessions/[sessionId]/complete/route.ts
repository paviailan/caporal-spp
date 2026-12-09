import type { NeonCandidateQcmResponse } from "@/planning/neon-candidate-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> }
): Promise<Response> {
  const { sessionId } = await context.params;
  const { neonCandidateQcmService } = await import("@/auth/neon-candidate-service");
  const result: NeonCandidateQcmResponse = await neonCandidateQcmService.completeSession({ sessionId });
  return Response.json(result.body, { status: result.status });
}
