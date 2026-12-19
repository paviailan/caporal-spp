import { auth } from "./auth";
import { createBetterAuthServerAuthProvider } from "./better-auth-provider";

/** Trusted server-side identity provider; never import this from a client component. */
export const betterAuthServerAuthProvider = createBetterAuthServerAuthProvider(auth);
