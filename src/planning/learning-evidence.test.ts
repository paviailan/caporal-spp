import { describe, expect, it } from "vitest";
import { getOfficialMockExamPolicyRecord } from "./official-exam-policy";
import { createMockExamSession, recordMockExamAnswer, submitMockExam } from "./mock-exam-session";
import { gradeMockExamSession, type PrivateMockExamQuestionVersion } from "./mock-exam-grading";
import { buildCandidateLearningSnapshot, mergeMockExamLearningEvidence } from "./learning-evidence";
import type { CandidatePracticeQuestion } from "./question-selection";
import type { PracticeAttempt } from "./practice-session";

function candidate(id: string, chapterId: string): CandidatePracticeQuestion {
  return {
    id, version: 1, track: "external-classic", domainId: "maths", chapterId,
    learningObjectiveId: `${chapterId}-OBJ-01`, prompt: `Énoncé ${id}`,
    options: [{ id: "A", text: "Choix A" }, { id: "B", text: "Choix B" },
      { id: "C", text: "Choix C" }, { id: "D", text: "Choix D" }],
    difficulty: 2, estimatedSeconds: 45
  };
}

function createResult() {
  const policy = getOfficialMockExamPolicyRecord("external-classic");
  const [textPart, mathPart] = policy.parts;
  const q1 = candidate("READ-Q1", "TEXT-01");
  const q2 = candidate("MATH-Q1", "MATH-01");
  const privateVersions: PrivateMockExamQuestionVersion[] = [q1, q2].map(question => ({
    ...question, status: "published", correctOptionId: "B",
    explanation: "Explication de correction."
  }));
  let session = createMockExamSession({
    id: "exam-learning-42",
    startedAt: "2026-12-05T08:00:00.000Z",
    policy,
    questionsByPart: { [textPart.id]: [q1], [mathPart.id]: [q2] }
  });
  session = recordMockExamAnswer(session, {
    questionId: q1.id, selectedOptionId: "B", answeredAt: "2026-12-05T08:10:00.000Z"
  });
  session = recordMockExamAnswer(session, {
    questionId: q2.id, selectedOptionId: "A", answeredAt: "2026-12-05T09:10:00.000Z"
  });
  session = submitMockExam(session, "2026-12-05T09:30:00.000Z");
  return gradeMockExamSession({ session, privateQuestionVersions: privateVersions });
}

const chapters = [
  { chapterId: "TEXT-01", importance: 5 as const },
  { chapterId: "MATH-01", importance: 4 as const },
  { chapterId: "MATH-02", importance: 3 as const }
];

function oldAttempt(): PracticeAttempt {
  return {
    id: "practice:before",
    questionId: "OLD-Q",
    questionVersion: 1,
    track: "external-classic",
    chapterId: "MATH-02",
    difficulty: 1,
    sessionId: "practice-session-1",
    selectedOptionId: "A",
    correct: true,
    answeredAt: "2026-12-04T10:00:00.000Z"
  };
}

