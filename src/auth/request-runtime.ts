import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createServicesFromCloudflareBindings, type CaporalCloudflareBindings } from "./cloudflare-request-services";

type RuntimeServices = ReturnType<typeof createServicesFromCloudflareBindings>;
type ServiceScope = "auth" | "admin" | "editorial" | "candidate" | "diagnostic" | "program" | "timed-practice" | "oral-practice" | "physical-practice" | "lessons" | "annales" | "full-mock" | "content-reports" | "content-beta" | "beta-mock";
type ScopedServices = {
  auth: Pick<RuntimeServices, "auth">;
  admin: Pick<RuntimeServices, "editorialAdminService">;
  editorial: Pick<RuntimeServices, "editorialQcmService">;
  candidate: Pick<RuntimeServices, "candidateQcmService" | "candidateAccountService">;
  diagnostic: Pick<RuntimeServices, "candidateDiagnosticService" | "candidateDiagnosticReadinessService" | "candidateObjectiveDiagnosticService">;
  program: Pick<RuntimeServices, "candidateProgramService">;
  "timed-practice": Pick<RuntimeServices, "candidateTimedPracticeService">;
  "oral-practice": Pick<RuntimeServices, "candidateOralPracticeService">;
  "physical-practice": Pick<RuntimeServices, "candidatePhysicalPracticeService">;
  lessons: Pick<RuntimeServices, "candidateLessonService">;
  annales: Pick<RuntimeServices, "candidateAnnaleService">;
  "full-mock": Pick<RuntimeServices, "candidateFullMockService">;
  "content-reports": Pick<RuntimeServices,"contentReportService">;
  "content-beta": Pick<RuntimeServices,"contentBetaService">;
  "beta-mock": Pick<RuntimeServices,"candidateBetaMockService">;
};

function isMissingLocalOpenNextContext(error: unknown): boolean {
  return error instanceof Error
    && error.message.includes("without having called")
    && error.message.includes("initOpenNextCloudflareForDev");
}

/** Import only the Node singleton required by this route; route tests and local paths stay isolated. */
async function getNodeRequestServices<S extends ServiceScope>(scope: S): Promise<ScopedServices[S]> {
  switch (scope) {
    case "auth": {
      const module = await import("./auth");
      return { auth: module.auth } as ScopedServices[S];
    }
    case "admin": {
      const module = await import("./neon-editorial-admin-service");
      return { editorialAdminService: module.neonEditorialAdminService } as ScopedServices[S];
    }
    case "editorial": {
      const module = await import("./neon-editorial-service");
      return { editorialQcmService: module.neonEditorialQcmService } as ScopedServices[S];
    }
    case "candidate": {
      const module = await import("./neon-candidate-service");
      return { candidateQcmService: module.neonCandidateQcmService, candidateAccountService: module.neonCandidateAccountService } as ScopedServices[S];
    }
    case "diagnostic": {
      const module = await import("./neon-candidate-diagnostic-service");
      return { candidateDiagnosticService: module.neonCandidateDiagnosticService, candidateDiagnosticReadinessService: module.neonCandidateDiagnosticReadinessService, candidateObjectiveDiagnosticService: module.neonCandidateObjectiveDiagnosticService } as ScopedServices[S];
    }
    case "content-beta": {
      const module=await import("./neon-content-beta-service");
      return {contentBetaService:module.neonContentBetaService} as ScopedServices[S];
    }
    case "content-reports": {
      const module=await import("./neon-content-report-service");
      return {contentReportService:module.neonContentReportService} as ScopedServices[S];
    }
    case "beta-mock": {
      const module=await import("./neon-candidate-beta-mock-service");
      return {candidateBetaMockService:module.neonCandidateBetaMockService} as ScopedServices[S];
    }
    case "full-mock": {
      const module = await import("./neon-candidate-full-mock-service");
      return { candidateFullMockService: module.neonCandidateFullMockService } as ScopedServices[S];
    }
    case "annales": {
      const module = await import("./neon-candidate-annale-service");
      return { candidateAnnaleService: module.neonCandidateAnnaleService } as ScopedServices[S];
    }
    case "lessons": {
      const module = await import("./neon-candidate-lesson-service");
      return { candidateLessonService: module.neonCandidateLessonService } as ScopedServices[S];
    }
    case "physical-practice": {
      const module = await import("./neon-candidate-physical-practice-service");
      return { candidatePhysicalPracticeService: module.neonCandidatePhysicalPracticeService } as ScopedServices[S];
    }
    case "oral-practice": {
      const module = await import("./neon-candidate-oral-practice-service");
      return { candidateOralPracticeService: module.neonCandidateOralPracticeService } as ScopedServices[S];
    }
    case "timed-practice": {
      const module = await import("./neon-candidate-timed-practice-service");
      return { candidateTimedPracticeService: module.neonCandidateTimedPracticeService } as ScopedServices[S];
    }
    case "program": {
      const module = await import("./neon-candidate-program-service");
      return { candidateProgramService: module.neonCandidateProgramService } as ScopedServices[S];
    }
  }
  throw new Error(`Unsupported request service scope: ${scope}`);
}

export function getRequestServices(request: Request, scope: "auth"): Promise<ScopedServices["auth"]>;
export function getRequestServices(request: Request, scope: "admin"): Promise<ScopedServices["admin"]>;
export function getRequestServices(request: Request, scope: "editorial"): Promise<ScopedServices["editorial"]>;
export function getRequestServices(request: Request, scope: "candidate"): Promise<ScopedServices["candidate"]>;
export function getRequestServices(request: Request, scope: "diagnostic"): Promise<ScopedServices["diagnostic"]>;
export function getRequestServices(request: Request, scope: "beta-mock"): Promise<ScopedServices["beta-mock"]>;
export function getRequestServices(request: Request, scope: "content-beta"): Promise<ScopedServices["content-beta"]>;
export function getRequestServices(request: Request, scope: "content-reports"): Promise<ScopedServices["content-reports"]>;
export function getRequestServices(request: Request, scope: "full-mock"): Promise<ScopedServices["full-mock"]>;
export function getRequestServices(request: Request, scope: "annales"): Promise<ScopedServices["annales"]>;
export function getRequestServices(request: Request, scope: "lessons"): Promise<ScopedServices["lessons"]>;
export function getRequestServices(request: Request, scope: "physical-practice"): Promise<ScopedServices["physical-practice"]>;
export function getRequestServices(request: Request, scope: "oral-practice"): Promise<ScopedServices["oral-practice"]>;
export function getRequestServices(request: Request, scope: "timed-practice"): Promise<ScopedServices["timed-practice"]>;
export function getRequestServices(request: Request, scope: "program"): Promise<ScopedServices["program"]>;

/**
 * Resolves services for exactly one incoming API request.
 * Cloudflare Workers must have valid bindings; only the explicit missing
 * OpenNext local-dev-context error falls back to the existing Node/Neon path.
 * Binding/configuration errors in a real Worker are intentionally propagated.
 */
export async function getRequestServices(
  request: Request,
  scope: ServiceScope
): Promise<RuntimeServices | ScopedServices[ServiceScope]> {
  let env: unknown;
  try { ({ env } = getCloudflareContext()); }
  catch (error) {
    if (!isMissingLocalOpenNextContext(error)) throw error;
    return getNodeRequestServices(scope);
  }
  return createServicesFromCloudflareBindings(
    env as CaporalCloudflareBindings,
    async () => new Headers(request.headers)
  );
}
