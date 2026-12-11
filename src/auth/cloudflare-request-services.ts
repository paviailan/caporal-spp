import { headers } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createHyperdrivePgPool } from "./hyperdrive-pg-pool";
import { createRequestScopedServices } from "./request-scoped-services";

export interface CaporalCloudflareBindings {
  HYPERDRIVE: { connectionString: string };
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
}

function validateBindings(bindings: CaporalCloudflareBindings): void {
  if (!bindings.HYPERDRIVE?.connectionString?.trim()) {
    throw new Error("Cloudflare HYPERDRIVE binding is missing its connection string");
  }
  if (typeof bindings.BETTER_AUTH_SECRET !== "string" || bindings.BETTER_AUTH_SECRET.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters");
  }
  let baseURL: URL;
  try {
    baseURL = new URL(bindings.BETTER_AUTH_URL);
  } catch {
    throw new Error("BETTER_AUTH_URL must be an absolute URL");
  }
  if (baseURL.protocol !== "https:" || baseURL.username || baseURL.password || baseURL.search || baseURL.hash) {
    throw new Error("BETTER_AUTH_URL must be a clean HTTPS URL");
  }
}

/** Pure binding-to-runtime composition, exported for tests and local preview tooling. */
export function createServicesFromCloudflareBindings(
  bindings: CaporalCloudflareBindings,
  getRequestHeaders: () => Promise<Headers>
) {
  validateBindings(bindings);
  const pool = createHyperdrivePgPool(bindings.HYPERDRIVE.connectionString);
  return createRequestScopedServices({
    pool,
    auth: {
      baseURL: bindings.BETTER_AUTH_URL.replace(/\/$/, ""),
      secret: bindings.BETTER_AUTH_SECRET,
      schemaName: "auth"
    },
    getRequestHeaders
  });
}

/**
 * Must be called inside a dynamic request handler, never at module scope.
 * Each invocation gets its own Hyperdrive-backed Client facade and Better Auth
 * instance. No global pool or auth singleton is retained by this module.
 */
export async function createCloudflareRequestServices(request: Request) {
  const { env } = getCloudflareContext();
  const bindings = env as unknown as CaporalCloudflareBindings;
  return createServicesFromCloudflareBindings(
    bindings,
    async () => new Headers(request.headers)
  );
}

/** Local Node.js fallback remains owned by the existing singleton modules. */
export async function getLocalRequestHeaders(): Promise<Headers> {
  return await headers();
}
