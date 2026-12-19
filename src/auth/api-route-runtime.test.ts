import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const API_ROUTES = [
  ["auth/[...all]/route.ts", ["auth", "auth"]],
  ["admin/access/route.ts", "admin"],
  ["admin/question-reports/route.ts", "editorial"],
  ["admin/question-reports/[reportId]/resolve/route.ts", "editorial"],
  ["admin/question-reports/[reportId]/review/route.ts", "editorial"],
  ["admin/questions/route.ts", "admin"],
  ["admin/questions/[questionId]/route.ts", ["admin", "editorial"]],
  ["admin/questions/[questionId]/publish/route.ts", "editorial"],
  ["admin/questions/[questionId]/reviews/route.ts", "editorial"],
  ["candidate/progress/route.ts", "candidate"],
  ["candidate/onboarding/route.ts", ["candidate", "candidate"]],
  ["candidate/diagnostic/route.ts", ["diagnostic", "diagnostic"]],
  ["candidate/diagnostic/readiness/route.ts", "diagnostic"],
  ["candidate/program/route.ts", "program"],
  ["candidate/program/generate/route.ts", "program"],
  ["candidate/program/decision/route.ts", "program"],
  ["practice-sessions/route.ts", ["candidate", "candidate"]],
  ["practice-sessions/[sessionId]/abandon/route.ts", "candidate"],
  ["practice-sessions/[sessionId]/answers/route.ts", "candidate"],
  ["practice-sessions/[sessionId]/complete/route.ts", "candidate"],
  ["practice-sessions/[sessionId]/questions/next/route.ts", "candidate"],
  ["practice-sessions/[sessionId]/questions/[deliveryId]/reports/route.ts", "candidate"]
] as const;

describe("Cloudflare API route runtime wiring", () => {
  it.each(API_ROUTES)("%s resolves the expected request-scoped service", (relativePath, scopes) => {
    const source = readFileSync(resolve(process.cwd(), "src/app/api", relativePath), "utf8");

    expect(source).toContain('import { getRequestServices } from "@/auth/request-runtime";');
    expect(source).toContain('export const runtime = "nodejs";');
    expect(source).toContain('export const dynamic = "force-dynamic";');

    const handlers = source.match(/export async function /g) ?? [];
    const expectedScopes: readonly string[] = typeof scopes === "string" ? [scopes] : scopes;

    expect(handlers.length).toBeGreaterThan(0);
    expect(expectedScopes).toHaveLength(handlers.length);
    for (const scope of new Set(expectedScopes)) {
      const actualCount = source.split('getRequestServices(request, "' + scope + '")').length - 1;
      const expectedCount = expectedScopes.filter(value => value === scope).length;
      expect(actualCount).toBe(expectedCount);
    }
  });
});
