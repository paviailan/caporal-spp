import { describe, expect, it } from "vitest";
import { getTrackPedagogicalCatalog } from "./catalog";
import { isQuestionAvailableForPractice, type BankQuestion, type QuestionVersion } from "./question-bank";
import {
  markQuestionReportInReview, resolveQuestionReport, submitQuestionReport,
  type QuestionReport
} from "./question-reports";

const catalog = getTrackPedagogicalCatalog("external-classic");

function makeQuestion(): BankQuestion {
  const domain = catalog.domains.find((item) => item.id === "math-arithmetic")!;
  const chapter = domain.chapters[0];
  return {
    id: "Q-REPORT-001", track: "external-classic", domainId: domain.id,
    chapterId: chapter.id, learningObjectiveId: chapter.learningObjectiveIds[0],
    status: "published", currentVersion: 1,
    versions: [{
      version: 1, prompt: "Combien font 2 + 2 ?",
      options: [{ id: "A", text: "3" }, { id: "B", text: "4" }, { id: "C", text: "5" }, { id: "D", text: "6" }],
      correctOptionId: "B", explanation: "Deux unités ajoutées à deux unités donnent quatre.",
      difficulty: 1, estimatedSeconds: 20,
      sources: [{ id: "SRC-REPORT", type: "original-content", title: "Question originale",
        issuer: "Équipe éditoriale", reference: "Exercice interne", verifiedAt: "2026-12-04" }]
    }],
    reviews: [
      { stage: "source", decision: "approved", reviewerId: "editor-1", reviewedAt: "2026-12-04" },
      { stage: "pedagogical", decision: "approved", reviewerId: "reviewer-1", reviewedAt: "2026-12-04" }
    ]
  };
}

function submit(question = makeQuestion()): QuestionReport {
  return submitQuestionReport(question, catalog, {
    id: "RPT-001", reporterId: "candidate-1", category: "incorrect-answer",
    description: "Je pense que le corrigé ne correspond pas à l'énoncé.",
    suggestedAnswer: "Je proposerais 5, car…", submittedAt: "2026-12-04"
  });
}

function correctedVersion(question: BankQuestion): QuestionVersion {
  return {
    ...question.versions[0],
    version: 2,
    prompt: "Combien font 2 + 3 ?",
    options: [{ id: "A", text: "4" }, { id: "B", text: "5" }, { id: "C", text: "6" }, { id: "D", text: "7" }],
    correctOptionId: "B",
    explanation: "Deux unités plus trois unités donnent cinq."
  };
}

