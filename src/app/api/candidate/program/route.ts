import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request): Promise<Response> {
  const { candidateProgramProposalService } = await getRequestServices(request, "candidate");
  const result = await candidateProgramProposalService.getLatestProposal();
  return Response.json(result.body, { status: result.status });
}
export async function POST(request: Request): Promise<Response> {
  const { candidateProgramProposalService } = await getRequestServices(request, "candidate");
  const result = await candidateProgramProposalService.generateProposal();
  return Response.json(result.body, { status: result.status });
}
