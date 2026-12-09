import { describe, expect, it } from "vitest";
import { createNeonEditorialQcmService } from "./editorial-qcm-service";
import type { EditorialReportRepository, EditorialReportTransaction } from "./editorial-report-service";

function repositoryWithRoles(roles: readonly string[]) {
  let transactionCalls = 0;
  const repository: EditorialReportRepository = {
    async withEditorialTransaction<T>(
      operation: (transaction: EditorialReportTransaction) => Promise<T>
    ): Promise<T> {
      transactionCalls++;
      return operation({
      async getRolesForUser() { return roles; },
      async appendQuestionEvent() {},
      async recordQuestionReview() {},
      async listReports(filter) { return { items: [], total: 0, limit: filter.limit, offset: filter.offset }; },
      async getReport() { return null; },
      async getQuestion() { return null; },
      async updateReport() {},
      async updateQuestion() {},
      async appendReportEvent() {}
      });
    }
  };
  return { repository, getTransactionCalls: () => transactionCalls };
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
    expect(db.getTransactionCalls()).toBe(0);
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
    expect(db.getTransactionCalls()).toBe(1);
  });

  it("allows editorial roles to read a paginated queue but denies candidates", async () => {
    const editorDb = repositoryWithRoles(["editor"]);
    const editorService = createNeonEditorialQcmService({
      repository: editorDb.repository,
      authenticator: { async getAuthenticatedUserId() { return "20000000-0000-4000-8000-000000000003"; } }
    });
    const allowed = await editorService.listReports({ status: "open", limit: 10, offset: 0 });
    expect(allowed).toMatchObject({ status: 200, body: { data: { items: [], total: 0, limit: 10, offset: 0 } } });

    const expertDb = repositoryWithRoles(["expert_validator"]);
    const expertService = createNeonEditorialQcmService({
      repository: expertDb.repository,
      authenticator: { async getAuthenticatedUserId() { return "20000000-0000-4000-8000-000000000004"; } }
    });
    expect((await expertService.listReports({})).status).toBe(200);

    const candidateDb = repositoryWithRoles(["candidate"]);
    const candidateService = createNeonEditorialQcmService({
      repository: candidateDb.repository,
      authenticator: { async getAuthenticatedUserId() { return "20000000-0000-4000-8000-000000000005"; } }
    });
    expect(await candidateService.listReports({})).toMatchObject({ status: 403 });
  });

  it("rejects unsupported queue filters before opening a transaction", async () => {
    const db = repositoryWithRoles(["editor"]);
    const service = createNeonEditorialQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return "20000000-0000-4000-8000-000000000006"; } }
    });
    expect(await service.listReports({ status: "all", limit: 10 })).toMatchObject({ status: 400 });
    expect(await service.listReports({ limit: 100 })).toMatchObject({ status: 400 });
    expect(db.getTransactionCalls()).toBe(0);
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
    expect(db.getTransactionCalls()).toBe(0);
  });
});
