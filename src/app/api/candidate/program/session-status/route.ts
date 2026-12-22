import { getRequestServices } from "@/auth/request-runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const { candidateProgramService } = await getRequestServices(request, "program");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: { code: "invalid_json", message: "Le corps de la requête doit être un JSON valide." } },
      { status: 400 }
    );
  }
  const result = await candidateProgramService.updateSessionStatus(body);
  return Response.json(result.body, { status: result.status });
}
