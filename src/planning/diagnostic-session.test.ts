import { describe, expect, it } from "vitest";
import { buildDiagnosticQuestionSet, scoreDiagnostic, type DiagnosticQuestionCandidate } from "./diagnostic-session";

function question(id: string, objectiveId: string, difficulty: 1 | 2 | 3 | 4 = 1): DiagnosticQuestionCandidate {
  return {
    id, version: 1, track: "external-classic", chapterId: "MATH-01", objectiveId, difficulty,
    prompt: `Question ${id} ?`,
    options: [{ id: id + "-A", text: "Réponse A" }, { id: id + "-B", text: "Réponse B" }],
    correctOptionId: id + "-A", explanation: "Explication pédagogique."
  };
}

describe("candidate initial diagnostic engine", () => {
  it("spreads questions across objectives before selecting a second question for one objective", () => {
    const pool = [question("A1", "OBJ-A"), question("A2", "OBJ-A", 2), question("A3", "OBJ-A", 3), question("B1", "OBJ-B"), question("C1", "OBJ-C")];
    const selected = buildDiagnosticQuestionSet("external-classic", pool, 4);
    expect(selected.map(item => item.questionId)).toEqual(["A1", "B1", "C1", "A2"]);
  });

  it("is deterministic and excludes questions from the other exam track", () => {
    const pool = [question("A1", "OBJ-A"), { ...question("SPV", "OBJ-S"), track: "external-spv" as const }];
    expect(buildDiagnosticQuestionSet("external-classic", pool, 5).map(item => item.questionId)).toEqual(["A1"]);
    expect(buildDiagnosticQuestionSet("external-classic", pool, 5)).toEqual(buildDiagnosticQuestionSet("external-classic", pool, 5));
  });

  it("never sends answer keys or explanations to the candidate", () => {
    const [delivery] = buildDiagnosticQuestionSet("external-classic", [question("A1", "OBJ-A")], 1);
    expect(delivery).not.toHaveProperty("correctOptionId");
    expect(delivery).not.toHaveProperty("explanation");
  });

  it("scores only submitted diagnostic answers and leaves unanswered questions visible", () => {
    const pool = [question("A1", "OBJ-A"), question("A2", "OBJ-A", 2), question("B1", "OBJ-B")];
    const result = scoreDiagnostic("external-classic", pool, [
      { questionId: "A1", selectedOptionId: "A1-A" },
      { questionId: "B1", selectedOptionId: "B1-B" }
    ]);
    expect(result).toMatchObject({ totalQuestions: 3, answeredQuestions: 2, correctAnswers: 1, accuracyPercent: 50 });
    expect(result.objectives).toEqual([
      { objectiveId: "OBJ-A", chapterId: "MATH-01", questionCount: 2, answeredCount: 1, correctCount: 1, accuracyPercent: 100, evidence: "insufficient" },
      { objectiveId: "OBJ-B", chapterId: "MATH-01", questionCount: 1, answeredCount: 1, correctCount: 0, accuracyPercent: 0, evidence: "insufficient" }
    ]);
  });

  it("requires multiple answers before treating an objective as initial evidence", () => {
    const pool = [question("A1", "OBJ-A"), question("A2", "OBJ-A", 2)];
    const result = scoreDiagnostic("external-classic", pool, [
      { questionId: "A1", selectedOptionId: "A1-A" },
      { questionId: "A2", selectedOptionId: "A2-A" }
    ]);
    expect(result.objectives[0].evidence).toBe("initial");
  });

  it("rejects duplicate IDs, foreign answers, repeated answers and invalid option IDs", () => {
    expect(() => buildDiagnosticQuestionSet("external-classic", [question("A1", "OBJ-A"), question("A1", "OBJ-B")], 2)).toThrow(/unique/);
    const pool = [question("A1", "OBJ-A")];
    expect(() => scoreDiagnostic("external-classic", pool, [{ questionId: "missing", selectedOptionId: "x" }])).toThrow(/unique question/);
    expect(() => scoreDiagnostic("external-classic", pool, [
      { questionId: "A1", selectedOptionId: "A1-A" }, { questionId: "A1", selectedOptionId: "A1-A" }
    ])).toThrow(/unique question/);
    expect(() => scoreDiagnostic("external-classic", pool, [{ questionId: "A1", selectedOptionId: "invalid" }])).toThrow(/does not belong/);
  });

  it("rejects malformed candidate questions and invalid requested sizes", () => {
    expect(() => buildDiagnosticQuestionSet("external-classic", [question("A1", "OBJ-A")], 0)).toThrow(/1 to 100/);
    expect(() => buildDiagnosticQuestionSet("external-classic", [{ ...question("A1", "OBJ-A"), correctOptionId: "missing" }], 1)).toThrow(/correct option/);
    expect(() => buildDiagnosticQuestionSet("external-classic", [{ ...question("A1", "OBJ-A"), options: [] }], 1)).toThrow(/between two and four/);
    expect(() => buildDiagnosticQuestionSet("external-classic", [
      question("A1", "OBJ-A"), { ...question("A2", "OBJ-A"), chapterId: "MATH-02" }
    ], 2)).toThrow(/multiple chapters/);
    expect(() => buildDiagnosticQuestionSet("external-classic", [
      { ...question("A1", "OBJ-A"), id: null as unknown as string }
    ], 1)).toThrow(/metadata/);
  });
});
