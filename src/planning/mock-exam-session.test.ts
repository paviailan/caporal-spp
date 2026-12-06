import { describe, expect, it } from "vitest";
import { getOfficialMockExamPolicyRecord } from "./official-exam-policy";
import {
  createMockExamSession,
  getMockExamProgress,
  recordMockExamAnswer,
  submitMockExam
} from "./mock-exam-session";
import type { CandidatePracticeQuestion } from "./question-selection";

function makeQuestion(id: string, track: "external-classic" | "external-spv" = "external-classic"): CandidatePracticeQuestion {
  return {
    id,
    version: 1,
    track,
    domainId: track === "external-classic" ? "maths" : "incendie",
    chapterId: track === "external-classic" ? "MATH-01" : "SPV-INC-01",
    learningObjectiveId: track === "external-classic" ? "MATH-01-OBJ-01" : "SPV-INC-01-OBJ-01",
    prompt: `Énoncé ${id}`,
    options: [
      { id: "A", text: "Choix A" },
      { id: "B", text: "Choix B" },
      { id: "C", text: "Choix C" },
      { id: "D", text: "Choix D" }
    ],
    difficulty: 2,
    estimatedSeconds: 45
  };
}

function makeSession() {
  const policy = getOfficialMockExamPolicyRecord("external-classic");
  const firstPartId = policy.parts[0].id;
  const secondPartId = policy.parts[1].id;
  const session = createMockExamSession({
    id: "exam-1",
    startedAt: "2026-12-05T08:00:00.000Z",
    policy,
    questionsByPart: {
      [firstPartId]: [makeQuestion("TEXT-1")],
      [secondPartId]: [makeQuestion("MATH-1")]
    }
  });
  return { session, firstPartId, secondPartId };
}

