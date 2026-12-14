import { randomUUID } from "node:crypto";
import { createServerAuthContext, type ServerAuthProvider } from "./server-auth";
import {
  buildCandidateDiagnosticBlueprint,
  summarizeCandidateDiagnostic,
  validateCandidateDiagnosticResponses,
  type CandidateDiagnosticResponse
} from "./candidate-diagnostic";

export interface CandidateDiagnosticRecord {
  id: string;
  candidateId: string;
  preparationId: string;
  track: "external-classic" | "external-spv";
  catalogVersion: string;
  status: "in-progress" | "completed";
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}
export interface CandidateDiagnosticTransaction {
  getActivePreparation(): Promise<{ id: string; track: "external-classic" | "external-spv" } | null>;
  getActiveDiagnostic(preparationId: string): Promise<CandidateDiagnosticRecord | null>;
  getLatestCompletedDiagnostic(preparationId: string): Promise<CandidateDiagnosticRecord | null>;
  listResponses(diagnosticId: string): Promise<CandidateDiagnosticResponse[]>;
  createDiagnostic(diagnostic: CandidateDiagnosticRecord): Promise<void>;
  upsertResponses(diagnosticId: string, responses: CandidateDiagnosticResponse[], updatedAt: string): Promise<void>;
  completeDiagnostic(diagnosticId: string, updatedAt: string): Promise<CandidateDiagnosticRecord>;
}
export interface CandidateDiagnosticRepository {
  withCandidateTransaction<T>(candidateId: string, operation: (transaction: CandidateDiagnosticTransaction) => Promise<T>): Promise<T>;
}
export type CandidateDiagnosticServiceResponse =
  | { status: 200 | 201; body: { data: unknown } }
  | { status: 400 | 401 | 404 | 409 | 500; body: { error: { code: string; message: string } } };

function failure(status: 400 | 401 | 404 | 409 | 500, code: string, message: string): CandidateDiagnosticServiceResponse {
  return { status, body: { error: { code, message } } };
}
function mapFailure(error: unknown): CandidateDiagnosticServiceResponse {
  if (error instanceof Error && /body must|body contains|complete must|responses must|response |unknown chapter|duplicate responses|invalid level|Every chapter|unsupported fields/.test(error.message)) {
    return failure(400, "invalid_request", error.message);
  }
  if (error instanceof Error && /No active candidate preparation|diagnostic is already completed|catalog version changed|Stale diagnostic/.test(error.message)) {
    return failure(409, "conflict", "Cette préparation ne permet plus de modifier ce diagnostic. Recharge ton espace candidat.");
  }
  if (error instanceof Error && /not found/i.test(error.message)) return failure(404, "not_found", "Préparation candidate introuvable.");
  return failure(500, "internal_error", "Une erreur interne est survenue. Réessaie ultérieurement.");
}

export function createCandidateDiagnosticService(input: {
  authenticator: ServerAuthProvider;
  repository: CandidateDiagnosticRepository;
}) {
  return {
    async getDiagnostic(): Promise<CandidateDiagnosticServiceResponse> {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connecte-toi pour accéder à ton diagnostic.");
        const data = await input.repository.withCandidateTransaction(auth.userId, async transaction => {
          const preparation = await transaction.getActivePreparation();
          if (!preparation) throw new Error("No active candidate preparation");
          const blueprint = buildCandidateDiagnosticBlueprint(preparation.track);
          const active = await transaction.getActiveDiagnostic(preparation.id);
          const latestCompleted = active ? null : await transaction.getLatestCompletedDiagnostic(preparation.id);
          const diagnostic = active ?? latestCompleted;
          const responses = diagnostic ? await transaction.listResponses(diagnostic.id) : [];
          const summary = summarizeCandidateDiagnostic(blueprint, responses);
          return { ...blueprint, diagnostic, responses, summary };
        });
        return { status: 200, body: { data } };
      } catch (error) { return mapFailure(error); }
    },

    async saveDiagnostic(body: unknown): Promise<CandidateDiagnosticServiceResponse> {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connecte-toi pour accéder à ton diagnostic.");
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("body must be an object");
        const record = body as Record<string, unknown>;
        if (Object.keys(record).some(key => !["responses", "complete"].includes(key))) throw new Error("body contains unsupported fields");
        const complete = record.complete;
        if (typeof complete !== "boolean") throw new Error("complete must be a boolean");
        const now = new Date().toISOString();
        const data = await input.repository.withCandidateTransaction(auth.userId, async transaction => {
          const preparation = await transaction.getActivePreparation();
          if (!preparation) throw new Error("No active candidate preparation");
          const blueprint = buildCandidateDiagnosticBlueprint(preparation.track);
          const responses = validateCandidateDiagnosticResponses(blueprint, record.responses, complete);
          let diagnostic = await transaction.getActiveDiagnostic(preparation.id);
          if (!diagnostic) {
            diagnostic = {
              id: randomUUID(), candidateId: auth.userId, preparationId: preparation.id,
              track: preparation.track, catalogVersion: blueprint.catalogVersion,
              status: "in-progress", createdAt: now, updatedAt: now
            };
            await transaction.createDiagnostic(diagnostic);
          }
          if (diagnostic.catalogVersion !== blueprint.catalogVersion) throw new Error("Diagnostic catalog version changed");
          if (diagnostic.status !== "in-progress") throw new Error("Diagnostic is already completed");
          await transaction.upsertResponses(diagnostic.id, responses, now);
          if (record.complete) diagnostic = await transaction.completeDiagnostic(diagnostic.id, now);
          const savedResponses = await transaction.listResponses(diagnostic.id);
          return {
            ...blueprint, diagnostic, responses: savedResponses,
            summary: summarizeCandidateDiagnostic(blueprint, savedResponses)
          };
        });
        return { status: complete ? 201 : 200, body: { data } };
      } catch (error) { return mapFailure(error); }
    }
  };
}
