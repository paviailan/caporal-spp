import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const { neonEditorialAdminService } = await import("@/auth/neon-editorial-admin-service");
  const result: EditorialQcmServiceResponse = await neonEditorialAdminService.getAccess();
  return Response.json(result.body, { status: result.status });
}
