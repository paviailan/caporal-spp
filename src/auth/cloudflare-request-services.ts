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

