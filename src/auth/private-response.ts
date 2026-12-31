/** Authenticated application responses (including errors) must not be stored
 * by browsers or shared caches. `force-dynamic` prevents Next.js route caching
 * but does not, by itself, set the HTTP Cache-Control privacy directive. */
export function privateJson(body: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "private, no-store");
  return Response.json(body, { ...init, headers });
}