describe("candidate question reports", () => {
  it("lets a candidate describe a suspected error and suggest an answer without changing the QCM", () => {
    const question = makeQuestion();
    const before = structuredClone(question);
    const report = submit(question);
    expect(report.suggestedAnswer).toContain("5");
    expect(report.status).toBe("open");
    expect(question).toEqual(before);
    expect(question.versions[0].correctOptionId).toBe("B");
    expect(isQuestionAvailableForPractice(question)).toBe(true);
  });

  it("captures the exact version and wording that the candidate reported", () => {
    const report = submit();
    expect(report.questionVersion).toBe(1);
    expect(report.questionPromptSnapshot).toBe("Combien font 2 + 2 ?");
  });

  it("does not allow a candidate to move a report into review or resolve it", () => {
    const report = submit();
    expect(() => markQuestionReportInReview(report, { userId: "candidate-1", role: "candidate" })).toThrow(/administrator/);
    expect(() => resolveQuestionReport(report, makeQuestion(), catalog,
      { userId: "candidate-1", role: "candidate" },
      { decision: "confirmed-no-change", reviewedAt: "2026-12-04", adminComment: "Vérifié." }
    )).toThrow(/administrator/);
  });

  it("allows an editor to review and correct a report but not suspend a question", () => {
    const question = makeQuestion();
    const report = submit(question);
    const editor = { userId: "editor-1", role: "editor" as const };
    expect(markQuestionReportInReview(report, editor).status).toBe("in-review");

    const corrected = resolveQuestionReport(report, question, catalog, editor, {
      decision: "corrected",
      reviewedAt: "2026-12-04",
      adminComment: "Correction validée par l'équipe éditoriale.",
      correctedVersion: correctedVersion(question)
    });
    expect(corrected.question.currentVersion).toBe(2);
    expect(corrected.report.reviewedBy).toBe("editor-1");

    expect(() => resolveQuestionReport(report, question, catalog, editor, {
      decision: "suspended",
      reviewedAt: "2026-12-04",
      adminComment: "Suspension."
    })).toThrow(/administrator may suspend/);
  });

  it("does not allow an expert validator alone to resolve candidate reports", () => {
    const report = submit();
    expect(() => markQuestionReportInReview(report, {
      userId: "expert-1", role: "expert_validator"
    })).toThrow(/authorized editor or administrator/);
    expect(() => resolveQuestionReport(report, makeQuestion(), catalog, {
      userId: "expert-1", role: "expert_validator"
    }, {
      decision: "confirmed-no-change",
      reviewedAt: "2026-12-04",
      adminComment: "Revue experte."
    })).toThrow(/administrator may suspend|authorized editor/);
  });

  it("allows an administrator to mark a report in review without changing the answer", () => {
    const question = makeQuestion();
    const report = submit(question);
    const reviewed = markQuestionReportInReview(report, { userId: "admin-1", role: "admin" });
    expect(reviewed.status).toBe("in-review");
    expect(question.versions[0].correctOptionId).toBe("B");
    expect(isQuestionAvailableForPractice(question)).toBe(true);
  });

  it("requires a fresh version and puts a corrected question into update-needed", () => {
    const question = makeQuestion();
    const report = submit(question);
    const result = resolveQuestionReport(report, question, catalog, { userId: "admin-1", role: "admin" }, {
      decision: "corrected", reviewedAt: "2026-12-04", adminComment: "Erreur confirmée et corrigée.",
      correctedVersion: correctedVersion(question)
    });
    expect(result.report.decision).toBe("corrected");
    expect(result.question.currentVersion).toBe(2);
    expect(result.question.versions).toHaveLength(2);
    expect(result.question.versions[0].correctOptionId).toBe("B");
    expect(result.question.status).toBe("update-needed");
    expect(isQuestionAvailableForPractice(result.question)).toBe(false);
  });

  it("does not permit a correction without a new version or with an old report", () => {
    const question = makeQuestion();
    const report = submit(question);
    expect(() => resolveQuestionReport(report, question, catalog, { userId: "admin-1", role: "admin" }, {
      decision: "corrected", reviewedAt: "2026-12-04", adminComment: "Correction."
    })).toThrow(/complete corrected version/);
    const newer = { ...question, currentVersion: 2, versions: [...question.versions, { ...question.versions[0], version: 2 }] };
    expect(() => resolveQuestionReport(report, newer, catalog, { userId: "admin-1", role: "admin" }, {
      decision: "corrected", reviewedAt: "2026-12-04", adminComment: "Correction.", correctedVersion: correctedVersion(newer)
    })).toThrow(/no longer current/);
  });

  it("requires an administrator comment and does not accept a replacement answer for non-correction decisions", () => {
    const question = makeQuestion();
    const report = submit(question);
    expect(() => resolveQuestionReport(report, question, catalog, { userId: "admin-1", role: "admin" }, {
      decision: "rejected", reviewedAt: "2026-12-04", adminComment: " "
    })).toThrow(/comment is required/);
    expect(() => resolveQuestionReport(report, question, catalog, { userId: "admin-1", role: "admin" }, {
      decision: "confirmed-no-change", reviewedAt: "2026-12-04", adminComment: "Vérifié.",
      correctedVersion: correctedVersion(question)
    })).toThrow(/allowed only/);
  });

  it("allows an administrator to suspend a question while preserving its historical version", () => {
    const question = makeQuestion();
    const result = resolveQuestionReport(submit(question), question, catalog, { userId: "admin-1", role: "admin" }, {
      decision: "suspended", reviewedAt: "2026-12-04", adminComment: "Question à retirer en attendant vérification."
    });
    expect(result.question.status).toBe("suspended");
    expect(result.question.versions).toHaveLength(1);
    expect(isQuestionAvailableForPractice(result.question)).toBe(false);
  });

  it("rejects malformed candidate reports and prevents double resolution", () => {
    const question = makeQuestion();
    expect(() => submitQuestionReport(question, catalog, {
      id: " ", reporterId: "candidate-1", category: "other", description: "Signalement",
      submittedAt: "2026-12-04"
    })).toThrow(/id must be non-empty/);
    const report = submit(question);
    const result = resolveQuestionReport(report, question, catalog, { userId: "admin-1", role: "admin" }, {
      decision: "duplicate", reviewedAt: "2026-12-04", adminComment: "Doublon."
    });
    expect(() => resolveQuestionReport(result.report, result.question, catalog, { userId: "admin-1", role: "admin" }, {
      decision: "rejected", reviewedAt: "2026-12-04", adminComment: "Déjà traité."
    })).toThrow(/already been resolved/);
  });
});
