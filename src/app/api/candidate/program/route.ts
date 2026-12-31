import { privateJson } from "@/auth/private-response";
import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request): Promise<Response> {
  const { candidateProgramService } = await getRequestServices(request, "program");
  const result = await candidateProgramService.getProgram();
  return privateJson(result.body, { status: result.status });
}
