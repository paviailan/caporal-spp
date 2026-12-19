import { toNextJsHandler } from "better-auth/next-js";
import { getRequestServices } from "@/auth/request-runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Defer loading the server auth instance until a request arrives. This keeps
 * build-time route analysis independent from private runtime credentials.
 */
export async function GET(request: Request): Promise<Response> {
  const { auth } = await getRequestServices(request, "auth");
  return toNextJsHandler(auth).GET(request);
}

export async function POST(request: Request): Promise<Response> {
  const { auth } = await getRequestServices(request, "auth");
  return toNextJsHandler(auth).POST(request);
}
