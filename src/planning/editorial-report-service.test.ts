import { describe, expect, it } from "vitest";
import { getTrackPedagogicalCatalog } from "./catalog";
import {
  listQuestionReports,
  moveQuestionReportIntoReview,
  publishEditorialQuestion,
  reviewEditorialQuestion,
  resolveEditorialQuestionReport,
  type EditorialReportRepository,
  type EditorialReportTransaction,
  type EditorialReportEvent
} from "./editorial-report-service";
import type { BankQuestion } from "./question-bank";
import type { QuestionReport } from "./question-reports";

const userId = "10000000-0000-4000-8000-000000000001";
const reportId = "RPT-SERVICE-001";
const eventAt = "2026-12-06T09:00:00.000Z";
const catalog = getTrackPedagogicalCatalog("external-classic");

function question(): BankQuestion {
  const domain = catalog.domains.find(item => item.id === "math-arithmetic")!;
  const chapter = domain.chapters[0];
  return {
    id: "Q-SERVICE-001",
    track: "external-classic",
    domainId: domain.id,
    chapterId: chapter.id,
    learningObjectiveId: chapter.learningObjectiveIds[0],
    status: "published",
    currentVersion: 1,
    versions: [{
      version: 1,
      prompt: "Combien font 2 + 2 ?",
      options: [
        { id: "A", text: "3" }, { id: "B", text: "4" },
        { id: "C", text: "5" }, { id: "D", text: "6" }
      ],
      correctOptionId: "B",
      explanation: "Deux plus deux font quatre.",
      difficulty: 1,
      estimatedSeconds: 20,
      sources: [{
        id: "SRC-SERVICE", type: "original-content", title: "Question originale",
        issuer: "Équipe éditoriale", reference: "Exercice interne", verifiedAt: "2026-12-04"
      }]
    }],
    reviews: [
      { stage: "source", decision: "approved", reviewerId: "editor-1", reviewedAt: "2026-12-04" },
      { stage: "pedagogical", decision: "approved", reviewerId: "editor-1", reviewedAt: "2026-12-04" }
    ]
  };
}

function report(): QuestionReport {
  return {
    id: reportId,
    questionId: "Q-SERVICE-001",
    questionVersion: 1,
    questionPromptSnapshot: "Combien font 2 + 2 ?",
    reporterId: "candidate-1",
    category: "incorrect-answer",
    description: "Le corrigé me semble incorrect.",
    suggestedAnswer: "5",
    status: "open",
    submittedAt: "2026-12-05"
  };
}

function fixture(roles: readonly string[], options: {
  report?: QuestionReport | null;
  question?: BankQuestion | null;
  failReportUpdate?: boolean;
} = {}) {
  let storedReport = options.report === undefined ? report() : options.report;
  let storedQuestion = options.question === undefined ? question() : options.question;
  const events: EditorialReportEvent[] = [];
  const calls = { reportUpdates: 0, questionUpdates: 0, reportReads: 0, questionReads: 0 };
  const transaction: EditorialReportTransaction = {
    async getRolesForUser(id) {
      expect(id).toBe(userId);
      return roles;
    },
    async listReports(filter) {
      return { items: [], total: 0, limit: filter.limit, offset: filter.offset };
    },
    async recordQuestionReview(questionId, version, review) {
      if (!storedQuestion || storedQuestion.id !== questionId || storedQuestion.currentVersion !== version) throw new Error("Question version conflict");
      storedQuestion = { ...storedQuestion, reviews: [...storedQuestion.reviews, review] };
    },
    async appendQuestionEvent(event) { events.push(event as unknown as EditorialReportEvent); },
    async getReport(id) {
      calls.reportReads++;
      return id === reportId ? storedReport : null;
    },
    async getQuestion(id) {
      calls.questionReads++;
      return storedQuestion?.id === id ? storedQuestion : null;
    },
    async updateReport(value, expectedStatus) {
      if (options.failReportUpdate) throw new Error("Optimistic report status conflict");
      if (!storedReport || storedReport.status !== expectedStatus) throw new Error("Report status conflict");
      storedReport = value;
      calls.reportUpdates++;
    },
    async updateQuestion(value, expectedCurrentVersion) {
      if (!storedQuestion || storedQuestion.currentVersion !== expectedCurrentVersion) throw new Error("Question version conflict");
      storedQuestion = value;
      calls.questionUpdates++;
    },
    async appendReportEvent(event) { events.push(event); }
  };
  const repository: EditorialReportRepository = {
    async withEditorialTransaction(operation) { return operation(transaction); }
  };
  return { repository, events, calls, getReport: () => storedReport, getQuestion: () => storedQuestion };
}

