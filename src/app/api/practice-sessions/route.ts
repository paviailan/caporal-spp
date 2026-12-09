import type { NeonCandidateQcmResponse } from "@/planning/neon-candidate-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: { code: "invalid_json", message: "Le corps de la requête doit être un JSON valide." } },
      { status: 400 }
    );
  }
  const { neonCandidateQcmService } = await import("@/auth/neon-candidate-service");
  const result: NeonCandidateQcmResponse = await neonCandidateQcmService.startSession({ body });
  return Response.json(result.body, { status: result.status });
}
