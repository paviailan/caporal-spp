import { describe, expect, it } from "vitest";
import { sampleClassicArithmeticQuestions } from "../content/sample-classic-arithmetic";
import { getTrackPedagogicalCatalog } from "./catalog";
import { publishBankQuestion } from "./question-bank";
import {
  createCandidateQuestionDelivery,
  gradeIssuedCandidateAnswer
} from "./candidate-question";
import type { BankQuestion } from "./question-bank";

const catalog = getTrackPedagogicalCatalog("external-classic");

function publishedQuestion(): BankQuestion {
  const draft = sampleClassicArithmeticQuestions[0];
  return publishBankQuestion({
    ...draft,
    reviews: [
      { stage: "source", decision: "approved", reviewerId: "editor-1", reviewedAt: "2026-12-04" },
      { stage: "pedagogical", decision: "approved", reviewerId: "editor-2", reviewedAt: "2026-12-04" }
    ]
  }, catalog);
}

function delivery(question = publishedQuestion()) {
  return createCandidateQuestionDelivery(question, catalog, {
    sessionId: "session-123",
    issuedAt: "2026-12-05T08:00:00.000Z"
  });
}

describe("candidate question delivery", () => {
  it("projects only candidate-safe fields and omits the answer key and editorial data", () => {
    const result = delivery();
    expect(result.question).toMatchObject({
      id: "Q-CLASSIC-MATH01-001",
      version: 1,
      track: "external-classic",
      chapterId: "MATH-01"
    });
    expect(result.question.options).toHaveLength(4);
    const serialized = JSON.stringify(result.question);
    for (const forbidden of ["correctOptionId", "explanation", "sources", "reviews", "licenseNote"]) {
      expect(serialized).not.toContain(forbidden);
    }
    expect(result.issuance).toEqual({
      questionId: "Q-CLASSIC-MATH01-001",
      questionVersion: 1,
      track: "external-classic",
      chapterId: "MATH-01",
      sessionId: "session-123",
      issuedAt: "2026-12-05T08:00:00.000Z"
    });
  });

  it("does not issue draft questions", () => {
    expect(() => createCandidateQuestionDelivery(
      sampleClassicArithmeticQuestions[0],
      catalog,
      { sessionId: "session-123", issuedAt: "2026-12-05T08:00:00.000Z" }
    )).toThrow(/Only currently published/);
  });

  it("requires a real session ID and canonical ISO timestamp", () => {
    const question = publishedQuestion();
    expect(() => createCandidateQuestionDelivery(question, catalog, {
      sessionId: "  ", issuedAt: "2026-12-05T08:00:00.000Z"
    })).toThrow(/session ID/);
    expect(() => createCandidateQuestionDelivery(question, catalog, {
      sessionId: "session-123", issuedAt: "2026-02-30T08:00:00.000Z"
    })).toThrow(/ISO timestamp/);
  });
});

