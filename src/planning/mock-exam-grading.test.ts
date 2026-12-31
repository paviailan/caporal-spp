import { describe, expect, it } from "vitest";
import { getOfficialMockExamPolicyRecord } from "./official-exam-policy";
import { createMockExamSession, recordMockExamAnswer, submitMockExam } from "./mock-exam-session";
import { gradeMockExamSession, type PrivateMockExamQuestionVersion } from "./mock-exam-grading";
import type { CandidatePracticeQuestion } from "./question-selection";

function candidate(id: string, chapterId = "MATH-01"): CandidatePracticeQuestion {
  return {
    id, version: 1, track: "external-classic", domainId: "maths", chapterId,
    learningObjectiveId: `${chapterId}-OBJ-01`, prompt: `Énoncé ${id}`,
    options: [{ id: "A", text: "Choix A" }, { id: "B", text: "Choix B" },
      { id: "C", text: "Choix C" }, { id: "D", text: "Choix D" }],
    difficulty: 2, estimatedSeconds: 45
  };
}

function privateVersion(question: CandidatePracticeQuestion, overrides: Partial<PrivateMockExamQuestionVersion> = {}): PrivateMockExamQuestionVersion {
  return {
    ...question, status: "published", correctOptionId: "B",
    explanation: "L'explication détaillée de la réponse attendue.",
    ...overrides
  };
}

function fixture() {
  const policy = getOfficialMockExamPolicyRecord("external-classic");
  const [textPart, mathPart] = policy.parts;
  const q1 = candidate("TEXT-1", "READ-01");
  const q2 = candidate("MATH-1", "MATH-01");
  const q3 = candidate("MATH-2", "MATH-02");
  const session = createMockExamSession({
    id: "exam-grade-1", startedAt: "2026-12-05T08:00:00.000Z", policy,
    questionsByPart: { [textPart.id]: [q1], [mathPart.id]: [q2, q3] }
  });
  const privateQuestions = [privateVersion(q1), privateVersion(q2), privateVersion(q3)];
  return { session, privateQuestions, textPart, mathPart, q1, q2, q3 };
}

function submitWithAnswers(answers: Array<[string, string]>) {
  const data = fixture();
  let session = data.session;
  for (const [questionId, selectedOptionId] of answers) {
    const at = questionId === "TEXT-1" ? "2026-12-05T08:10:00.000Z" : "2026-12-05T09:10:00.000Z";
    session = recordMockExamAnswer(session, { questionId, selectedOptionId, answeredAt: at });
  }
  session = submitMockExam(session, "2026-12-05T09:30:00.000Z");
  return { ...data, session };
}

