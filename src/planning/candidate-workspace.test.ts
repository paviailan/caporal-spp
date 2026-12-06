import { describe, expect, it } from "vitest";
import { createCandidatePreparation, createCandidateProfile, changeCandidatePreparationStatus, type CandidatePreparation } from "./candidate-account";
import {
  loadCandidateWorkspace,
  type CandidateMockExamSummary,
  type CandidateProgramRecord,
  type CandidateWorkspaceReadTransaction,
  type CandidateWorkspaceRepository
} from "./candidate-workspace";
import type { LearningProgress } from "./learning-progress";
import type { InitialProgram } from "./program";

const candidateId = "candidate-1";
const createdAt = "2026-12-05T12:00:00.000Z";
const updatedAt = "2026-12-06T12:00:00.000Z";
const profile = createCandidateProfile({
  id: candidateId, authUserId: candidateId, displayName: "Alex", createdAt
});
const preparation = createCandidatePreparation({
  id: "prep-1", candidateId, track: "external-classic", createdAt,
  targetExamDate: "2027-06-20",
  weeklyAvailability: [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }],
  weeklyTargetMinutes: 90
});

function program(overrides: Partial<CandidateProgramRecord> = {}): CandidateProgramRecord {
  const plan = {
    track: "external-classic", startDate: "2026-12-05", examDate: "2027-06-20",
    generatedAtVersion: 1, weeks: [], totalPlannedMinutes: 0, totalAvailableMinutes: 0,
    warnings: [], unscheduledChapterIds: [], unscheduledReviewChapterIds: [],
    unscheduledMockExamWeeks: [], unscheduledOralPracticeWeeks: []
  } as InitialProgram;
  return {
    id: "program-1", preparationId: "prep-1", track: "external-classic",
    status: "active", version: 1, generatedAt: createdAt, approvedAt: updatedAt, plan,
    ...overrides
  };
}

function exam(sessionId: string, finalizedAt: string, overrides: Partial<CandidateMockExamSummary> = {}): CandidateMockExamSummary {
  return {
    sessionId, track: "external-classic", finalizedAt, accuracyPercent: 75,
    totalQuestions: 40, scoredQuestions: 40, invalidatedQuestions: 0, ...overrides
  };
}

function repositoryFixture(input: {
  candidateProfile?: typeof profile | null;
  preparations?: CandidatePreparation[];
  progress?: LearningProgress | null;
  activeProgram?: CandidateProgramRecord | null;
  exams?: CandidateMockExamSummary[];
} = {}) {
  const calls = { progress: 0, program: 0, exams: 0, scope: 0 };
  const transaction: CandidateWorkspaceReadTransaction = {
    async getProfile() { return input.candidateProfile === undefined ? profile : input.candidateProfile; },
    async listPreparations() { return input.preparations ?? [preparation]; },
    async getLearningProgress() { calls.progress++; return input.progress ?? null; },
    async getActiveProgram() { calls.program++; return input.activeProgram ?? null; },
    async listRecentMockExams(_id, limit) {
      calls.exams++;
      return [...(input.exams ?? [])].sort((a, b) =>
        b.finalizedAt.localeCompare(a.finalizedAt) || a.sessionId.localeCompare(b.sessionId)
      ).slice(0, limit);
    }
  };
  const repository: CandidateWorkspaceRepository = {
    async withCandidateReadScope(id, operation) {
      calls.scope++;
      if (id !== candidateId) throw new Error("Read scope denied");
      return operation(transaction);
    }
  };
  return { repository, calls };
}

