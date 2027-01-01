import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { LearningProgress } from "./learning-progress";
import { buildWeeklyAdaptation } from "./candidate-weekly-adaptation";
import { buildCandidateWeeklyReview } from "./candidate-weekly-review";
import { createServerAuthContext, type ServerAuthProvider } from "./server-auth";
import type { CandidatePreparation } from "./candidate-account";
import type { CandidateDiagnosticRecord } from "./candidate-diagnostic-service";
import type { CandidateDiagnosticResponse } from "./candidate-diagnostic";
import type { InitialProgram } from "./program";
import { buildCandidateInitialProgram, type ObjectiveDiagnosticEvidence } from "./candidate-initial-program";

export type CandidateProgramStatus = "proposed" | "approved" | "rejected" | "archived";
export interface CandidateProgramRecord {
  id: string;
  candidateId: string;
  preparationId: string;
  diagnosticId: string;
  track: CandidatePreparation["track"];
  planVersion: number;
  catalogVersion: string;
  startDate: string;
  targetExamDate: string;
  status: CandidateProgramStatus;
  program: InitialProgram;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
}
export type CandidateProgramSessionStatus = "pending" | "completed" | "missed" | "skipped";
export interface CandidateProgramSessionState {
  programId: string;
  sessionId: string;
  status: CandidateProgramSessionStatus;
  originalDate: string;
  scheduledDate: string;
  title: string;
  sessionType: string;
  durationMinutes: number;
  actualDurationMinutes?: number;
  completedAt?: string;
  updatedAt: string;
}
export interface CandidateProgramTransaction {
  getActivePreparation(): Promise<CandidatePreparation | null>;
  getLatestCompletedDiagnostic(preparationId: string): Promise<CandidateDiagnosticRecord | null>;
  listDiagnosticResponses(diagnosticId: string): Promise<CandidateDiagnosticResponse[]>;
  getLatestCompletedObjectiveDiagnostic(preparationId: string, track: CandidatePreparation["track"], catalogVersion: string): Promise<ObjectiveDiagnosticEvidence | null>;
  getProposedProgram(preparationId: string): Promise<CandidateProgramRecord | null>;
  getApprovedProgram(preparationId: string): Promise<CandidateProgramRecord | null>;
  listProgramHistory(preparationId: string): Promise<CandidateProgramRecord[]>;
  getNextPlanVersion(preparationId: string): Promise<number>;
  insertProgram(program: CandidateProgramRecord): Promise<void>;
  getWeeklyProgress(preparation: CandidatePreparation, today: string): Promise<LearningProgress>;
  approveProgram(preparationId: string, programId: string, updatedAt: string, preservedStates?: CandidateProgramSessionState[]): Promise<CandidateProgramRecord>;
  rejectProgram(preparationId: string, programId: string, updatedAt: string): Promise<CandidateProgramRecord>;
  listSessionStates(programId: string): Promise<CandidateProgramSessionState[]>;
  updateSessionState(preparationId: string, programId: string, sessionId: string, status: Exclude<CandidateProgramSessionStatus, "pending">, actualDurationMinutes: number | null, updatedAt: string): Promise<CandidateProgramSessionState>;
}
export interface CandidateProgramRepository {
  withCandidateTransaction<T>(candidateId: string, operation: (transaction: CandidateProgramTransaction) => Promise<T>): Promise<T>;
}
export type CandidateProgramServiceResponse =
  | { status: 200 | 201; body: { data: unknown } }
  | { status: 400 | 401 | 404 | 409 | 500; body: { error: { code: string; message: string } } };

