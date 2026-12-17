import { getRequestServices } from "@/auth/request-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: { params: Promise<{ proposalId: string }> }): Promise<Response> {
  const { candidateProgramProposalService } = await getRequestServices(request, "candidate");
  const { proposalId } = await context.params;
  const result = await candidateProgramProposalService.approveProposal(proposalId);
  return Response.json(result.body, { status: result.status });
}