describe("candidate workspace read model", () => {
  it("returns profile and archived preparations when no preparation is active", async () => {
    const archived = changeCandidatePreparationStatus(preparation, {
      status: "archived", expectedVersion: 1, updatedAt
    });
    const store = repositoryFixture({ preparations: [archived] });
    const workspace = await loadCandidateWorkspace({
      repository: store.repository, authenticatedCandidateId: candidateId
    });
    expect(workspace.activePreparation).toBeNull();
    expect(workspace.learningProgress).toBeNull();
    expect(workspace.activeProgram).toBeNull();
    expect(workspace.recentMockExams).toEqual([]);
    expect(workspace.preparations[0].status).toBe("archived");
    expect(store.calls.progress).toBe(0);
  });

  it("loads the active preparation, learning progress, program and bounded exam summaries", async () => {
    const exams = [
      exam("exam-old", "2026-12-05T13:00:00.000Z"),
      exam("exam-new", "2026-12-06T13:00:00.000Z")
    ];
    const store = repositoryFixture({ activeProgram: program(), exams });
    const workspace = await loadCandidateWorkspace({
      repository: store.repository, authenticatedCandidateId: candidateId, recentExamLimit: 1
    });
    expect(workspace.activePreparation?.id).toBe("prep-1");
    expect(workspace.activeProgram?.id).toBe("program-1");
    expect(workspace.recentMockExams.map(item => item.sessionId)).toEqual(["exam-new"]);
    expect(store.calls).toEqual({ progress: 1, program: 1, exams: 1, scope: 1 });
  });

  it("rejects missing or foreign authenticated profiles", async () => {
    const missing = repositoryFixture({ candidateProfile: null });
    await expect(loadCandidateWorkspace({
      repository: missing.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/does not belong/);
    const foreign = createCandidateProfile({
      id: "candidate-2", authUserId: "candidate-2", displayName: "Other", createdAt
    });
    const other = repositoryFixture({ candidateProfile: foreign });
    await expect(loadCandidateWorkspace({
      repository: other.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/does not belong/);
  });

  it("rejects preparations belonging to another candidate or duplicate IDs", async () => {
    const foreign = { ...preparation, candidateId: "candidate-2" };
    const store = repositoryFixture({ preparations: [foreign] });
    await expect(loadCandidateWorkspace({
      repository: store.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/foreign candidate/);
    const duplicate = repositoryFixture({ preparations: [preparation, { ...preparation }] });
    await expect(loadCandidateWorkspace({
      repository: duplicate.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/invalid or foreign/);
  });

  it("rejects corrupted preparation status and version records", async () => {
    const badStatus = repositoryFixture({
      preparations: [{ ...preparation, status: "unknown" as never }]
    });
    await expect(loadCandidateWorkspace({
      repository: badStatus.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/invalid or foreign/);
    const badVersion = repositoryFixture({
      preparations: [{ ...preparation, version: 0 }]
    });
    await expect(loadCandidateWorkspace({
      repository: badVersion.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/invalid or foreign/);
  });

  it("rejects more than one active preparation", async () => {
    const second = { ...preparation, id: "prep-2", track: "external-spv" as const };
    const store = repositoryFixture({ preparations: [preparation, second] });
    await expect(loadCandidateWorkspace({
      repository: store.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/multiple active/);
  });

  it("rejects learning progress for another pathway", async () => {
    const progress = { track: "external-spv" } as unknown as LearningProgress;
    const store = repositoryFixture({ progress });
    await expect(loadCandidateWorkspace({
      repository: store.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/different exam track/);
  });

  it("rejects a program not owned by the active preparation or from another pathway", async () => {
    const wrongPreparation = program({ preparationId: "prep-elsewhere" });
    const store1 = repositoryFixture({ activeProgram: wrongPreparation });
    await expect(loadCandidateWorkspace({
      repository: store1.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/does not match/);
    const wrongTrack = program({ track: "external-spv" });
    const store2 = repositoryFixture({ activeProgram: wrongTrack });
    await expect(loadCandidateWorkspace({
      repository: store2.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/does not match/);
  });

  it("rejects invalid exam summary counts, tracks and duplicate session IDs", async () => {
    const invalidCounts = repositoryFixture({ exams: [exam("exam-1", updatedAt, { scoredQuestions: 45 })] });
    await expect(loadCandidateWorkspace({
      repository: invalidCounts.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/invalid or cross-track/);
    const wrongTrack = repositoryFixture({ exams: [exam("exam-1", updatedAt, { track: "external-spv" })] });
    await expect(loadCandidateWorkspace({
      repository: wrongTrack.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/invalid or cross-track/);
    const duplicate = repositoryFixture({ exams: [exam("same", updatedAt), exam("same", createdAt)] });
    await expect(loadCandidateWorkspace({
      repository: duplicate.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/invalid or cross-track/);
  });

  it("validates the requested recent exam limit", async () => {
    const store = repositoryFixture();
    await expect(loadCandidateWorkspace({
      repository: store.repository, authenticatedCandidateId: candidateId, recentExamLimit: 0
    })).rejects.toThrow(/between 1 and 20/);
    expect(store.calls.scope).toBe(0);
  });

  it("rejects a malformed recent exam timestamp", async () => {
    const store = repositoryFixture({ exams: [exam("exam-1", "2026-02-30T12:00:00.000Z")] });
    await expect(loadCandidateWorkspace({
      repository: store.repository, authenticatedCandidateId: candidateId
    })).rejects.toThrow(/canonical ISO/);
  });
});
