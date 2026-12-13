import { headers } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createServicesFromCloudflareBindings, type CaporalCloudflareBindings } from "./cloudflare-request-services";

function isMissingLocalOpenNextContext(error: unknown): boolean {
  return error instanceof Error
    && error.message.includes("getCloudflareContext has been called without having called")
    && error.message.includes("initOpenNextCloudflareForDev");
}

async function getNodeRequestServices() {
  const [authModule, adminModule, editorialModule, candidateModule] = await Promise.all([
    import("./auth"),
    import("./neon-editorial-admin-service"),
    import("./neon-editorial-service"),
    import("./neon-candidate-service")
  ]);
  return Object.freeze({
    auth: authModule.auth,
    editorialAdminService: adminModule.neonEditorialAdminService,
    editorialQcmService: editorialModule.neonEditorialQcmService,
    candidateQcmService: candidateModule.neonCandidateQcmService
  });
}

/** Request-local Cloudflare services; only the explicit missing local dev context falls back to Node/Neon. */
export async function getRequestServices(request?: Request) {
  let env: unknown;
  try { ({ env } = getCloudflareContext()); }
  catch (error) {
    if (!isMissingLocalOpenNextContext(error)) throw error;
    return getNodeRequestServices();
  }
  return createServicesFromCloudflareBindings(
    env as CaporalCloudflareBindings,
    async () => request ? new Headers(request.headers) : await headers()
  );
}