describe("mock exam session", () => {
  it("creates a timed session from the verified classic policy", () => {
    const { session, firstPartId } = makeSession();
    expect(session.status).toBe("in-progress");
    expect(session.track).toBe("external-classic");
    expect(session.parts.map((part) => part.durationMinutes)).toEqual([60, 60]);
    expect(getMockExamProgress(session, "2026-12-05T08:00:00.000Z")).toMatchObject({
      activePartId: firstPartId,
      remainingSecondsInPart: 3600,
      totalDurationSeconds: 7200
    });
  });

  it("uses the distinct SPV exam policy without mixing tracks", () => {
    const policy = getOfficialMockExamPolicyRecord("external-spv");
    const questionsByPart = Object.fromEntries(policy.parts.map((part, index) => [
      part.id,
      [makeQuestion(`SPV-${index + 1}`, "external-spv")]
    ]));
    const session = createMockExamSession({
      id: "spv-exam",
      startedAt: "2026-12-05T08:00:00.000Z",
      policy,
      questionsByPart
    });
    expect(session.track).toBe("external-spv");
    expect(session.parts.every((part) => part.questions.every((question) => question.track === "external-spv"))).toBe(true);
  });

  it("moves to the next part exactly when the previous part's time ends", () => {
    const { session, firstPartId, secondPartId } = makeSession();
    expect(getMockExamProgress(session, "2026-12-05T08:59:59.000Z").activePartId).toBe(firstPartId);
    expect(getMockExamProgress(session, "2026-12-05T09:00:00.000Z")).toMatchObject({
      activePartId: secondPartId,
      activePartIndex: 1,
      remainingSecondsInPart: 3600
    });
  });

  it("records and allows changing an answer without returning a correction", () => {
    const { session } = makeSession();
    const first = recordMockExamAnswer(session, {
      questionId: "TEXT-1", selectedOptionId: "A", answeredAt: "2026-12-05T08:10:00.000Z"
    });
    const changed = recordMockExamAnswer(first, {
      questionId: "TEXT-1", selectedOptionId: "C", answeredAt: "2026-12-05T08:11:00.000Z"
    });
    expect(first.answers["TEXT-1"]).toBe("A");
    expect(changed.answers["TEXT-1"]).toBe("C");
    expect(JSON.stringify(changed)).not.toContain("correctOptionId");
    expect(JSON.stringify(changed)).not.toContain("explanation");
    expect(JSON.stringify(changed)).not.toContain("correct");
  });

  it("does not allow answering a question before its part starts or after it ends", () => {
    const { session } = makeSession();
    expect(() => recordMockExamAnswer(session, {
      questionId: "MATH-1", selectedOptionId: "A", answeredAt: "2026-12-05T08:30:00.000Z"
    })).toThrow(/outside the active exam part/);
    const secondPart = { ...session, answers: {}, startedAt: "2026-12-05T08:00:00.000Z" };
    expect(() => recordMockExamAnswer(secondPart, {
      questionId: "TEXT-1", selectedOptionId: "A", answeredAt: "2026-12-05T09:00:00.000Z"
    })).toThrow(/outside the active exam part/);
  });

  it("rejects unknown questions and options", () => {
    const { session } = makeSession();
    expect(() => recordMockExamAnswer(session, {
      questionId: "UNKNOWN", selectedOptionId: "A", answeredAt: "2026-12-05T08:10:00.000Z"
    })).toThrow(/does not belong/);
    expect(() => recordMockExamAnswer(session, {
      questionId: "TEXT-1", selectedOptionId: "Z", answeredAt: "2026-12-05T08:10:00.000Z"
    })).toThrow(/does not belong to this question/);
  });

  it("whitelists candidate question fields even if runtime input contains unexpected secrets", () => {
    const { session } = makeSession();
    const leaked = {
      ...makeQuestion("TEXT-1"),
      correctOptionId: "B",
      explanation: "Secret correction",
      editorialReviews: [{ decision: "approved" }],
      privateNotes: "Internal editorial note"
    } as unknown as CandidatePracticeQuestion;
    const policy = getOfficialMockExamPolicyRecord("external-classic");
    const sanitized = createMockExamSession({
      id: "safe-exam",
      startedAt: "2026-12-05T08:00:00.000Z",
      policy,
      questionsByPart: {
        [policy.parts[0].id]: [leaked],
        [policy.parts[1].id]: [makeQuestion("MATH-1")]
      }
    });
    const serialized = JSON.stringify(sanitized);
    expect(serialized).not.toContain("correctOptionId");
    expect(serialized).not.toContain("Secret correction");
    expect(serialized).not.toContain("editorialReviews");
    expect(serialized).not.toContain("Internal editorial note");
    expect(session.id).toBe("exam-1");
  });

  it("rejects duplicate question IDs, missing parts, extra parts and mixed tracks", () => {
    const policy = getOfficialMockExamPolicyRecord("external-classic");
    const [first, second] = policy.parts;
    expect(() => createMockExamSession({
      id: "dup", startedAt: "2026-12-05T08:00:00.000Z", policy,
      questionsByPart: { [first.id]: [makeQuestion("SAME")], [second.id]: [makeQuestion("SAME")] }
    })).toThrow(/cannot appear twice/);
    expect(() => createMockExamSession({
      id: "missing", startedAt: "2026-12-05T08:00:00.000Z", policy,
      questionsByPart: { [first.id]: [makeQuestion("ONLY")] }
    })).toThrow(/must contain at least one question/);
    expect(() => createMockExamSession({
      id: "extra", startedAt: "2026-12-05T08:00:00.000Z", policy,
      questionsByPart: { [first.id]: [makeQuestion("ONE")], [second.id]: [makeQuestion("TWO")], extra: [makeQuestion("THREE")] }
    })).toThrow(/match the mock exam policy parts/);
    expect(() => createMockExamSession({
      id: "mixed", startedAt: "2026-12-05T08:00:00.000Z", policy,
      questionsByPart: { [first.id]: [makeQuestion("ONE", "external-spv")], [second.id]: [makeQuestion("TWO")] }
    })).toThrow(/invalid candidate question/);
  });


  it("rejects malformed candidate metadata before building the exam", () => {
    const policy = getOfficialMockExamPolicyRecord("external-classic");
    const [first, second] = policy.parts;
    const malformed = { ...makeQuestion("BAD"), prompt: "   " } as CandidatePracticeQuestion;
    expect(() => createMockExamSession({
      id: "bad-question", startedAt: "2026-12-05T08:00:00.000Z", policy,
      questionsByPart: { [first.id]: [malformed], [second.id]: [makeQuestion("TWO")] }
    })).toThrow(/invalid candidate question/);
  });

  it("rejects unverified policies and malformed timestamps", () => {
    const policy = getOfficialMockExamPolicyRecord("external-classic");
    const [first, second] = policy.parts;
    expect(() => createMockExamSession({
      id: "unverified", startedAt: "2026-12-05T08:00:00.000Z",
      policy: { ...policy, verificationStatus: "needs-review" },
      questionsByPart: { [first.id]: [makeQuestion("ONE")], [second.id]: [makeQuestion("TWO")] }
    })).toThrow(/verified/);
    expect(() => createMockExamSession({
      id: "bad-date", startedAt: "2026-02-30T08:00:00.000Z", policy,
      questionsByPart: { [first.id]: [makeQuestion("ONE")], [second.id]: [makeQuestion("TWO")] }
    })).toThrow(/ISO timestamp/);
    const { session } = makeSession();
    expect(() => getMockExamProgress(session, "2026-12-05T07:59:59.000Z")).toThrow(/precede its start/);
  });

  it("submits early and refuses further answers or duplicate submission", () => {
    const { session } = makeSession();
    const submitted = submitMockExam(session, "2026-12-05T08:30:00.000Z");
    expect(submitted.status).toBe("submitted");
    expect(submitted.submittedAt).toBe("2026-12-05T08:30:00.000Z");
    expect(() => recordMockExamAnswer(submitted, {
      questionId: "TEXT-1", selectedOptionId: "A", answeredAt: "2026-12-05T08:31:00.000Z"
    })).toThrow(/not accepting answers/);
    expect(() => submitMockExam(submitted, "2026-12-05T08:31:00.000Z")).toThrow(/already been finalized/);
  });

  it("expires the session at the full duration", () => {
    const { session } = makeSession();
    expect(getMockExamProgress(session, "2026-12-05T10:00:00.000Z").status).toBe("expired");
    expect(submitMockExam(session, "2026-12-05T10:00:00.000Z").status).toBe("expired");
    expect(() => recordMockExamAnswer(session, {
      questionId: "MATH-1", selectedOptionId: "A", answeredAt: "2026-12-05T10:00:00.000Z"
    })).toThrow(/time has expired/);
  });
});
