import { authPool } from "./auth";
import { betterAuthServerAuthProvider } from "./server-auth-provider";
import { createNeonEditorialAdminService } from "./neon-editorial-admin-service-factory";

export { createNeonEditorialAdminService } from "./neon-editorial-admin-service-factory";

/** Existing Node.js singleton retained for the local runtime. */
export const neonEditorialAdminService = createNeonEditorialAdminService(authPool, betterAuthServerAuthProvider);
