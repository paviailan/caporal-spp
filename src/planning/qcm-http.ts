import type { CandidateQcmServiceResponse } from "./candidate-qcm-service";
import type { EditorialQcmServiceResponse } from "./editorial-qcm-service";

type ServiceResult = CandidateQcmServiceResponse | EditorialQcmServiceResponse;
type HttpOperation =
  | "candidate.start-session" | "candidate.next-question"
  | "candidate.submit-answer" | "candidate.submit-report"
  | "editorial.move-report" | "editorial.resolve-report";

export interface QcmHttpRateLimiter {
  /** Must use a trusted server-side identity/IP source, not an untrusted forwarded header. */
  check(request: Request, operation: HttpOperation): Promise<{
    allowed: boolean;
    retryAfterSeconds?: number;
  }>;
}

export interface CandidateQcmHttpService {
  startSession(input: { body: unknown }): Promise<CandidateQcmServiceResponse>;
  nextQuestion(input: { sessionId: unknown; filters?: unknown }): Promise<CandidateQcmServiceResponse>;
  submitAnswer(input: { sessionId: unknown; body: unknown }): Promise<CandidateQcmServiceResponse>;
  submitReport(input: { sessionId: unknown; deliveryId: unknown; body: unknown }): Promise<CandidateQcmServiceResponse>;
}

export interface EditorialQcmHttpService {
  moveReportIntoReview(input: { reportId: unknown }): Promise<EditorialQcmServiceResponse>;
  resolveReport(input: { reportId: unknown; body: unknown }): Promise<EditorialQcmServiceResponse>;
}

export interface QcmHttpOptions {
  rateLimiter: QcmHttpRateLimiter;
  maxBodyBytes?: number;
}

const DEFAULT_MAX_BODY_BYTES = 16 * 1024;
const JSON_CONTENT_TYPE = /^application\/json(?:\s*;|\s*$)/i;


function assertHttpOptions(options: QcmHttpOptions): void {
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1 || maxBodyBytes > 1024 * 1024) {
    throw new Error("QCM HTTP maxBodyBytes must be an integer between 1 byte and 1 MiB");
  }
  if (!options.rateLimiter || typeof options.rateLimiter.check !== "function") {
    throw new Error("QCM HTTP requires a rate limiter");
  }
}

function json(status: number, body: unknown, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("content-type", "application/json; charset=utf-8");
  responseHeaders.set("cache-control", "no-store, max-age=0");
  responseHeaders.set("x-content-type-options", "nosniff");
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}

function failure(status: number, code: string, message: string, headers?: HeadersInit): Response {
  return json(status, { error: { code, message } }, headers);
}

function serviceResponse(result: ServiceResult): Response {
  return json(result.status, result.body);
}

function methodNotAllowed(allowed: string): Response {
  return failure(405, "method_not_allowed", "Méthode HTTP non autorisée.", { allow: allowed });
}

async function checkRateLimit(
  request: Request,
  operation: HttpOperation,
  limiter: QcmHttpRateLimiter
): Promise<Response | null> {
  try {
    const decision = await limiter.check(request, operation);
    if (decision.allowed) return null;
    const retry = Number.isInteger(decision.retryAfterSeconds)
      ? Math.max(1, Math.min(3600, decision.retryAfterSeconds as number))
      : 60;
    return failure(429, "rate_limited", "Trop de requêtes. Réessayez dans quelques instants.", {
      "retry-after": String(retry)
    });
  } catch {
    // Fail closed: an unavailable limiter must not silently disable abuse protection.
    return failure(503, "temporarily_unavailable", "Service temporairement indisponible.");
  }
}

async function readJsonBody(request: Request, maxBodyBytes: number): Promise<
  | { ok: true; value: unknown }
  | { ok: false; response: Response }
> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!JSON_CONTENT_TYPE.test(contentType)) {
    return { ok: false, response: failure(415, "unsupported_media_type", "Le corps doit être envoyé en JSON.") };
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) {
      return { ok: false, response: failure(400, "invalid_content_length", "En-tête Content-Length invalide.") };
    }
    if (parsedLength > maxBodyBytes) {
      return { ok: false, response: failure(413, "payload_too_large", "Le corps de la requête est trop volumineux.") };
    }
  }

  if (!request.body) {
    return { ok: false, response: failure(400, "invalid_json", "Un corps JSON est obligatoire.") };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBodyBytes) {
        await reader.cancel();
        return { ok: false, response: failure(413, "payload_too_large", "Le corps de la requête est trop volumineux.") };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, response: failure(400, "invalid_body", "Impossible de lire le corps de la requête.") };
  }

  try {
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false, response: failure(400, "invalid_json_shape", "Le JSON doit être un objet.") };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, response: failure(400, "invalid_json", "Le corps JSON est invalide.") };
  }
}