function failure(status: 400 | 401 | 404 | 409 | 500, code: string, message: string): CandidateProgramServiceResponse {
  return { status, body: { error: { code, message } } };
}
function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function mapFailure(error: unknown): CandidateProgramServiceResponse {
  if (error instanceof Error && /body must|unsupported fields|targetExamDate|real YYYY-MM-DD|programId must|sessionId must|status must|actualDurationMinutes/.test(error.message)) {
    return failure(400, "invalid_request", error.message);
  }
  if (error instanceof Error && /No active candidate preparation/i.test(error.message)) {
    return failure(409, "conflict", "Aucune préparation active. Configure d'abord ton parcours candidat.");
  }
  if (error instanceof Error && /completed diagnostic/i.test(error.message)) {
    return failure(409, "conflict", "Termine ton auto-positionnement avant de générer un programme.");
  }
  if (error instanceof Error && /target exam date/i.test(error.message)) {
    return failure(409, "conflict", "Une date cible de concours est nécessaire pour construire le programme.");
  }
  if (error instanceof Error && /Weekly adaptation has no useful free slot/i.test(error.message)) return failure(409, "conflict", "Aucune adaptation sûre : pas de besoin mesuré non planifié, de créneau libre ou de révision moins prioritaire remplaçable.");
  if (error instanceof Error && /Weekly adaptation/i.test(error.message)) return failure(409, "conflict", "Cette adaptation n’est plus disponible. Refuse la proposition si nécessaire puis actualise ton bilan.");
  if (error instanceof Error && /already has a proposed programme|catalogue version|belong to this candidate|stale programme|Stale programme|Session updates require|session is immutable|Missed candidate sessions|Completed or skipped candidate sessions|Pending candidate sessions/i.test(error.message)) {
    return failure(409, "conflict", error.message);
  }
  if (error instanceof Error && /not found/i.test(error.message)) return failure(404, "not_found", "Programme candidat introuvable.");
  return failure(500, "internal_error", "Une erreur interne est survenue. Réessaie ultérieurement.");
}

