import { describe, expect, it } from "vitest";
import {
  CandidateQcmRpcError,
  createCandidateQuestionReportRpc,
  issueCandidatePracticeQuestionRpc,
  issueNextCandidatePracticeQuestionRpc,
  moveCandidateQuestionReportIntoReviewRpc,
  resolveCandidateQuestionReportRpc,
  startCandidatePracticeSessionRpc,
  submitCandidatePracticeAnswerRpc,
  type SupabaseServerRpcClient
} from "./candidate-qcm-rpc";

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

function fakeClient(response: unknown, error: { message: string } | null = null) {
  const calls: { functionName: string; args: Record<string, unknown> }[] = [];
  const client: SupabaseServerRpcClient = {
    async rpc(functionName, args) {
      calls.push({ functionName, args });
      return { data: response, error };
    }
  };
  return { client, calls };
}

describe("server-side Supabase QCM RPC adapter", () => {
  it("starts a candidate session using only the trusted authenticated ID", async () => {
    const db = fakeClient([{
      session_id: sessionId, track_id: "external-classic",
      session_status: "active", started_at: now
    }]);
    const result = await startCandidatePracticeSessionRpc(db.client, candidateId, "external-classic");
    expect(db.calls).toEqual([{
      functionName: "start_candidate_practice_session",
      args: { p_candidate_id: candidateId, p_track_id: "external-classic" }
    }]);
    expect(result).toEqual({ id: sessionId, track: "external-classic", status: "active", startedAt: now });
  });

  it("rejects malformed trusted identity before calling Supabase", async () => {
    const db = fakeClient([]);
    await expect(startCandidatePracticeSessionRpc(db.client, "candidate-from-body", "external-classic"))
      .rejects.toThrow("authenticatedCandidateId must be a trusted UUID");
    expect(db.calls).toHaveLength(0);
  });

  it("maps the safe issued-question projection without leaking an answer key", async () => {
    const db = fakeClient([{
      delivery_token: deliveryToken, question_id: questionId, question_version: 2,
      track_id: "external-spv", domain_id: "SPV-INC", chapter_id: "SPV-INC-01",
      learning_objective_id: "SPV-INC-01-OBJ-01", prompt: "Question affichée",
      options: optionIds.map((id, index) => ({ id, text: `Choix ${index + 1}` })),
      difficulty: 3, estimated_seconds: 50, issued_at: now
    }]);
    const result = await issueCandidatePracticeQuestionRpc(db.client, candidateId, sessionId, questionId);
    expect(db.calls[0]).toEqual({
      functionName: "issue_candidate_practice_question",
      args: { p_candidate_id: candidateId, p_session_id: sessionId, p_question_id: questionId }
    });
    expect(result.question).toMatchObject({
      id: questionId, version: 2, track: "external-spv",
      prompt: "Question affichée", difficulty: 3
    });
    expect(JSON.stringify(result)).not.toContain("correctOptionId");
    expect(JSON.stringify(result)).not.toContain("correct_option_id");
    expect(JSON.stringify(result)).not.toContain("explanation");
  });

  it("selects the next question with server-side track and focus filters", async () => {
    const db = fakeClient([{
      delivery_token: deliveryToken, question_id: questionId, question_version: 1,
      track_id: "external-classic", domain_id: "MATH", chapter_id: "MATH-01",
      learning_objective_id: "MATH-01-OBJ-01", prompt: "Question ciblée",
      options: optionIds.map((id, index) => ({ id, text: `Choix ${index + 1}` })),
      difficulty: 2, estimated_seconds: 45, issued_at: now
    }]);
    const result = await issueNextCandidatePracticeQuestionRpc(
      db.client, candidateId, sessionId,
      { domainId: "MATH", chapterId: "MATH-01", difficulty: 2 }
    );
    expect(db.calls).toEqual([{
      functionName: "issue_next_candidate_practice_question",
      args: {
        p_candidate_id: candidateId, p_session_id: sessionId,
        p_domain_id: "MATH", p_chapter_id: "MATH-01", p_difficulty: 2
      }
    }]);
    expect(result?.question).toMatchObject({
      id: questionId, track: "external-classic", chapterId: "MATH-01",
      difficulty: 2, prompt: "Question ciblée"
    });
    expect(JSON.stringify(result)).not.toContain("correct_option_id");
    expect(JSON.stringify(result)).not.toContain("explanation");
  });

  it("returns null when the session has no eligible published question", async () => {
    const db = fakeClient([]);
    await expect(issueNextCandidatePracticeQuestionRpc(db.client, candidateId, sessionId))
      .resolves.toBeNull();
    expect(db.calls[0].functionName).toBe("issue_next_candidate_practice_question");
  });

  it("rejects invalid filters before calling the database", async () => {
    const db = fakeClient([]);
    await expect(issueNextCandidatePracticeQuestionRpc(
      db.client, candidateId, sessionId, { difficulty: 5 as 1 | 2 | 3 | 4 }
    )).rejects.toThrow("difficulty must be between 1 and 4");
    await expect(issueNextCandidatePracticeQuestionRpc(
      db.client, candidateId, sessionId, { chapterId: " ".repeat(3) }
    )).rejects.toThrow("chapterId must contain 1 to 128 characters");
    expect(db.calls).toHaveLength(0);
  });

  it("rejects malformed option lists returned by the database", async () => {
    const db = fakeClient([{
      delivery_token: deliveryToken, question_id: questionId, question_version: 1,
      track_id: "external-classic", domain_id: "MATH", chapter_id: "MATH-01",
      learning_objective_id: "MATH-01-OBJ-01", prompt: "Énoncé",
      options: [{ id: optionIds[0], text: "A" }],
      difficulty: 1, estimated_seconds: 30, issued_at: now
    }]);
    await expect(issueCandidatePracticeQuestionRpc(db.client, candidateId, sessionId, questionId))
      .rejects.toThrow("invalid candidate option list");
  });

  it("maps the database-graded answer and correction", async () => {
    const db = fakeClient([{
      attempt_id: "70000000-0000-4000-8000-000000000001",
      question_id: questionId, question_version: 2, track_id: "external-classic",
      chapter_id: "MATH-01", session_id: sessionId,
      selected_option_id: optionIds[1], is_correct: false, answered_at: now,
      error_category: "calculation", correct_option_id: optionIds[0],
      explanation: "Explication détaillée."
    }]);
    const result = await submitCandidatePracticeAnswerRpc(db.client, {
      authenticatedCandidateId: candidateId, sessionId, deliveryToken,
      selectedOptionId: optionIds[1],
      idempotencyKey: "80000000-0000-4000-8000-000000000001",
      errorCategory: "calculation"
    });
    expect(db.calls[0].functionName).toBe("submit_candidate_practice_answer");
    expect(db.calls[0].args).toMatchObject({
      p_candidate_id: candidateId, p_session_id: sessionId,
      p_delivery_token: deliveryToken, p_selected_option_id: optionIds[1],
      p_error_category: "calculation"
    });
    expect(result).toMatchObject({
      questionId, questionVersion: 2, correct: false,
      errorCategory: "calculation",
      correction: { correctOptionId: optionIds[0], explanation: "Explication détaillée." }
    });
  });

  it("creates a report without allowing a candidate to supply a question snapshot", async () => {
    const db = fakeClient([{
      report_id: reportId, question_id: questionId, question_version: 2,
      category: "incorrect_answer", description: "La réponse me semble fausse.",
      suggested_answer: "Réponse proposée", report_status: "open", created_at: now
    }]);
    const result = await createCandidateQuestionReportRpc(db.client, {
      authenticatedCandidateId: candidateId, sessionId, deliveryToken,
      category: "incorrect-answer", description: "La réponse me semble fausse.",
      suggestedAnswer: "Réponse proposée"
    });
    expect(db.calls[0]).toEqual({
      functionName: "create_candidate_question_report",
      args: {
        p_candidate_id: candidateId, p_session_id: sessionId,
        p_delivery_token: deliveryToken, p_category: "incorrect-answer",
        p_description: "La réponse me semble fausse.",
        p_suggested_answer: "Réponse proposée"
      }
    });
    expect(result).toMatchObject({
      id: reportId, questionId, questionVersion: 2,
      category: "incorrect-answer", status: "open"
    });
    expect(result).not.toHaveProperty("questionPromptSnapshot");
  });

  it("moves an editorial report into review using the trusted actor ID", async () => {
    const db = fakeClient([{
      report_id: reportId, report_status: "in_review", reviewed_at: now
    }]);
    const result = await moveCandidateQuestionReportIntoReviewRpc(db.client, candidateId, reportId);
    expect(db.calls[0]).toEqual({
      functionName: "move_candidate_question_report_into_review",
      args: { p_actor_id: candidateId, p_report_id: reportId }
    });
    expect(result).toEqual({ reportId, status: "in-review", reviewedAt: now });
  });

  it("serializes corrected versions and maps the editorial result", async () => {
    const db = fakeClient([{
      report_id: reportId, report_decision: "corrected", report_status: "resolved",
      question_id: questionId, question_version: 3,
      question_status: "update_needed", resolved_at: now
    }]);
    const correctedVersion = {
      version: 3, prompt: "Nouvel énoncé", explanation: "Nouvelle explication",
      difficulty: 2 as const, estimatedSeconds: 45,
      correctOptionId: optionIds[0],
      options: optionIds.map((id, index) => ({ id, text: `Option ${index + 1}` })),
      sources: [{
        id: "source-1", type: "original-content" as const,
        title: "Source originale", issuer: "Équipe", reference: "TEST-001",
        verifiedAt: "2026-12-06", licenseNote: "Contenu original"
      }]
    };
    const result = await resolveCandidateQuestionReportRpc(db.client, candidateId, reportId, {
      decision: "corrected", adminComment: "Correction validée.", correctedVersion
    });
    expect(db.calls[0].functionName).toBe("resolve_candidate_question_report");
    const serialized = db.calls[0].args.p_corrected_version as {
      prompt: string;
      options: { id: string; text: string }[];
      sources: { type: string; verifiedAt: string }[];
    };
    expect(serialized.prompt).toBe("Nouvel énoncé");
    expect(serialized.options).toEqual(optionIds.map((id, index) => ({ id, text: `Option ${index + 1}` })));
    expect(serialized.sources).toMatchObject([{ type: "original_content", verifiedAt: "2026-12-06" }]);
    expect(result).toMatchObject({
      reportId, decision: "corrected", reportStatus: "resolved",
      questionId, questionVersion: 3, questionStatus: "update-needed"
    });
  });

  it("does not call SQL when a correction omits its corrected version", async () => {
    const db = fakeClient([]);
    await expect(resolveCandidateQuestionReportRpc(db.client, candidateId, reportId, {
      decision: "corrected", adminComment: "Correction validée."
    })).rejects.toThrow("A corrected question version is required");
    expect(db.calls).toHaveLength(0);
  });

  it("does not call SQL when a non-correction includes a corrected version", async () => {
    const db = fakeClient([]);
    const correctedVersion = {
      version: 2, prompt: "Énoncé", explanation: "Explication",
      difficulty: 1 as const, estimatedSeconds: 30,
      correctOptionId: optionIds[0],
      options: optionIds.map((id, index) => ({ id, text: `Option ${index + 1}` })),
      sources: [{
        id: "source-1", type: "original-content" as const,
        title: "Source", issuer: "Équipe", reference: "TEST",
        verifiedAt: "2026-12-06"
      }]
    };
    await expect(resolveCandidateQuestionReportRpc(db.client, candidateId, reportId, {
      decision: "suspended", adminComment: "Suspension", correctedVersion
    })).rejects.toThrow("A corrected version is only allowed for a correction");
    expect(db.calls).toHaveLength(0);
  });

  it("surfaces SQL failures without converting them into success", async () => {
    const db = fakeClient(null, { message: "Only an administrator may suspend a question" });
    await expect(moveCandidateQuestionReportIntoReviewRpc(db.client, candidateId, reportId))
      .rejects.toBeInstanceOf(CandidateQcmRpcError);
  });

  it("rejects empty or malformed RPC result sets", async () => {
    const empty = fakeClient([]);
    await expect(startCandidatePracticeSessionRpc(empty.client, candidateId, "external-classic"))
      .rejects.toThrow("résultat unique valide");
    const malformed = fakeClient([{ session_id: 3 }]);
    await expect(startCandidatePracticeSessionRpc(malformed.client, candidateId, "external-classic"))
      .rejects.toThrow("invalid session_status");
  });
});
