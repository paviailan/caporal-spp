import type { CandidatePreparation, CandidateProfile } from "./candidate-account";
import type { LearningProgress } from "./learning-progress";
import type { InitialProgram } from "./program";
import type { ExamTrack } from "./types";

export interface CandidateProgramRecord {
  id: string;
  preparationId: string;
  track: ExamTrack;
  status: "draft" | "active" | "archived";
  version: number;
  generatedAt: string;
  approvedAt?: string;
  plan: InitialProgram;
}

export interface CandidateMockExamSummary {
  sessionId: string;
  track: ExamTrack;
  finalizedAt: string;
  accuracyPercent: number;
  totalQuestions: number;
  scoredQuestions: number;
  invalidatedQuestions: number;
}

export interface CandidateWorkspace {
  profile: CandidateProfile;
  preparations: CandidatePreparation[];
  activePreparation: CandidatePreparation | null;
  learningProgress: LearningProgress | null;
  activeProgram: CandidateProgramRecord | null;
  recentMockExams: CandidateMockExamSummary[];
}

export interface CandidateWorkspaceReadTransaction {
  getProfile(): Promise<CandidateProfile | null>;
  listPreparations(): Promise<CandidatePreparation[]>;
  getLearningProgress(preparationId: string): Promise<LearningProgress | null>;
  getActiveProgram(preparationId: string): Promise<CandidateProgramRecord | null>;
  listRecentMockExams(preparationId: string, limit: number): Promise<CandidateMockExamSummary[]>;
}

export interface CandidateWorkspaceRepository {
  /** Repository implementation must scope every query to the authenticated candidate. */
  withCandidateReadScope<T>(
    authenticatedCandidateId: string,
    operation: (transaction: CandidateWorkspaceReadTransaction) => Promise<T>
  ): Promise<T>;
}

function assertTrack(track: string): asserts track is ExamTrack {
  if (track !== "external-classic" && track !== "external-spv") {
    throw new Error("Workspace contains an unsupported exam track");
  }
}

function assertTimestamp(value: string, field: string): void {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) {
    throw new Error(`${field} must be a canonical ISO timestamp`);
  }
}

/**
 * Read model for the authenticated candidate home space.
 * It deliberately returns exam summaries, not answer keys or detailed corrections.
 */
export async function loadCandidateWorkspace(input: {
  repository: CandidateWorkspaceRepository;
  authenticatedCandidateId: string;
  recentExamLimit?: number;
}): Promise<CandidateWorkspace> {
  if (typeof input.authenticatedCandidateId !== "string" || !input.authenticatedCandidateId.trim()) {
    throw new Error("An authenticated candidate ID is required");
  }
  const limit = input.recentExamLimit ?? 5;
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new Error("Recent exam limit must be between 1 and 20");
  }

  return input.repository.withCandidateReadScope(input.authenticatedCandidateId, async transaction => {
    const profile = await transaction.getProfile();
    if (!profile || profile.id !== input.authenticatedCandidateId
      || profile.authUserId !== input.authenticatedCandidateId) {
      throw new Error("Candidate profile does not belong to the authenticated user");
    }
    const preparations = await transaction.listPreparations();
    if (!Array.isArray(preparations)) throw new Error("Candidate preparations must be an array");
    const ids = new Set<string>();
    for (const preparation of preparations) {
      if (!preparation || typeof preparation !== "object"
        || preparation.candidateId !== profile.id
        || typeof preparation.id !== "string" || !preparation.id.trim()
        || ids.has(preparation.id)
        || !["active", "paused", "archived"].includes(preparation.status)
        || !Number.isInteger(preparation.version) || preparation.version < 1
        || !Array.isArray(preparation.weeklyAvailability)
        || !Number.isInteger(preparation.weeklyTargetMinutes) || preparation.weeklyTargetMinutes < 20
        || typeof preparation.physicalPreparationEnabled !== "boolean") {
        throw new Error("Workspace contains invalid or foreign candidate preparations");
      }
      assertTimestamp(preparation.createdAt, "Preparation createdAt");
      assertTimestamp(preparation.updatedAt, "Preparation updatedAt");
      ids.add(preparation.id);
      assertTrack(preparation.track);
    }
    const active = preparations.filter(preparation => preparation.status === "active");
    if (active.length > 1) throw new Error("Candidate cannot have multiple active preparations");
    const activePreparation = active[0] ?? null;
    const sortedPreparations = [...preparations].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));

    if (!activePreparation) {
      return {
        profile: { ...profile },
        preparations: sortedPreparations,
        activePreparation: null,
        learningProgress: null,
        activeProgram: null,
        recentMockExams: []
      };
    }

    const [learningProgress, activeProgram, recentMockExams] = await Promise.all([
      transaction.getLearningProgress(activePreparation.id),
      transaction.getActiveProgram(activePreparation.id),
      transaction.listRecentMockExams(activePreparation.id, limit)
    ]);

    if (learningProgress && learningProgress.track !== activePreparation.track) {
      throw new Error("Learning progress belongs to a different exam track");
    }
    if (activeProgram) {
      if (!activeProgram.plan || typeof activeProgram !== "object") {
        throw new Error("Active program record is malformed");
      }
      assertTrack(activeProgram.track);
      assertTimestamp(activeProgram.generatedAt, "Program generatedAt");
      if (activeProgram.status !== "active" || activeProgram.preparationId !== activePreparation.id
        || activeProgram.track !== activePreparation.track
        || activeProgram.plan.track !== activePreparation.track
        || !Number.isInteger(activeProgram.version) || activeProgram.version < 1) {
        throw new Error("Active program does not match the candidate preparation");
      }
      if (activeProgram.approvedAt) assertTimestamp(activeProgram.approvedAt, "Program approvedAt");
    }
    if (!Array.isArray(recentMockExams)) throw new Error("Recent mock exam results must be an array");
    const examIds = new Set<string>();
    for (const exam of recentMockExams) {
      if (!exam || typeof exam.sessionId !== "string" || !exam.sessionId.trim()
        || examIds.has(exam.sessionId) || exam.track !== activePreparation.track
        || !Number.isInteger(exam.accuracyPercent) || exam.accuracyPercent < 0 || exam.accuracyPercent > 100
        || !Number.isInteger(exam.totalQuestions) || exam.totalQuestions < 0
        || !Number.isInteger(exam.scoredQuestions) || exam.scoredQuestions < 0
        || !Number.isInteger(exam.invalidatedQuestions) || exam.invalidatedQuestions < 0
        || exam.scoredQuestions + exam.invalidatedQuestions > exam.totalQuestions) {
        throw new Error("Workspace contains an invalid or cross-track mock exam summary");
      }
      assertTimestamp(exam.finalizedAt, "Mock exam finalizedAt");
      examIds.add(exam.sessionId);
    }
    const sortedExams = [...recentMockExams].sort((a, b) =>
      b.finalizedAt.localeCompare(a.finalizedAt) || a.sessionId.localeCompare(b.sessionId)).slice(0, limit);

    return {
      profile: { ...profile },
      preparations: sortedPreparations,
      activePreparation: { ...activePreparation, weeklyAvailability: activePreparation.weeklyAvailability.map(slot => ({ ...slot })) },
      learningProgress,
      activeProgram,
      recentMockExams: sortedExams
    };
  });
}
