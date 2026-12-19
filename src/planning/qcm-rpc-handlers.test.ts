import { describe, expect, it } from "vitest";
import {
  handleRpcGetNextPracticeQuestion,
  handleRpcStartPracticeSession,
  handleRpcSubmitPracticeAnswer,
  handleRpcSubmitQuestionReport,
  type CandidateQcmRpcHandlerDependencies
} from "./qcm-rpc-handlers";
import type { SupabaseServerRpcClient } from "./candidate-qcm-rpc";

const candidateId = "10000000-0000-4000-8000-000000000001";
const sessionId = "20000000-0000-4000-8000-000000000001";
const deliveryToken = "30000000-0000-4000-8000-000000000001";
const questionId = "40000000-0000-4000-8000-000000000001";
const reportId = "50000000-0000-4000-8000-000000000001";
const optionIds = [
  "60000000-0000-4000-8000-000000000001",
  "60000000-0000-4000-8000-000000000002",
  "60000000-0000-4000-8000-000000000003",
  "60000000-0000-4000-8000-000000000004"
];
const now = "2026-12-06T10:00:00.000Z";

function setup(response: unknown, authenticatedUserId: string | null = candidateId) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let clientCreated = false;
  const client: SupabaseServerRpcClient = {
    async rpc(name, args) {
      calls.push({ name, args });
      return { data: response, error: null };
    }
  };
  const dependencies: CandidateQcmRpcHandlerDependencies = {
    authenticator: { async getAuthenticatedUserId() { return authenticatedUserId; } },
    getRpcClient() {
      clientCreated = true;
      return client;
    }
  };
  return { dependencies, calls, clientCreated: () => clientCreated };
}

