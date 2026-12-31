import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
import type { EditorialQcmServiceResponse } from "@/planning/editorial-qcm-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const { editorialAdminService: neonEditorialAdminService } = await getRequestServices(request, "admin");
  const result: EditorialQcmServiceResponse = await neonEditorialAdminService.getAccess();
  return privateJson(result.body, { status: result.status });
}
