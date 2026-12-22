import { getRequestServices } from "@/auth/request-runtime";
import type { NeonCandidateQcmResponse } from "@/planning/neon-candidate-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const { candidateQcmService } = await getRequestServices(request, "candidate");
  const result: NeonCandidateQcmResponse = await candidateQcmService.listOwnReports();
  return Response.json(result.body, { status: result.status });
}
