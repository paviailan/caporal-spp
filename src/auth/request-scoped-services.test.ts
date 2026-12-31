import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { createRequestScopedServices } from "./request-scoped-services";

function createPool(): Pool {
  return {
    connect: vi.fn()
  } as unknown as Pool;
}

const authConfiguration = {
  baseURL: "https://caporal.example.test",
  secret: "test-secret-with-at-least-thirty-two-characters",
  schemaName: "auth"
};

describe("request-scoped auth services", () => {
  it("creates isolated Better Auth and service instances for each request", () => {
    const firstPool = createPool();
    const secondPool = createPool();
    const firstHeaders = vi.fn(async () => new Headers());
    const secondHeaders = vi.fn(async () => new Headers());

    const first = createRequestScopedServices({
      pool: firstPool,
      auth: authConfiguration,
      getRequestHeaders: firstHeaders
    });
    const second = createRequestScopedServices({
      pool: secondPool,
      auth: authConfiguration,
      getRequestHeaders: secondHeaders
    });

    expect(first.auth).not.toBe(second.auth);
    expect(first.authenticator).not.toBe(second.authenticator);
    expect(first.candidateQcmService).not.toBe(second.candidateQcmService);
    expect(first.candidateAccountService).not.toBe(second.candidateAccountService);
    expect(first.candidateDiagnosticService).not.toBe(second.candidateDiagnosticService);
    expect(first.candidateObjectiveDiagnosticService).not.toBe(second.candidateObjectiveDiagnosticService);
    expect(first.candidateDiagnosticReadinessService).not.toBe(second.candidateDiagnosticReadinessService);
    expect(first.candidateLessonService).not.toBe(second.candidateLessonService);
    expect(first.candidatePhysicalPracticeService).not.toBe(second.candidatePhysicalPracticeService);
    expect(first.candidateOralPracticeService).not.toBe(second.candidateOralPracticeService);
    expect(first.candidateTimedPracticeService).not.toBe(second.candidateTimedPracticeService);
    expect(first.candidateProgramService).not.toBe(second.candidateProgramService);
    expect(first.editorialQcmService).not.toBe(second.editorialQcmService);
    expect(first.editorialAdminService).not.toBe(second.editorialAdminService);
    expect(first).not.toBe(second);
    expect(firstPool.connect).not.toHaveBeenCalled();
    expect(secondPool.connect).not.toHaveBeenCalled();
  });

  it("uses the request header provider supplied for that service instance", async () => {
    const getRequestHeaders = vi.fn(async () => new Headers({
      cookie: "better-auth.session_token=request-one"
    }));
    const services = createRequestScopedServices({
      pool: createPool(),
      auth: authConfiguration,
      getRequestHeaders
    });

    expect(services.authenticator).toBeDefined();
    expect(getRequestHeaders).not.toHaveBeenCalled();
  });
});