export function createCandidateProgramService(input: {
  authenticator: ServerAuthProvider;
  repository: CandidateProgramRepository;
  today?: () => string;
}) {
  const today = input.today ?? (() => new Date().toISOString().slice(0, 10));
  return {
    async getProgram(): Promise<CandidateProgramServiceResponse> {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connecte-toi pour accéder à ton programme.");
        const data = await input.repository.withCandidateTransaction(auth.userId, async transaction => {
          const preparation = await transaction.getActivePreparation();
          if (!preparation) throw new Error("No active candidate preparation");
          const [proposed, approved, history, completedDiagnostic] = await Promise.all([
            transaction.getProposedProgram(preparation.id),
            transaction.getApprovedProgram(preparation.id),
            transaction.listProgramHistory(preparation.id),
            transaction.getLatestCompletedDiagnostic(preparation.id)
          ]);
          const sessionStates = approved ? await transaction.listSessionStates(approved.id) : [];
          return {
            track: preparation.track,
            preparationId: preparation.id,
            targetExamDate: approved?.targetExamDate ?? preparation.targetExamDate ?? null,
            diagnosticCompleted: completedDiagnostic !== null,
            proposed,
            approved,
            sessionStates,
            history
          };
        });
        return { status: 200, body: { data } };
      } catch (error) { return mapFailure(error); }
    },

    async getWeeklyReview(): Promise<CandidateProgramServiceResponse> {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connecte-toi pour accéder à ton bilan.");
        const date = today();
        const data = await input.repository.withCandidateTransaction(auth.userId, async transaction => {
          const preparation = await transaction.getActivePreparation();
          if (!preparation) throw new Error("No active candidate preparation");
          const approved = await transaction.getApprovedProgram(preparation.id);
          if (!approved) return null;
          const states = await transaction.listSessionStates(approved.id);
          const progress = await transaction.getWeeklyProgress(preparation,date);
          return buildCandidateWeeklyReview({today:date,preparation,approved,states,progress});
        });
        return {status:200,body:{data}};
      } catch(error) {return mapFailure(error);}
    },

    async generateProposal(body: unknown): Promise<CandidateProgramServiceResponse> {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connecte-toi pour générer ton programme.");
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("body must be an object");
        const record = body as Record<string, unknown>;
        const weekly = record.mode === "weekly";
        if (Object.keys(record).some(key => key !== "targetExamDate" && key !== "mode") ||
          (record.mode !== undefined && !weekly) || (weekly && record.targetExamDate !== undefined)) throw new Error("body contains unsupported fields");
        if (record.targetExamDate !== undefined && !isDate(record.targetExamDate)) throw new Error("targetExamDate must be a real YYYY-MM-DD date");
        const now = new Date().toISOString();
        const startDate = today();
        const data = await input.repository.withCandidateTransaction(auth.userId, async transaction => {
          const preparation = await transaction.getActivePreparation();
          if (!preparation) throw new Error("No active candidate preparation");
          const existingProposal = await transaction.getProposedProgram(preparation.id);
          if (existingProposal) throw new Error("Candidate already has a proposed programme");
          if (weekly) {
            const source = await transaction.getApprovedProgram(preparation.id);
            if (!source) throw new Error("Weekly adaptation requires an approved programme");
            const states = await transaction.listSessionStates(source.id);
            const progress = await transaction.getWeeklyProgress(preparation, startDate);
            const nextVersion = await transaction.getNextPlanVersion(preparation.id);
            const revised = buildWeeklyAdaptation({today:startDate,preparation,approved:source,states,progress,planVersion:nextVersion});
            if (!revised) throw new Error("Weekly adaptation has no useful free slot");
            const program: CandidateProgramRecord = {
              ...source,id:randomUUID(),planVersion:nextVersion,status:"proposed",program:revised,createdAt:now,updatedAt:now
            };
            delete program.approvedAt;
            await transaction.insertProgram(program);
            return {program,mockExamPolicyIncluded: false};
          }
          const approved = await transaction.getApprovedProgram(preparation.id);
          // A refused or pending proposal is not the active date. Reuse an approved
          // date before the initial preparation default; only the request can override it.
          const targetExamDate = (record.targetExamDate as string | undefined) ?? approved?.targetExamDate ?? preparation.targetExamDate;
          if (!targetExamDate) throw new Error("A target exam date is required before generating a programme");
          if (targetExamDate <= startDate) throw new Error("targetExamDate must be after the programme start date");
          const diagnostic = await transaction.getLatestCompletedDiagnostic(preparation.id);
          if (!diagnostic) throw new Error("A completed diagnostic is required before generating a programme");
          const responses = await transaction.listDiagnosticResponses(diagnostic.id);
          const objectiveEvidence = await transaction.getLatestCompletedObjectiveDiagnostic(preparation.id, preparation.track, diagnostic.catalogVersion);
          const planVersion = await transaction.getNextPlanVersion(preparation.id);
          const preparationForPlan: CandidatePreparation = { ...preparation, targetExamDate };
          const generated = buildCandidateInitialProgram({
            preparation: preparationForPlan, diagnostic, responses, startDate, planVersion, objectiveEvidence
          });
          const program: CandidateProgramRecord = {
            id: randomUUID(),
            candidateId: auth.userId,
            preparationId: preparation.id,
            diagnosticId: diagnostic.id,
            track: preparation.track,
            planVersion,
            catalogVersion: generated.catalogVersion,
            startDate,
            targetExamDate,
            status: "proposed",
            program: generated.program,
            createdAt: now,
            updatedAt: now
          };
          await transaction.insertProgram(program);
          return { program, mockExamPolicyIncluded: generated.mockExamPolicyIncluded };
        });
        return { status: 201, body: { data } };
      } catch (error) { return mapFailure(error); }
    },

    async decideProposal(body: unknown): Promise<CandidateProgramServiceResponse> {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connecte-toi pour valider ton programme.");
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("body must be an object");
        const record = body as Record<string, unknown>;
        if (Object.keys(record).some(key => !["programId", "decision"].includes(key))) throw new Error("body contains unsupported fields");
        if (!isUuid(record.programId)) throw new Error("programId must be a valid UUID");
        if (record.decision !== "approve" && record.decision !== "reject") throw new Error("decision must be approve or reject");
        const now = new Date().toISOString();
        const data = await input.repository.withCandidateTransaction(auth.userId, async transaction => {
          const preparation = await transaction.getActivePreparation();
          if (!preparation) throw new Error("No active candidate preparation");
          let preservedStates: CandidateProgramSessionState[] | undefined;
          if (record.decision === "approve") {
            const proposal = await transaction.getProposedProgram(preparation.id);
            if (!proposal || proposal.id !== record.programId) throw new Error("Stale programme proposal not found");
            const revision = proposal.program.weeklyAdaptation;
            if (revision) {
              const source = await transaction.getApprovedProgram(preparation.id);
              if (!source || source.id !== revision.sourceProgramId || revision.preparationVersion !== preparation.version || revision.proposedOn !== today()) {
                throw new Error("Weekly adaptation is stale");
              }
              preservedStates = await transaction.listSessionStates(source.id);
              const progress = await transaction.getWeeklyProgress(preparation,today());
              const refreshed = buildWeeklyAdaptation({today:today(),preparation,approved:source,states:preservedStates,progress,planVersion:proposal.planVersion});
              if (!refreshed || !isDeepStrictEqual(refreshed,proposal.program)) throw new Error("Weekly adaptation is stale");
            }
          }
          const program = record.decision === "approve"
            ? await transaction.approveProgram(preparation.id, record.programId as string, now, preservedStates)
            : await transaction.rejectProgram(preparation.id, record.programId as string, now);
          const approved = await transaction.getApprovedProgram(preparation.id);
          const sessionStates = approved ? await transaction.listSessionStates(approved.id) : [];
          return { program, sessionStates };
        });
        return { status: 200, body: { data } };
      } catch (error) { return mapFailure(error); }
    },

    async updateSessionStatus(body: unknown): Promise<CandidateProgramServiceResponse> {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connecte-toi pour mettre à jour tes séances.");
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("body must be an object");
        const record = body as Record<string, unknown>;
        if (Object.keys(record).some(key => !["programId", "sessionId", "status", "actualDurationMinutes"].includes(key))) {
          throw new Error("body contains unsupported fields");
        }
        if (!isUuid(record.programId)) throw new Error("programId must be a valid UUID");
        if (typeof record.sessionId !== "string" || !record.sessionId.trim() || record.sessionId.length > 128) {
          throw new Error("sessionId must be a non-empty string");
        }
        if (record.status !== "completed" && record.status !== "missed" && record.status !== "skipped") {
          throw new Error("status must be completed, missed or skipped");
        }
        if (record.actualDurationMinutes !== undefined
          && (!Number.isInteger(record.actualDurationMinutes) || (record.actualDurationMinutes as number) < 1 || (record.actualDurationMinutes as number) > 480)) {
          throw new Error("actualDurationMinutes must be an integer between 1 and 480");
        }
        if (record.status !== "completed" && record.actualDurationMinutes !== undefined) {
          throw new Error("actualDurationMinutes is only valid for completed sessions");
        }
        const now = new Date().toISOString();
        const data = await input.repository.withCandidateTransaction(auth.userId, async transaction => {
          const preparation = await transaction.getActivePreparation();
          if (!preparation) throw new Error("No active candidate preparation");
          const approved = await transaction.getApprovedProgram(preparation.id);
          if (!approved || approved.id !== record.programId) throw new Error("Session updates require the currently approved programme");
          const sessionState = await transaction.updateSessionState(
            preparation.id, approved.id, record.sessionId as string,
            record.status as Exclude<CandidateProgramSessionStatus, "pending">,
            record.actualDurationMinutes === undefined ? null : record.actualDurationMinutes as number,
            now
          );
          return { sessionState };
        });
        return { status: 200, body: { data } };
      } catch (error) { return mapFailure(error); }
    }
  };
}
