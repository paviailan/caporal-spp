import { describe, expect, it } from "vitest";
import {
  createCandidateQcmService,
  type CandidateQcmServiceDependencies
} from "./candidate-qcm-service";
import type { SupabaseServerRpcClient } from "./candidate-qcm-rpc";

const candidateId = "10000000-0000-4000-8000-000000000001";
const sessionId = "20000000-0000-4000-8000-000000000001";
const deliveryToken = "30000000-0000-4000-8000-000000000001";
const questionId = "40000000-0000-4000-8000-000000000001";
const optionIds = [
  "50000000-0000-4000-8000-000000000001",
  "50000000-0000-4000-8000-000000000002",
  "50000000-0000-4000-8000-000000000003",
  "50000000-0000-4000-8000-000000000004"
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
  const dependencies: CandidateQcmServiceDependencies = {
    authenticator: {
      async getAuthenticatedUserId() {
        authCalls++;
        return options.userId === undefined ? candidateId : options.userId;
      }
    },
    rpcClient
  };
  return { service: createCandidateQcmService(dependencies), calls, getAuthCalls: () => authCalls };
}

describe("candidate QCM application service", () => {
  it("authenticates before parsing request bodies or calling the database", async () => {
    const app = setup({ userId: null });
    const result = await app.service.startSession({ body: { invalid: true } });
    expect(result).toMatchObject({ status: 401, body: { error: { code: "unauthenticated" } } });
    expect(app.getAuthCalls()).toBe(1);
    expect(app.calls).toHaveLength(0);
  });

  it("starts a session with the server-authenticated identity", async () => {
    const app = setup({ response: [{
      session_id: sessionId, track_id: "external-classic",
      session_status: "active", started_at: now
    }] });
    const result = await app.service.startSession({ body: { track: "external-classic" } });
    expect(result).toMatchObject({ status: 201, body: { data: {
      id: sessionId, track: "external-classic", status: "active", startedAt: now
    } } });
    expect(app.calls).toEqual([{
      functionName: "start_candidate_practice_session",
      args: { p_candidate_id: candidateId, p_track_id: "external-classic" }
    }]);
  });

  it("rejects forged identity fields before any RPC call", async () => {
    const app = setup();
    const result = await app.service.startSession({
      body: { track: "external-classic", candidateId: "victim" }
    });
    expect(result).toMatchObject({ status: 400, body: { error: { code: "invalid_request" } } });
    expect(app.calls).toHaveLength(0);
  });

  it("selects and issues the next question with validated optional filters", async () => {
    const app = setup({ response: [{
      delivery_token: deliveryToken, question_id: questionId, question_version: 1,
      track_id: "external-spv", domain_id: "INC", chapter_id: "INC-01",
      learning_objective_id: "INC-01-OBJ-01", prompt: "Question SPV",
      options: optionIds.map((id, index) => ({ id, text: `Choix ${index + 1}` })),
      difficulty: 2, estimated_seconds: 45, issued_at: now
    }] });
    const result = await app.service.nextQuestion({
      sessionId, filters: { domainId: "INC", chapterId: "INC-01", difficulty: 2 }
    });
    expect(result).toMatchObject({ status: 200, body: { data: {
      deliveryToken, question: { id: questionId, track: "external-spv", prompt: "Question SPV" }
    } } });
    expect(app.calls).toEqual([{
      functionName: "issue_next_candidate_practice_question",
      args: {
        p_candidate_id: candidateId, p_session_id: sessionId,
        p_domain_id: "INC", p_chapter_id: "INC-01", p_difficulty: 2
      }
    }]);
  });

  it("returns an explicit exhausted-pool response when no question matches", async () => {
    const app = setup({ response: [] });
    const result = await app.service.nextQuestion({ sessionId });
    expect(result).toMatchObject({ status: 200, body: { data: { question: null } } });
  });

  it("rejects unknown selector filters and malformed session IDs", async () => {
    const app = setup();
    const badFilter = await app.service.nextQuestion({ sessionId, filters: { answerKey: true } });
    expect(badFilter).toMatchObject({ status: 400 });
    const badSession = await app.service.nextQuestion({ sessionId: "not-a-uuid" });
    expect(badSession).toMatchObject({ status: 400 });
    expect(app.calls).toHaveLength(0);
  });

  it("submits a candidate answer without accepting correctness or answer keys from the client", async () => {
    const app = setup({ response: [{
      attempt_id: "60000000-0000-4000-8000-000000000001",
      question_id: questionId, question_version: 1, track_id: "external-classic",
      chapter_id: "MATH-01", session_id: sessionId,
      selected_option_id: optionIds[0], is_correct: true, answered_at: now,
      error_category: null, correct_option_id: optionIds[0], explanation: "Correction"
    }] });
    const result = await app.service.submitAnswer({
      sessionId,
      body: {
        deliveryId: deliveryToken, selectedOptionId: optionIds[0],
        idempotencyKey: "70000000-0000-4000-8000-000000000001"
      }
    });
    expect(result).toMatchObject({ status: 200, body: { data: { correct: true } } });
    expect(app.calls[0].functionName).toBe("submit_candidate_practice_answer");
    expect(app.calls[0].args).not.toHaveProperty("p_is_correct");
    expect(app.calls[0].args).not.toHaveProperty("p_correct_option_id");
  });

  it("submits a report bound to the server-issued delivery", async () => {
    const app = setup({ response: [{
      report_id: "80000000-0000-4000-8000-000000000001",
      question_id: questionId, question_version: 1,
      category: "incorrect_answer", description: "Je pense que la réponse est erronée.",
      suggested_answer: "Autre réponse", report_status: "open", created_at: now
    }] });
    const result = await app.service.submitReport({
      sessionId, deliveryId: deliveryToken,
      body: {
        category: "incorrect-answer",
        description: "Je pense que la réponse est erronée.",
        suggestedAnswer: "Autre réponse"
      }
    });
    expect(result).toMatchObject({ status: 201, body: { data: {
      questionId, questionVersion: 1, status: "open"
    } } });
    expect(app.calls[0].args).toMatchObject({
      p_candidate_id: candidateId, p_session_id: sessionId,
      p_delivery_token: deliveryToken,
      p_suggested_answer: "Autre réponse"
    });
  });

  it("never returns raw database error messages to the caller", async () => {
    const app = setup({ error: { message: "private schema details and SQL statement" } });
    const result = await app.service.startSession({ body: { track: "external-classic" } });
    expect(result).toMatchObject({
      status: 500,
      body: { error: { code: "internal_error", message: "Une erreur interne est survenue. Réessayez ultérieurement." } }
    });
    expect(JSON.stringify(result)).not.toContain("private schema");
  });

  it("maps an inactive session conflict without exposing SQL details", async () => {
    const app = setup({ error: { message: "Candidate practice session is not active" } });
    const result = await app.service.nextQuestion({ sessionId });
    expect(result).toMatchObject({ status: 409, body: { error: { code: "conflict" } } });
  });
});