describe("deferred mock exam grading", () => {
  it("does not produce a correction while the exam is in progress", () => {
    const { session, privateQuestions } = fixture();
    expect(() => gradeMockExamSession({ session, privateQuestionVersions: privateQuestions }))
      .toThrow(/finalized/);
  });

  it("grades correct, incorrect and unanswered questions after submission", () => {
    const { session, privateQuestions } = submitWithAnswers([
      ["TEXT-1", "B"], ["MATH-1", "A"]
    ]);
    const result = gradeMockExamSession({ session, privateQuestionVersions: privateQuestions });
    expect(result).toMatchObject({
      status: "submitted", totalQuestions: 3, scoredQuestions: 3,
      answeredQuestions: 2, correctAnswers: 1, unansweredQuestions: 1, accuracyPercent: 33
    });
    expect(result.answers.map(item => item.status)).toEqual(["correct", "incorrect", "unanswered"]);
    expect(result.answers[1].correctOptionId).toBe("B");
    expect(result.answers[2].selectedOptionId).toBeNull();
    expect(result.answers[2].explanation).toContain("Aucune réponse enregistrée");
  });

  it("returns exact version source references only after submission, never for a neutralized question",()=>{
    const {session,privateQuestions}=submitWithAnswers([["TEXT-1","B"]]);
    const source={title:"Synthetic",reference:"Page 2",url:"https://example.test/a"};
    const versions=privateQuestions.map(q=>({...q,sources:[source]}));
    const result=gradeMockExamSession({session,privateQuestionVersions:versions,invalidatedQuestions:[{questionId:"MATH-1",version:1,reason:"retired"}]});
    expect(result.answers[0].sources).toEqual([source]);expect(result.answers[1].sources).toBeUndefined();expect(result.answers[2].sources).toEqual([source]);
    expect(JSON.stringify(session)).not.toContain(source.url);
  });

  it("calculates part, domain and chapter breakdowns", () => {
    const { session, privateQuestions, textPart, mathPart } = submitWithAnswers([
      ["TEXT-1", "B"], ["MATH-1", "B"]
    ]);
    const result = gradeMockExamSession({ session, privateQuestionVersions: privateQuestions });
    expect(result.parts).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: textPart.id, total: 1, correct: 1, accuracyPercent: 100 }),
      expect.objectContaining({ id: mathPart.id, total: 2, correct: 1, unanswered: 1, accuracyPercent: 50 })
    ]));
    expect(result.domains).toEqual([expect.objectContaining({ id: "maths", total: 3 })]);
    expect(result.chapters.map(item => item.id)).toEqual(["MATH-01", "MATH-02", "READ-01"]);
  });

  it("does not reveal private corrections in the candidate session before finalization", () => {
    const { session, privateQuestions } = fixture();
    const before = JSON.stringify(session);
    expect(before).not.toContain("correctOptionId");
    expect(before).not.toContain("explication détaillée");
    expect(() => gradeMockExamSession({ session, privateQuestionVersions: privateQuestions })).toThrow();
  });

  it("uses the exact historical question version even if it is now suspended", () => {
    const data = submitWithAnswers([["TEXT-1", "B"]]);
    const historical = data.privateQuestions.map(question => question.id === "TEXT-1"
      ? { ...question, status: "suspended" as const }
      : question);
    const result = gradeMockExamSession({ session: data.session, privateQuestionVersions: historical });
    expect(result.answers[0].status).toBe("correct");
  });

  it("rejects a missing exact question version", () => {
    const data = submitWithAnswers([]);
    expect(() => gradeMockExamSession({
      session: data.session,
      privateQuestionVersions: data.privateQuestions.filter(question => question.id !== "MATH-1")
    })).toThrow(/Missing exact private question version/);
  });

  it("rejects a private version whose content differs from the issued snapshot", () => {
    const data = submitWithAnswers([]);
    const changed = data.privateQuestions.map(question => question.id === "MATH-1"
      ? { ...question, prompt: "Énoncé modifié après l'épreuve" }
      : question);
    expect(() => gradeMockExamSession({ session: data.session, privateQuestionVersions: changed }))
      .toThrow(/does not match private version/);
  });

  it("rejects a mismatched competition track", () => {
    const data = submitWithAnswers([]);
    const mixed = data.privateQuestions.map(question => question.id === "MATH-1"
      ? { ...question, track: "external-spv" as const }
      : question);
    expect(() => gradeMockExamSession({ session: data.session, privateQuestionVersions: mixed }))
      .toThrow(/invalid/);
  });

  it("counts unanswered questions as incorrect in the exam score but not as learning attempts", () => {
    const data = submitWithAnswers([]);
    const result = gradeMockExamSession({ session: data.session, privateQuestionVersions: data.privateQuestions });
    expect(result.accuracyPercent).toBe(0);
    expect(result.unansweredQuestions).toBe(3);
    expect(result.learningAttempts).toHaveLength(0);
  });

  it("creates learning evidence only for answered, non-invalidated questions", () => {
    const data = submitWithAnswers([["TEXT-1", "B"], ["MATH-1", "A"]]);
    const result = gradeMockExamSession({ session: data.session, privateQuestionVersions: data.privateQuestions });
    expect(result.learningAttempts).toHaveLength(2);
    expect(result.learningAttempts[0]).toMatchObject({
      id: "exam:exam-grade-1:TEXT-1", sessionId: data.session.id,
      questionVersion: 1, correct: true, selectedOptionId: "B"
    });
    expect(result.learningAttempts[1].correct).toBe(false);
  });

  it("neutralizes an invalidated question without penalizing the candidate", () => {
    const data = submitWithAnswers([["TEXT-1", "A"], ["MATH-1", "B"]]);
    const result = gradeMockExamSession({
      session: data.session,
      privateQuestionVersions: data.privateQuestions,
      invalidatedQuestions: [{ questionId: "TEXT-1", version: 1, reason: "Deux réponses étaient défendables." }]
    });
    expect(result).toMatchObject({
      totalQuestions: 3, scoredQuestions: 2, invalidatedQuestions: 1,
      answeredQuestions: 2, correctAnswers: 1, accuracyPercent: 50
    });
    expect(result.answers[0]).toMatchObject({
      status: "invalidated", correctOptionId: null
    });
    expect(result.answers[0].explanation).toContain("neutralisée");
    expect(result.learningAttempts.map(item => item.questionId)).toEqual(["MATH-1"]);
  });

  it("rejects an invalidation that refers to a question outside the exam", () => {
    const data = submitWithAnswers([]);
    expect(() => gradeMockExamSession({
      session: data.session,
      privateQuestionVersions: data.privateQuestions,
      invalidatedQuestions: [{ questionId: "OTHER", version: 1, reason: "Test" }]
    })).toThrow(/outside the exam/);
  });

  it("rejects tampered answers and duplicate private versions", () => {
    const data = submitWithAnswers([]);
    const tampered = { ...data.session, answers: { UNKNOWN: "A" } };
    expect(() => gradeMockExamSession({ session: tampered, privateQuestionVersions: data.privateQuestions }))
      .toThrow(/outside the exam/);
    expect(() => gradeMockExamSession({
      session: data.session,
      privateQuestionVersions: [...data.privateQuestions, data.privateQuestions[0]]
    })).toThrow(/Duplicate private question version/);
  });

  it("uses the deadline as the finalization timestamp for an expired exam", () => {
    const data = fixture();
    const expired = { ...data.session, status: "expired" as const };
    const result = gradeMockExamSession({ session: expired, privateQuestionVersions: data.privateQuestions });
    expect(result.finalizedAt).toBe("2026-12-05T10:00:00.000Z");
    expect(result.status).toBe("expired");
  });

  it("does not mutate the source session or private bank records", () => {
    const data = submitWithAnswers([["TEXT-1", "B"]]);
    const sessionBefore = JSON.stringify(data.session);
    const bankBefore = JSON.stringify(data.privateQuestions);
    gradeMockExamSession({ session: data.session, privateQuestionVersions: data.privateQuestions });
    expect(JSON.stringify(data.session)).toBe(sessionBefore);
    expect(JSON.stringify(data.privateQuestions)).toBe(bankBefore);
  });
});
