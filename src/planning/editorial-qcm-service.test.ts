import { describe, expect, it } from "vitest";
import {
  createEditorialQcmService,
  type EditorialQcmServiceDependencies
} from "./editorial-qcm-service";
import type { SupabaseServerRpcClient } from "./candidate-qcm-rpc";

const actorId = "10000000-0000-4000-8000-000000000001";
const reportId = "20000000-0000-4000-8000-000000000001";
const questionId = "30000000-0000-4000-8000-000000000001";
const optionIds = [
  "40000000-0000-4000-8000-000000000001",
  "40000000-0000-4000-8000-000000000002",
  "40000000-0000-4000-8000-000000000003",
  "40000000-0000-4000-8000-000000000004"
];
const now = "2026-12-06T10:00:00.000Z";

function setup(options: {
  userId?: string | null;
  response?: unknown;
  error?: { message: string } | null;
} = {}) {
  const calls: { functionName: string; args: Record<string, unknown> }[] = [];
  const rpcClient: SupabaseServerRpcClient = {
    async rpc(functionName, args) {
      calls.push({ functionName, args });
      return { data: options.response ?? [], error: options.error ?? null };
    }
  };
  let authCalls = 0;
  const dependencies: EditorialQcmServiceDependencies = {
    authenticator: {
      async getAuthenticatedUserId() {
        authCalls++;
        return options.userId === undefined ? actorId : options.userId;
      }
    },
    rpcClient
  };
  return { service: createEditorialQcmService(dependencies), calls, getAuthCalls: () => authCalls };
}

function correctedVersion() {
  return {
    version: 1,
    prompt: "Combien font 2 + 2 ?",
    explanation: "Deux plus deux font quatre.",
    difficulty: 1,
    estimatedSeconds: 30,
    correctOptionId: optionIds[0],
    options: [
      { id: optionIds[0], text: "4" },
      { id: optionIds[1], text: "3" },
      { id: optionIds[2], text: "5" },
      { id: optionIds[3], text: "6" }
    ],
    sources: [{
      id: "source-1",
      type: "original-content",
      title: "Contenu original",
      issuer: "Équipe pédagogique",
      reference: "TEST-001",
      verifiedAt: "2026-12-06",
      licenseNote: "Création originale"
    }]
  };
}

describe("editorial QCM application service", () => {
  it("authenticates before parsing or calling editorial RPCs", async () => {
    const app = setup({ userId: null });
    const result = await app.service.resolveReport({ reportId, body: null });
    expect(result).toMatchObject({ status: 401, body: { error: { code: "unauthenticated" } } });
    expect(app.getAuthCalls()).toBe(1);
    expect(app.calls).toHaveLength(0);
  });

  it("moves a report into review using the trusted actor identity", async () => {
    const app = setup({ response: [{
      report_id: reportId, report_status: "in_review", reviewed_at: now
    }] });
    const result = await app.service.moveReportIntoReview({ reportId });
    expect(result).toMatchObject({ status: 200, body: { data: {
      reportId, status: "in-review", reviewedAt: now
    } } });
    expect(app.calls).toEqual([{
      functionName: "move_candidate_question_report_into_review",
      args: { p_actor_id: actorId, p_report_id: reportId }
    }]);
  });

  it("rejects malformed report IDs before any RPC call", async () => {
    const app = setup();
    const result = await app.service.moveReportIntoReview({ reportId: "bad-id" });
    expect(result).toMatchObject({ status: 400, body: { error: { code: "invalid_request" } } });
    expect(app.calls).toHaveLength(0);
  });

  it("validates a correction payload and sends a complete new version", async () => {
    const app = setup({ response: [{
      report_id: reportId, report_decision: "corrected", report_status: "resolved",
      question_id: questionId, question_version: 2,
      question_status: "update_needed", resolved_at: now
    }] });
    const result = await app.service.resolveReport({
      reportId,
      body: {
        decision: "corrected",
        adminComment: "Correction validée après vérification.",
        correctedVersion: correctedVersion()
      }
    });
    expect(result).toMatchObject({ status: 200, body: { data: {
      reportId, decision: "corrected", questionId, questionVersion: 2,
      questionStatus: "update-needed"
    } } });
    expect(app.calls[0].functionName).toBe("resolve_candidate_question_report");
    expect(app.calls[0].args).toMatchObject({
      p_actor_id: actorId, p_report_id: reportId, p_decision: "corrected",
      p_admin_comment: "Correction validée après vérification.",
      p_corrected_version: {
        prompt: "Combien font 2 + 2 ?",
        options: [
          { id: optionIds[0], text: "4" },
          { id: optionIds[1], text: "3" },
          { id: optionIds[2], text: "5" },
          { id: optionIds[3], text: "6" }
        ],
        sources: [{ type: "original_content", verifiedAt: "2026-12-06" }]
      }
    });
  });

  it("rejects extra fields and malformed correction options before SQL", async () => {
    const app = setup();
    const extra = await app.service.resolveReport({
      reportId, body: { decision: "rejected", adminComment: "Hors sujet", role: "admin" }
    });
    expect(extra).toMatchObject({ status: 400 });
    const badOptions = correctedVersion();
    badOptions.options = [{ id: optionIds[0], text: "Seul choix" }] as typeof badOptions.options;
    const malformed = await app.service.resolveReport({
      reportId,
      body: { decision: "corrected", adminComment: "Correction", correctedVersion: badOptions }
    });
    expect(malformed).toMatchObject({ status: 400 });
    expect(app.calls).toHaveLength(0);
  });

  it("requires correction data only for a corrected decision", async () => {
    const app = setup();
    const missing = await app.service.resolveReport({
      reportId, body: { decision: "corrected", adminComment: "Correction" }
    });
    const unnecessary = await app.service.resolveReport({
      reportId, body: {
        decision: "suspended", adminComment: "Suspension",
        correctedVersion: correctedVersion()
      }
    });
    expect(missing).toMatchObject({ status: 400 });
    expect(unnecessary).toMatchObject({ status: 400 });
    expect(app.calls).toHaveLength(0);
  });

  it("maps SQL permission errors to 403 without leaking database messages", async () => {
    const app = setup({ error: { message: "Only an administrator may suspend a question" } });
    const result = await app.service.resolveReport({
      reportId, body: { decision: "suspended", adminComment: "Suspension validée." }
    });
    expect(result).toMatchObject({
      status: 403,
      body: { error: { code: "forbidden", message: "Vous ne disposez pas des droits nécessaires pour cette action." } }
    });
    expect(JSON.stringify(result)).not.toContain("administrator");
  });

  it("maps stale report versions to a conflict", async () => {
    const app = setup({ error: { message: "Reported question version is no longer current" } });
    const result = await app.service.resolveReport({
      reportId,
      body: {
        decision: "corrected", adminComment: "Correction",
        correctedVersion: correctedVersion()
      }
    });
    expect(result).toMatchObject({ status: 409, body: { error: { code: "conflict" } } });
  });

  it("does not return raw SQL details for unexpected failures", async () => {
    const app = setup({ error: { message: "private schema internals" } });
    const result = await app.service.moveReportIntoReview({ reportId });
    expect(result).toMatchObject({ status: 500, body: { error: { code: "internal_error" } } });
    expect(JSON.stringify(result)).not.toContain("private schema");
  });
});
