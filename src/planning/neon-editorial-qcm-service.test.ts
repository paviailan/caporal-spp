import { describe, expect, it, vi } from "vitest";
import { createNeonEditorialQcmService } from "./editorial-qcm-service";
import type { EditorialReportRepository, EditorialReportTransaction } from "./editorial-report-service";

function repositoryWithRoles(roles: readonly string[]) {
  const withEditorialTransaction = vi.fn(async <T>(
    operation: (transaction: EditorialReportTransaction) => Promise<T>
  ): Promise<T> => {
    return operation({
      async getRolesForUser() { return roles; },
      async getReport() { return null; },
      async getQuestion() { return null; },
      async updateReport() {},
      async updateQuestion() {},
      async appendReportEvent() {}
    });
  });
  const repository: EditorialReportRepository = { withEditorialTransaction };
  return { repository, withEditorialTransaction };
}

describe("Neon editorial QCM application service", () => {
  it("returns 401 without a Better Auth server session", async () => {
    const db = repositoryWithRoles(["editor"]);
    const service = createNeonEditorialQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return null; } }
    });
    const result = await service.moveReportIntoReview({ reportId: "20000000-0000-4000-8000-000000000001" });
    expect(result).toMatchObject({ status: 401, body: { error: { code: "unauthenticated" } } });
    expect(db.withEditorialTransaction).not.toHaveBeenCalled();
  });

  it("returns 403 for a candidate and never trusts a role from request input", async () => {
    const db = repositoryWithRoles(["candidate"]);
    const service = createNeonEditorialQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return "20000000-0000-4000-8000-000000000002"; } }
    });
    const result = await service.moveReportIntoReview({
      reportId: "20000000-0000-4000-8000-000000000001"
    });
    expect(result).toMatchObject({ status: 403, body: { error: { code: "forbidden" } } });
    expect(db.withEditorialTransaction).toHaveBeenCalledOnce();
  });

  it("rejects malformed or client-extended resolution payloads before opening a transaction", async () => {
    const db = repositoryWithRoles(["editor"]);
    const service = createNeonEditorialQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return "20000000-0000-4000-8000-000000000003"; } }
    });
    const malformedId = await service.resolveReport({ reportId: "bad-id", body: {} });
    const forgedRole = await service.resolveReport({
      reportId: "20000000-0000-4000-8000-000000000001",
      body: { decision: "rejected", adminComment: "Hors sujet", role: "admin" }
    });
    expect(malformedId).toMatchObject({ status: 400 });
    expect(forgedRole).toMatchObject({ status: 400 });
    expect(db.withEditorialTransaction).not.toHaveBeenCalled();
  });
});