async function withJsonBody(
  request: Request,
  operation: HttpOperation,
  options: QcmHttpOptions,
  action: (body: unknown) => Promise<ServiceResult>
): Promise<Response> {
  const limited = await checkRateLimit(request, operation, options.rateLimiter);
  if (limited) return limited;
  const parsed = await readJsonBody(request, options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES);
  if (!parsed.ok) return parsed.response;
  try {
    return serviceResponse(await action(parsed.value));
  } catch {
    return failure(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
  }
}

function readNextQuestionQuery(request: Request):
  | { ok: true; sessionId: string; filters: Record<string, unknown> }
  | { ok: false; response: Response } {
  const params = new URL(request.url).searchParams;
  const allowed = new Set(["sessionId", "domainId", "chapterId", "difficulty"]);
  for (const key of params.keys()) {
    if (!allowed.has(key) || params.getAll(key).length !== 1) {
      return { ok: false, response: failure(400, "invalid_query", "Paramètres de recherche inconnus ou dupliqués.") };
    }
  }
  const sessionId = params.get("sessionId");
  if (!sessionId) return { ok: false, response: failure(400, "invalid_query", "sessionId est obligatoire.") };
  const filters: Record<string, unknown> = {};
  for (const key of ["domainId", "chapterId"] as const) {
    const value = params.get(key);
    if (value !== null) filters[key] = value;
  }
  const difficulty = params.get("difficulty");
  if (difficulty !== null) {
    if (!/^[1-4]$/.test(difficulty)) {
      return { ok: false, response: failure(400, "invalid_query", "difficulty doit être compris entre 1 et 4.") };
    }
    filters.difficulty = Number(difficulty);
  }
  return { ok: true, sessionId, filters };
}

/** Injectable Web Request/Response handlers; no secrets or Supabase client are created here. */
export function createCandidateQcmHttpHandlers(
  service: CandidateQcmHttpService,
  options: QcmHttpOptions
) {
  assertHttpOptions(options);
  return {
    startSession(request: Request): Promise<Response> {
      if (request.method !== "POST") return Promise.resolve(methodNotAllowed("POST"));
      return withJsonBody(request, "candidate.start-session", options, body => service.startSession({ body }));
    },
    nextQuestion(request: Request): Promise<Response> {
      if (request.method !== "GET") return Promise.resolve(methodNotAllowed("GET"));
      return (async () => {
        const limited = await checkRateLimit(request, "candidate.next-question", options.rateLimiter);
        if (limited) return limited;
        const query = readNextQuestionQuery(request);
        if (!query.ok) return query.response;
        try {
          return serviceResponse(await service.nextQuestion({ sessionId: query.sessionId, filters: query.filters }));
        } catch {
          return failure(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
        }
      })();
    },
    submitAnswer(request: Request, sessionId: string): Promise<Response> {
      if (request.method !== "POST") return Promise.resolve(methodNotAllowed("POST"));
      return withJsonBody(request, "candidate.submit-answer", options, body =>
        service.submitAnswer({ sessionId, body })
      );
    },
    submitReport(request: Request, sessionId: string, deliveryId: string): Promise<Response> {
      if (request.method !== "POST") return Promise.resolve(methodNotAllowed("POST"));
      return withJsonBody(request, "candidate.submit-report", options, body =>
        service.submitReport({ sessionId, deliveryId, body })
      );
    }
  };
}

export function createEditorialQcmHttpHandlers(
  service: EditorialQcmHttpService,
  options: QcmHttpOptions
) {
  assertHttpOptions(options);
  return {
    moveReportIntoReview(request: Request, reportId: string): Promise<Response> {
      if (request.method !== "POST") return Promise.resolve(methodNotAllowed("POST"));
      return (async () => {
        const limited = await checkRateLimit(request, "editorial.move-report", options.rateLimiter);
        if (limited) return limited;
        try {
          return serviceResponse(await service.moveReportIntoReview({ reportId }));
        } catch {
          return failure(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
        }
      })();
    },
    resolveReport(request: Request, reportId: string): Promise<Response> {
      if (request.method !== "POST") return Promise.resolve(methodNotAllowed("POST"));
      return withJsonBody(request, "editorial.resolve-report", options, body =>
        service.resolveReport({ reportId, body })
      );
    }
  };
}