describe("transactional editorial report service", () => {
  it("allows editor and expert roles to read the queue while denying candidates", async () => {
    const editorDb = fixture(["editor"]);
    const editorPage = await listQuestionReports({
      repository: editorDb.repository, authenticatedUserId: userId,
      filter: { status: "open", limit: 20, offset: 0 }
    });
    expect(editorPage).toMatchObject({ items: [], total: 0, limit: 20, offset: 0 });

    const expertDb = fixture(["expert_validator"]);
    await expect(listQuestionReports({
      repository: expertDb.repository, authenticatedUserId: userId,
      filter: { limit: 10, offset: 0 }
    })).resolves.toMatchObject({ total: 0 });

    const candidateDb = fixture(["candidate"]);
    await expect(listQuestionReports({
      repository: candidateDb.repository, authenticatedUserId: userId,
      filter: { limit: 10, offset: 0 }
    })).rejects.toThrow(/insufficient editorial permissions/);
  });

  it("enforces ordered source and pedagogical reviews and requires explicit publication", async () => {
    const db = fixture(["editor"], { question: { ...question(), status: "draft", reviews: [] } });
    await expect(reviewEditorialQuestion({
      repository: db.repository, authenticatedUserId: userId, questionId: "Q-SERVICE-001",
      stage: "pedagogical", decision: "approved", reviewedAt: eventAt
    })).rejects.toThrow(/Source validation must be approved/);

    const source = await reviewEditorialQuestion({
      repository: db.repository, authenticatedUserId: userId, questionId: "Q-SERVICE-001",
      stage: "source", decision: "approved", reviewedAt: eventAt
    });
    expect(source.status).toBe("pedagogical-review");
    const pedagogical = await reviewEditorialQuestion({
      repository: db.repository, authenticatedUserId: userId, questionId: "Q-SERVICE-001",
      stage: "pedagogical", decision: "approved", reviewedAt: eventAt
    });
    expect(pedagogical.reviews.map(item => item.stage)).toEqual(["source", "pedagogical"]);
    expect(db.events).toHaveLength(2);
  });

  it("allows only an administrator to publish after every required review", async () => {
    const incomplete = fixture(["admin"], { question: { ...question(), status: "draft", reviews: [] } });
    await expect(publishEditorialQuestion({
      repository: incomplete.repository, authenticatedUserId: userId,
      questionId: "Q-SERVICE-001", publishedAt: eventAt
    })).rejects.toThrow(/Missing source validation/);

    const ready = fixture(["admin"], { question: { ...question(), status: "pedagogical-review" } });
    const published = await publishEditorialQuestion({
      repository: ready.repository, authenticatedUserId: userId,
      questionId: "Q-SERVICE-001", publishedAt: eventAt
    });
    expect(published.status).toBe("published");
  });

  it("rejects expert validation on a domain that does not require it", async () => {
    const db = fixture(["admin"]);
    await expect(reviewEditorialQuestion({
      repository: db.repository, authenticatedUserId: userId, questionId: "Q-SERVICE-001",
      stage: "expert", decision: "approved", reviewedAt: eventAt
    })).rejects.toThrow(/not required/);
  });

  it("allows an editor to move an open report into review and records an audit event", async () => {
    const db = fixture(["editor"]);
    const result = await moveQuestionReportIntoReview({
      repository: db.repository, authenticatedUserId: userId, reportId, eventAt
    });
    expect(result.status).toBe("in-review");
    expect(db.calls.reportUpdates).toBe(1);
    expect(db.calls.questionUpdates).toBe(0);
    expect(db.events).toEqual([{
      reportId, actorId: userId, eventType: "review_started", createdAt: eventAt, payload: {}
    }]);
  });

  it("allows an editor to correct a report atomically with a new question version", async () => {
    const db = fixture(["editor"]);
    const result = await resolveEditorialQuestionReport({
      repository: db.repository, authenticatedUserId: userId, reportId, eventAt,
      resolution: {
        decision: "corrected",
        reviewedAt: "2026-12-06",
        adminComment: "Correction validée.",
        correctedVersion: {
          ...question().versions[0],
          version: 2,
          prompt: "Combien font 2 + 3 ?",
          options: [
            { id: "A", text: "4" }, { id: "B", text: "5" },
            { id: "C", text: "6" }, { id: "D", text: "7" }
          ],
          correctOptionId: "B",
          explanation: "Deux plus trois font cinq."
        }
      }
    });
    expect(result.report.status).toBe("resolved");
    expect(result.report.reviewedBy).toBe(userId);
    expect(result.question.currentVersion).toBe(2);
    expect(result.question.status).toBe("update-needed");
    expect(db.calls.reportUpdates).toBe(1);
    expect(db.calls.questionUpdates).toBe(1);
    expect(db.events[0]).toMatchObject({
      actorId: userId, eventType: "resolved", payload: { decision: "corrected" }
    });
  });

  it("allows only an administrator to suspend a question", async () => {
    const editorDb = fixture(["editor"]);
    await expect(resolveEditorialQuestionReport({
      repository: editorDb.repository, authenticatedUserId: userId, reportId, eventAt,
      resolution: { decision: "suspended", reviewedAt: "2026-12-06", adminComment: "Suspension." }
    })).rejects.toThrow(/insufficient editorial permissions/);
    expect(editorDb.calls.reportReads).toBe(0);

    const adminDb = fixture(["admin"]);
    const result = await resolveEditorialQuestionReport({
      repository: adminDb.repository, authenticatedUserId: userId, reportId, eventAt,
      resolution: { decision: "suspended", reviewedAt: "2026-12-06", adminComment: "Suspension." }
    });
    expect(result.question.status).toBe("suspended");
    expect(adminDb.events[0].payload.decision).toBe("suspended");
  });

  it("denies expert validators from treating candidate reports as editors", async () => {
    const db = fixture(["expert_validator"]);
    await expect(moveQuestionReportIntoReview({
      repository: db.repository, authenticatedUserId: userId, reportId, eventAt
    })).rejects.toThrow(/insufficient editorial permissions/);
    expect(db.calls.reportReads).toBe(0);
  });

  it("does not read or mutate a report when authorization fails", async () => {
    const db = fixture(["candidate"]);
    await expect(resolveEditorialQuestionReport({
      repository: db.repository, authenticatedUserId: userId, reportId, eventAt,
      resolution: { decision: "confirmed-no-change", reviewedAt: "2026-12-06", adminComment: "Vérifié." }
    })).rejects.toThrow(/insufficient editorial permissions/);
    expect(db.calls.reportReads).toBe(0);
    expect(db.calls.reportUpdates).toBe(0);
    expect(db.events).toHaveLength(0);
  });

  it("fails safely when the report or its question is missing", async () => {
    const missingReport = fixture(["admin"], { report: null });
    await expect(moveQuestionReportIntoReview({
      repository: missingReport.repository, authenticatedUserId: userId, reportId, eventAt
    })).rejects.toThrow(/report was not found/);

    const missingQuestion = fixture(["admin"], { question: null });
    await expect(resolveEditorialQuestionReport({
      repository: missingQuestion.repository, authenticatedUserId: userId, reportId, eventAt,
      resolution: { decision: "confirmed-no-change", reviewedAt: "2026-12-06", adminComment: "Vérifié." }
    })).rejects.toThrow(/question was not found/);
  });

  it("does not append an audit event if the conditional report update fails", async () => {
    const db = fixture(["admin"], { failReportUpdate: true });
    await expect(resolveEditorialQuestionReport({
      repository: db.repository, authenticatedUserId: userId, reportId, eventAt,
      resolution: { decision: "confirmed-no-change", reviewedAt: "2026-12-06", adminComment: "Vérifié." }
    })).rejects.toThrow(/status conflict/);
    expect(db.events).toHaveLength(0);
  });

  it("validates the authenticated ID, report ID and audit timestamp before opening a transaction", async () => {
    let transactions = 0;
    const db = fixture(["admin"]);
    const repository: EditorialReportRepository = {
      async withEditorialTransaction(operation) {
        transactions++;
        return db.repository.withEditorialTransaction(operation);
      }
    };
    await expect(moveQuestionReportIntoReview({
      repository, authenticatedUserId: " ", reportId, eventAt
    })).rejects.toThrow(/authenticated editorial user ID/);
    await expect(moveQuestionReportIntoReview({
      repository, authenticatedUserId: userId, reportId: " ", eventAt
    })).rejects.toThrow(/report ID/);
    await expect(moveQuestionReportIntoReview({
      repository, authenticatedUserId: userId, reportId, eventAt: "2026-12-06"
    })).rejects.toThrow(/canonical ISO timestamp/);
    expect(transactions).toBe(0);
  });
});