describe("mock exam learning evidence integration", () => {
  it("adds finalized exam attempts to the existing candidate progress", () => {
    const result = createResult();
    const snapshot = buildCandidateLearningSnapshot({
      track: "external-classic",
      existingAttempts: [oldAttempt()],
      examResult: result,
      chapters,
      today: "2026-12-05"
    });
    expect(snapshot.attempts).toHaveLength(3);
    expect(snapshot.progress.totalAttempts).toBe(3);
    expect(snapshot.progress.correctAttempts).toBe(2);
    expect(snapshot.progress.accuracyPercent).toBe(67);
    expect(snapshot.insertedAttemptIds).toEqual([
      "exam:exam-learning-42:MATH-Q1",
      "exam:exam-learning-42:READ-Q1"
    ]);
    expect(snapshot.progress.chapterAssessments.find(item => item.chapterId === "TEXT-01")?.validAttemptCount).toBe(1);
    expect(snapshot.progress.chapterAssessments.find(item => item.chapterId === "MATH-01")?.accuracyPercent).toBe(0);
    expect(snapshot.progress.chapterAssessments.find(item => item.chapterId === "MATH-02")?.accuracyPercent).toBe(100);
  });

  it("is idempotent when the same exam result is processed twice", () => {
    const result = createResult();
    const first = mergeMockExamLearningEvidence([oldAttempt()], result);
    const second = mergeMockExamLearningEvidence(first.attempts, result);
    expect(second.attempts).toHaveLength(3);
    expect(second.insertedAttemptIds).toEqual([]);
    expect(second.alreadyRecordedAttemptIds).toEqual([
      "exam:exam-learning-42:MATH-Q1",
      "exam:exam-learning-42:READ-Q1"
    ]);
  });

  it("does not duplicate exam attempts when rebuilding a snapshot after a retry", () => {
    const result = createResult();
    const first = buildCandidateLearningSnapshot({
      track: "external-classic", existingAttempts: [], examResult: result, chapters, today: "2026-12-05"
    });
    const retry = buildCandidateLearningSnapshot({
      track: "external-classic", existingAttempts: first.attempts, examResult: result, chapters, today: "2026-12-05"
    });
    expect(retry.attempts).toHaveLength(first.attempts.length);
    expect(retry.progress.totalAttempts).toBe(first.progress.totalAttempts);
    expect(retry.insertedAttemptIds).toEqual([]);
  });

  it("rejects reuse of an attempt ID with a different answer or score", () => {
    const result = createResult();
    const original = result.learningAttempts[0];
    const conflict = { ...original, selectedOptionId: "D" };
    expect(() => mergeMockExamLearningEvidence([conflict], result)).toThrow(/ID conflict/);
    expect(() => mergeMockExamLearningEvidence([{ ...original, correct: !original.correct }], result)).toThrow(/ID conflict/);
  });

  it("rejects attempts from another candidate track", () => {
    const result = createResult();
    expect(() => mergeMockExamLearningEvidence([{
      ...oldAttempt(), track: "external-spv"
    }], result)).toThrow(/different exam track/);
  });

  it("rejects an exam result that belongs to a different candidate track", () => {
    const result = createResult();
    expect(() => buildCandidateLearningSnapshot({
      track: "external-spv", existingAttempts: [], examResult: result, chapters, today: "2026-12-05"
    })).toThrow(/different candidate track/);
  });

  it("rejects attempts attached to another exam session or forged IDs", () => {
    const result = createResult();
    const forged = {
      ...result,
      learningAttempts: [{ ...result.learningAttempts[0], sessionId: "another-session" }]
    };
    expect(() => mergeMockExamLearningEvidence([], forged)).toThrow(/does not belong/);
    const forgedId = {
      ...result,
      learningAttempts: [{ ...result.learningAttempts[0], id: "manual-attempt" }]
    };
    expect(() => mergeMockExamLearningEvidence([], forgedId)).toThrow(/does not belong/);
  });

  it("rejects attempts with a timestamp different from exam finalization", () => {
    const result = createResult();
    const forged = {
      ...result,
      learningAttempts: [{ ...result.learningAttempts[0], answeredAt: "2026-12-05T09:00:00.000Z" }]
    };
    expect(() => mergeMockExamLearningEvidence([], forged)).toThrow(/timestamp/);
  });

  it("does not add unanswered or invalidated questions as learning attempts", () => {
    const result = createResult();
    expect(result.learningAttempts).toHaveLength(2);
    expect(result.learningAttempts.every(attempt => !attempt.invalidated && !attempt.technicalInterruption)).toBe(true);
    expect(result.learningAttempts.some(attempt => attempt.questionId === "UNANSWERED")).toBe(false);
  });

  it("rejects duplicate IDs in the existing evidence ledger", () => {
    const attempt = oldAttempt();
    expect(() => mergeMockExamLearningEvidence([attempt, { ...attempt }], createResult()))
      .toThrow(/duplicate attempt ID/);
  });

  it("does not mutate the existing ledger or grading result", () => {
    const existing = [oldAttempt()];
    const result = createResult();
    const existingBefore = JSON.stringify(existing);
    const resultBefore = JSON.stringify(result);
    mergeMockExamLearningEvidence(existing, result);
    expect(JSON.stringify(existing)).toBe(existingBefore);
    expect(JSON.stringify(result)).toBe(resultBefore);
  });

  it("rejects a result without finalized identity or valid finalization time", () => {
    const result = createResult();
    expect(() => mergeMockExamLearningEvidence([], { ...result, policyId: "" })).toThrow(/identity/);
    expect(() => mergeMockExamLearningEvidence([], { ...result, finalizedAt: "invalid" })).toThrow(/timestamp/);
  });
});