describe("grade issued candidate answer", () => {
  it("calculates correctness server-side and returns the correction only after submission", () => {
    const question = publishedQuestion();
    const issued = delivery(question);
    const result = gradeIssuedCandidateAnswer(question, issued.issuance, {
      selectedOptionId: "A",
      attemptId: "attempt-1",
      sessionId: "session-123",
      answeredAt: "2026-12-05T08:01:00.000Z"
    });
    expect(result.attempt).toMatchObject({
      questionId: question.id,
      questionVersion: 1,
      track: "external-classic",
      chapterId: "MATH-01",
      selectedOptionId: "A",
      correct: true
    });
    expect(result.correction).toMatchObject({
      selectedOptionId: "A",
      correctOptionId: "A",
      correct: true
    });
    expect(result.correction.explanation).toBe(question.versions[0].explanation);
  });

  it("records an incorrect answer and its optional error category", () => {
    const question = publishedQuestion();
    const issued = delivery(question);
    const result = gradeIssuedCandidateAnswer(question, issued.issuance, {
      selectedOptionId: "B",
      attemptId: "attempt-2",
      sessionId: "session-123",
      answeredAt: "2026-12-05T08:01:00.000Z",
      errorCategory: "calculation"
    });
    expect(result.attempt).toMatchObject({ correct: false, errorCategory: "calculation" });
    expect(result.correction).toMatchObject({
      selectedOptionId: "B",
      correctOptionId: "A",
      correct: false
    });
  });

  it("grades the exact version that was issued even if a newer version is now current", () => {
    const original = publishedQuestion();
    const issued = delivery(original);
    const version2 = {
      ...original.versions[0],
      version: 2,
      prompt: "Énoncé corrigé",
      correctOptionId: "B"
    };
    const updated: BankQuestion = {
      ...original,
      status: "update-needed",
      currentVersion: 2,
      versions: [...original.versions, version2],
      reviews: []
    };
    const result = gradeIssuedCandidateAnswer(updated, issued.issuance, {
      selectedOptionId: "A",
      attemptId: "attempt-old-version",
      sessionId: "session-123",
      answeredAt: "2026-12-05T08:01:00.000Z"
    });
    expect(result.attempt.questionVersion).toBe(1);
    expect(result.correction.correctOptionId).toBe("A");
  });

  it("rejects a question or session that does not match the server-side issuance record", () => {
    const question = publishedQuestion();
    const issued = delivery(question);
    expect(() => gradeIssuedCandidateAnswer(
      { ...question, id: "OTHER-QUESTION" },
      issued.issuance,
      { selectedOptionId: "A", attemptId: "a1", sessionId: "session-123", answeredAt: "2026-12-05T08:01:00.000Z" }
    )).toThrow(/does not match/);
    expect(() => gradeIssuedCandidateAnswer(question, issued.issuance, {
      selectedOptionId: "A", attemptId: "a2", sessionId: "another-session", answeredAt: "2026-12-05T08:01:00.000Z"
    })).toThrow(/candidate session/);
  });

  it("rejects unknown options, invalid dates, and answers before issue", () => {
    const question = publishedQuestion();
    const issued = delivery(question);
    expect(() => gradeIssuedCandidateAnswer(question, issued.issuance, {
      selectedOptionId: "Z", attemptId: "a1", sessionId: "session-123", answeredAt: "2026-12-05T08:01:00.000Z"
    })).toThrow(/does not belong/);
    expect(() => gradeIssuedCandidateAnswer(question, issued.issuance, {
      selectedOptionId: "A", attemptId: "a2", sessionId: "session-123", answeredAt: "2026-12-05T07:59:00.000Z"
    })).toThrow(/predate/);
    expect(() => gradeIssuedCandidateAnswer(question, issued.issuance, {
      selectedOptionId: "A", attemptId: "a3", sessionId: "session-123", answeredAt: "not-a-date"
    })).toThrow(/ISO timestamp/);
  });

  it("rejects error categories on correct answers and suspended questions", () => {
    const question = publishedQuestion();
    const issued = delivery(question);
    expect(() => gradeIssuedCandidateAnswer(question, issued.issuance, {
      selectedOptionId: "A", attemptId: "a1", sessionId: "session-123",
      answeredAt: "2026-12-05T08:01:00.000Z", errorCategory: "calculation"
    })).toThrow(/only be attached/);
    expect(() => gradeIssuedCandidateAnswer(
      { ...question, status: "suspended" },
      issued.issuance,
      { selectedOptionId: "A", attemptId: "a2", sessionId: "session-123", answeredAt: "2026-12-05T08:01:00.000Z" }
    )).toThrow(/suspended or archived/);
  });

  it("requires a non-empty attempt ID", () => {
    const question = publishedQuestion();
    const issued = delivery(question);
    expect(() => gradeIssuedCandidateAnswer(question, issued.issuance, {
      selectedOptionId: "A", attemptId: " ", sessionId: "session-123", answeredAt: "2026-12-05T08:01:00.000Z"
    })).toThrow(/Attempt ID/);
  });
});
