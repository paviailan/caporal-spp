import { createAuthClient } from "better-auth/react";

/** Browser-only Better Auth client; server secrets never enter this module. */
export const authClient = createAuthClient();
