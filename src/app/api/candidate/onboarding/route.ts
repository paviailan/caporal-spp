import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request): Promise<Response> {
  const { candidateAccountService } = await getRequestServices(request, "candidate");
  const result = await candidateAccountService.getOnboarding();
  return Response.json(result.body, { status: result.status });
}
export async function POST(request: Request): Promise<Response> {
  const { candidateAccountService } = await getRequestServices(request, "candidate");
  let body: unknown;
  try { body = await request.json(); }
  catch {
    return Response.json({ error: { code: "invalid_request", message: "Le corps de la requête doit être un JSON valide." } }, { status: 400 });
  }
  const result = await candidateAccountService.completeOnboarding(body);
  return Response.json(result.body, { status: result.status });
}
