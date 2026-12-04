import { describe, expect, it } from "vitest";
import { recordPracticeAnswer, summarizePracticeAttempts, type PublishedPracticeQuestion } from "./practice-session";

const question: PublishedPracticeQuestion = {
  id: "Q-PUBLISHED-01",
  version: 3,
  track: "external-classic",
  status: "published",
  options: [{ id: "A", text: "2" }, { id: "B", text: "3" }, { id: "C", text: "4" }, { id: "D", text: "5" }],
  correctOptionId: "C",
  explanation: "Deux plus deux font quatre."
};

describe("practice session", () => {
  it("records the answer and exact published version", () => {
    expect(recordPracticeAnswer(question, "C", "2026-12-04T20:00:00.000Z", "ATT-1")).toEqual({
      id: "ATT-1", questionId: "Q-PUBLISHED-01", questionVersion: 3,
      track: "external-classic", selectedOptionId: "C", correct: true,
      answeredAt: "2026-12-04T20:00:00.000Z"
    });
  });
  it("does not allow draft, suspended or archived questions in practice", () => {
    for (const status of ["draft", "suspended", "archived"] as const) {
      expect(() => recordPracticeAnswer({ ...question, status }, "C", "2026-12-04T20:00:00.000Z", "ATT-1")).toThrow("Only published");
    }
  });
  it("rejects an option that is not part of the question", () => {
    expect(() => recordPracticeAnswer(question, "Z", "2026-12-04T20:00:00.000Z", "ATT-1")).toThrow("does not belong");
  });
  it("rejects malformed option sets and invalid timestamps", () => {
    expect(() => recordPracticeAnswer({ ...question, options: question.options.slice(0, 3) }, "C", "2026-12-04T20:00:00.000Z", "ATT-1")).toThrow("four options");
    expect(() => recordPracticeAnswer(question, "C", "2026-02-30T20:00:00.000Z", "ATT-1")).toThrow("ISO timestamp");
  });
  it("calculates a rounded score and handles an empty session", () => {
    const attempts = [
      recordPracticeAnswer(question, "C", "2026-12-04T20:00:00.000Z", "ATT-1"),
      recordPracticeAnswer(question, "A", "2026-12-04T20:01:00.000Z", "ATT-2"),
      recordPracticeAnswer(question, "C", "2026-12-04T20:02:00.000Z", "ATT-3")
    ];
    expect(summarizePracticeAttempts(attempts)).toEqual({ total: 3, correct: 2, accuracyPercent: 67 });
    expect(summarizePracticeAttempts([])).toEqual({ total: 0, correct: 0, accuracyPercent: 0 });
  });
  it("rejects duplicate attempt IDs in summaries", () => {
    const attempt = recordPracticeAnswer(question, "C", "2026-12-04T20:00:00.000Z", "ATT-1");
    expect(() => summarizePracticeAttempts([attempt, attempt])).toThrow("unique");
  });
});
