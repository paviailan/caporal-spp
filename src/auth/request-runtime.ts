import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createServicesFromCloudflareBindings, type CaporalCloudflareBindings } from "./cloudflare-request-services";
type RuntimeServices = ReturnType<typeof createServicesFromCloudflareBindings>;
type ServiceScope = "auth" | "admin" | "editorial" | "candidate";
type ScopedServices = {
  auth: Pick<RuntimeServices, "auth">;
  admin: Pick<RuntimeServices, "editorialAdminService">;
  editorial: Pick<RuntimeServices, "editorialQcmService">;
  candidate: Pick<RuntimeServices, "candidateQcmService" | "candidateAccountService" | "candidateDiagnosticService" | "candidateDiagnosticSessionService" | "candidateProgramProposalService">;
};
function isMissingLocalOpenNextContext(error: unknown): boolean {
  return error instanceof Error && error.message.includes("without having called") && error.message.includes("initOpenNextCloudflareForDev");
}
async function getNodeRequestServices<S extends ServiceScope>(scope: S): Promise<ScopedServices[S]> {
  switch (scope) {
    case "auth": { const module = await import("./auth"); return { auth: module.auth } as ScopedServices[S]; }
    case "admin": { const module = await import("./neon-editorial-admin-service"); return { editorialAdminService: module.neonEditorialAdminService } as ScopedServices[S]; }
    case "editorial": { const module = await import("./neon-editorial-service"); return { editorialQcmService: module.neonEditorialQcmService } as ScopedServices[S]; }
    case "candidate": {
      const module = await import("./neon-candidate-service");
      return { candidateQcmService: module.neonCandidateQcmService, candidateAccountService: module.neonCandidateAccountService, candidateDiagnosticService: module.neonCandidateDiagnosticService, candidateDiagnosticSessionService: module.neonCandidateDiagnosticSessionService, candidateProgramProposalService: module.neonCandidateProgramProposalService } as ScopedServices[S];
    }
  }
  throw new Error("Unsupported request service scope: " + scope);
}
export function getRequestServices(request: Request, scope: "auth"): Promise<ScopedServices["auth"]>;
export function getRequestServices(request: Request, scope: "admin"): Promise<ScopedServices["admin"]>;
export function getRequestServices(request: Request, scope: "editorial"): Promise<ScopedServices["editorial"]>;
export function getRequestServices(request: Request, scope: "candidate"): Promise<ScopedServices["candidate"]>;
export async function getRequestServices(request: Request, scope: ServiceScope): Promise<RuntimeServices | ScopedServices[ServiceScope]> {
  let env: unknown;
  try { ({ env } = getCloudflareContext()); }
  catch (error) { if (!isMissingLocalOpenNextContext(error)) throw error; return getNodeRequestServices(scope); }
  return createServicesFromCloudflareBindings(env as CaporalCloudflareBindings, async () => new Headers(request.headers));
}