describe("authenticated candidate QCM RPC handlers", () => {
  it("does not construct the privileged RPC client before authentication", async () => {
    const test = setup([], null);
    const response = await handleRpcStartPracticeSession(
      { body: { track: "external-classic" } }, test.dependencies
    );
    expect(response).toMatchObject({ status: 401, body: { error: { code: "unauthenticated" } } });
    expect(test.clientCreated()).toBe(false);
    expect(test.calls).toHaveLength(0);
  });

  it("fails closed on a malformed provider identity before constructing the RPC client", async () => {
    const test = setup([], "not-a-uuid");
    const response = await handleRpcStartPracticeSession(
      { body: { track: "external-classic" } }, test.dependencies
    );
    expect(response).toMatchObject({ status: 500, body: { error: { code: "internal_error" } } });
    expect(test.clientCreated()).toBe(false);
    expect(test.calls).toHaveLength(0);
  });

  it("starts a session from the authenticated identity and validated track", async () => {
    const test = setup([{
      session_id: sessionId, track_id: "external-classic",
      session_status: "active", started_at: now
    }]);
    const response = await handleRpcStartPracticeSession(
      { body: { track: "external-classic" } }, test.dependencies
    );
    expect(response).toMatchObject({
      status: 201,
      body: { data: { id: sessionId, track: "external-classic", status: "active" } }
    });
    expect(test.calls[0]).toEqual({
      name: "start_candidate_practice_session",
      args: { p_candidate_id: candidateId, p_track_id: "external-classic" }
    });
  });

  it("returns a safe next-question projection and maps the opaque delivery token", async () => {
    const test = setup([{
      delivery_token: deliveryToken, question_id: questionId, question_version: 1,
      track_id: "external-spv", domain_id: "INC", chapter_id: "INC-01",
      learning_objective_id: "INC-01-OBJ-01", prompt: "Question SPV",
      options: optionIds.map((id, index) => ({ id, text: `Choix ${index + 1}` })),
      difficulty: 2, estimated_seconds: 45, issued_at: now
    }]);
    const response = await handleRpcGetNextPracticeQuestion(
      { sessionId, filters: { domainId: "INC", chapterId: "INC-01", difficulty: 2 } },
      test.dependencies
    );
    expect(response).toMatchObject({
      status: 200,
      body: { data: { deliveryId: deliveryToken, question: { id: questionId, prompt: "Question SPV" } } }
    });
    const serialized = JSON.stringify(response);
    expect(serialized).not.toContain("correct_option_id");
    expect(serialized).not.toContain("correctOptionId");
    expect(serialized).not.toContain("explanation");
    expect(test.calls[0].args).toMatchObject({
      p_candidate_id: candidateId, p_session_id: sessionId,
      p_domain_id: "INC", p_chapter_id: "INC-01", p_difficulty: 2
    });
  });

  it("returns 404 when no published question remains for the filter", async () => {
    const test = setup([]);
    const response = await handleRpcGetNextPracticeQuestion(
      { sessionId, filters: { chapterId: "INC-99" } }, test.dependencies
    );
    expect(response).toMatchObject({
      status: 404,
      body: { error: { code: "no_question_available" } }
    });
  });

  it("rejects malformed filters before calling the RPC", async () => {
    const test = setup([]);
    const response = await handleRpcGetNextPracticeQuestion(
      { sessionId, filters: { difficulty: 5 } }, test.dependencies
    );
    expect(response).toMatchObject({ status: 400, body: { error: { code: "invalid_request" } } });
    expect(test.calls).toHaveLength(0);
  });

  it("rejects unknown filter fields rather than silently ignoring them", async () => {
    const test = setup([]);
    const response = await handleRpcGetNextPracticeQuestion(
      { sessionId, filters: { track: "external-classic" } }, test.dependencies
    );
    expect(response).toMatchObject({ status: 400 });
    expect(test.calls).toHaveLength(0);
  });

  it("submits a candidate answer without accepting correctness from the request", async () => {
    const test = setup([{
      attempt_id: "70000000-0000-4000-8000-000000000001",
      question_id: questionId, question_version: 1, track_id: "external-classic",
      chapter_id: "MATH-01", session_id: sessionId, selected_option_id: optionIds[0],
      is_correct: true, answered_at: now, error_category: null,
      correct_option_id: optionIds[0], explanation: "Correction serveur."
    }]);
    const response = await handleRpcSubmitPracticeAnswer(
      {
        sessionId,
        body: {
          deliveryId: deliveryToken, selectedOptionId: optionIds[0],
          idempotencyKey: "80000000-0000-4000-8000-000000000001",
          correctness: false
        }
      },
      test.dependencies
    );
    expect(response).toMatchObject({ status: 400 });
    expect(test.calls).toHaveLength(0);
  });

  it("returns the database-calculated correction for a valid answer", async () => {
    const test = setup([{
      attempt_id: "70000000-0000-4000-8000-000000000001",
      question_id: questionId, question_version: 1, track_id: "external-classic",
      chapter_id: "MATH-01", session_id: sessionId, selected_option_id: optionIds[0],
      is_correct: true, answered_at: now, error_category: null,
      correct_option_id: optionIds[0], explanation: "Correction serveur."
    }]);
    const response = await handleRpcSubmitPracticeAnswer(
      {
        sessionId,
        body: {
          deliveryId: deliveryToken, selectedOptionId: optionIds[0],
          idempotencyKey: "80000000-0000-4000-8000-000000000001"
        }
      },
      test.dependencies
    );
    expect(response).toMatchObject({
      status: 200,
      body: { data: { correct: true, correction: { explanation: "Correction serveur." } } }
    });
    expect(test.calls[0].args).not.toHaveProperty("p_is_correct");
  });

  it("creates a question report from the candidate's issued delivery", async () => {
    const test = setup([{
      report_id: reportId, question_id: questionId, question_version: 1,
      category: "incorrect_answer", description: "La réponse semble erronée.",
      suggested_answer: "Réponse proposée", report_status: "open", created_at: now
    }]);
    const response = await handleRpcSubmitQuestionReport(
      {
        sessionId, deliveryId: deliveryToken,
        body: {
          category: "incorrect-answer",
          description: "La réponse semble erronée.",
          suggestedAnswer: "Réponse proposée"
        }
      },
      test.dependencies
    );
    expect(response).toMatchObject({
      status: 201,
      body: { data: { id: reportId, questionVersion: 1, status: "open" } }
    });
    expect(test.calls[0].args).toMatchObject({
      p_candidate_id: candidateId, p_session_id: sessionId,
      p_delivery_token: deliveryToken, p_suggested_answer: "Réponse proposée"
    });
  });

  it("maps SQL conflicts to a safe HTTP response without leaking database details", async () => {
    const client: SupabaseServerRpcClient = {
      async rpc() {
        return { data: null, error: { message: "Candidate practice session is not active; SQLSTATE 23514" } };
      }
    };
    const dependencies: CandidateQcmRpcHandlerDependencies = {
      authenticator: { async getAuthenticatedUserId() { return candidateId; } },
      getRpcClient() { return client; }
    };
    const response = await handleRpcGetNextPracticeQuestion({ sessionId }, dependencies);
    expect(response).toMatchObject({
      status: 409,
      body: { error: { code: "conflict", message: "Cette opération n'est plus possible dans l'état actuel de la session." } }
    });
    expect(JSON.stringify(response)).not.toContain("SQLSTATE");
  });
});
