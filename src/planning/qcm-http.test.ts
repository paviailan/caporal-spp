import { describe, expect, it, vi } from "vitest";
import {
  createCandidateQcmHttpHandlers,
  createEditorialQcmHttpHandlers,
  type QcmHttpRateLimiter,
  type CandidateQcmHttpService,
  type EditorialQcmHttpService
} from "./qcm-http";

const ok = { status: 200 as const, body: { data: { ok: true } } };
const created = { status: 201 as const, body: { data: { id: "session" } } };

function request(path: string, method = "POST", body?: unknown, headers: Record<string, string> = {}) {
  return new Request(`https://example.test${path}`, {
    method,
    headers: { origin: "https://example.test", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

function setup() {
  const calls: { method: string; input: unknown }[] = [];
  const candidate: CandidateQcmHttpService = {
    async startSession(input) { calls.push({ method: "startSession", input }); return created; },
    async nextQuestion(input) { calls.push({ method: "nextQuestion", input }); return ok; },
    async submitAnswer(input) { calls.push({ method: "submitAnswer", input }); return ok; },
    async submitReport(input) { calls.push({ method: "submitReport", input }); return created; }
  };
  const editorial: EditorialQcmHttpService = {
    async moveReportIntoReview(input) { calls.push({ method: "moveReportIntoReview", input }); return ok; },
    async resolveReport(input) { calls.push({ method: "resolveReport", input }); return ok; }
  };
  const check = vi.fn(async (_request: Request, _operation: Parameters<QcmHttpRateLimiter["check"]>[1]): Promise<{ allowed: boolean; retryAfterSeconds?: number }> => ({ allowed: true }));
  const rateLimiter: QcmHttpRateLimiter = { check };
  return {
    calls, check,
    candidate: createCandidateQcmHttpHandlers(candidate, { rateLimiter, allowedOrigins: ["https://example.test"] }),
    editorial: createEditorialQcmHttpHandlers(editorial, { rateLimiter, allowedOrigins: ["https://example.test"] })
  };
}

describe("QCM HTTP transport", () => {
  it("accepts a bounded JSON object and forwards it to the application service", async () => {
    const app = setup();
    const response = await app.candidate.startSession(request("/api/qcm/sessions", "POST", { track: "external-classic" }));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(created.body);
    expect(app.calls).toEqual([{ method: "startSession", input: { body: { track: "external-classic" } } }]);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("rejects unsupported methods without invoking rate limiting or services", async () => {
    const app = setup();
    const response = await app.candidate.startSession(request("/api/qcm/sessions", "GET"));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    expect(app.check).not.toHaveBeenCalled();
    expect(app.calls).toHaveLength(0);
  });

  it("requires JSON content type and an object payload", async () => {
    const app = setup();
    const wrongType = await app.candidate.startSession(request("/api/qcm/sessions", "POST", { track: "external-classic" }, { "content-type": "text/plain" }));
    const array = await app.candidate.startSession(request("/api/qcm/sessions", "POST", [1, 2]));
    expect(wrongType.status).toBe(415);
    expect(array.status).toBe(400);
    expect(app.calls).toHaveLength(0);
  });

  it("rejects malformed JSON and oversized bodies, including chunked bodies", async () => {
    const app = setup();
    const malformed = new Request("https://example.test/api/qcm/sessions", {
      method: "POST", headers: { "content-type": "application/json", origin: "https://example.test" }, body: "{"
    });
    const oversized = request("/api/qcm/sessions", "POST", { payload: "x".repeat(17_000) });
    const chunked = new Request("https://example.test/api/qcm/sessions", {
      method: "POST", headers: { "content-type": "application/json", origin: "https://example.test" },
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"large":"'));
          controller.enqueue(new Uint8Array(17_000).fill(120));
          controller.enqueue(new TextEncoder().encode('"}'));
          controller.close();
        }
       }),
      duplex: "half"
    } as RequestInit & { duplex: "half" });
    expect((await app.candidate.startSession(malformed)).status).toBe(400);
    expect((await app.candidate.startSession(oversized)).status).toBe(413);
    expect((await app.candidate.startSession(chunked)).status).toBe(413);
    expect(app.calls).toHaveLength(0);
  });

  it("issues the next question only through POST with a strict JSON selection body", async () => {
    const app = setup();
    const good = await app.candidate.nextQuestion(request(
      "/api/qcm/questions/next", "POST", {
        sessionId: "s-1", filters: { domainId: "INC", difficulty: 2 }
      }
    ));
    const unknown = await app.candidate.nextQuestion(request(
      "/api/qcm/questions/next", "POST", { sessionId: "s-1", answerKey: true }
    ));
    const invalidFilter = await app.candidate.nextQuestion(request(
      "/api/qcm/questions/next", "POST", { sessionId: "s-1", filters: { correctOptionId: "secret" } }
    ));
    const get = await app.candidate.nextQuestion(request(
      "/api/qcm/questions/next?sessionId=s-1", "GET"
    ));
    expect(good.status).toBe(200);
    expect(app.calls[0]).toEqual({
      method: "nextQuestion",
      input: { sessionId: "s-1", filters: { domainId: "INC", difficulty: 2 } }
    });
    expect(unknown.status).toBe(400);
    expect(invalidFilter.status).toBe(400);
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    expect(app.calls).toHaveLength(1);
  });

  it("blocks missing, untrusted and cross-site origins before rate limiting", async () => {
    const app = setup();
    const missing = new Request("https://example.test/api/qcm/sessions", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ track: "external-classic" })
    });
    const untrusted = request("/api/qcm/sessions", "POST", { track: "external-classic" }, { origin: "https://attacker.example" });
    const crossSite = request("/api/qcm/sessions", "POST", { track: "external-classic" }, { "sec-fetch-site": "cross-site" });
    expect((await app.candidate.startSession(missing)).status).toBe(403);
    expect((await app.candidate.startSession(untrusted)).status).toBe(403);
    expect((await app.candidate.startSession(crossSite)).status).toBe(403);
    expect(app.check).not.toHaveBeenCalled();
    expect(app.calls).toHaveLength(0);
  });

  it("copies the trusted-origin allowlist so later mutation cannot authorize an attacker", async () => {
    const allowedOrigins = ["https://example.test"];
    const service: CandidateQcmHttpService = {
      async startSession() { return created; },
      async nextQuestion() { return ok; },
      async submitAnswer() { return ok; },
      async submitReport() { return created; }
    };
    const handler = createCandidateQcmHttpHandlers(service, {
      rateLimiter: { check: async () => ({ allowed: true }) },
      allowedOrigins
    });
    allowedOrigins.push("https://attacker.example");
    const response = await handler.startSession(request(
      "/api/qcm/sessions", "POST", { track: "external-classic" }, { origin: "https://attacker.example" }
    ));
    expect(response.status).toBe(403);
  });

  it("uses the frozen origin allowlist for next-question issuance too", async () => {
    const allowedOrigins = ["https://example.test"];
    const service: CandidateQcmHttpService = {
      async startSession() { return created; },
      async nextQuestion() { return ok; },
      async submitAnswer() { return ok; },
      async submitReport() { return created; }
    };
    const handler = createCandidateQcmHttpHandlers(service, {
      rateLimiter: { check: async () => ({ allowed: true }) },
      allowedOrigins
    });
    allowedOrigins.push("https://attacker.example");
    const response = await handler.nextQuestion(request(
      "/api/qcm/questions/next", "POST",
      { sessionId: "s-1" },
      { origin: "https://attacker.example" }
    ));
    expect(response.status).toBe(403);
  });

  it("rejects unsafe or non-canonical configured origins at initialization", () => {
    const service: CandidateQcmHttpService = {
      async startSession() { return created; },
      async nextQuestion() { return ok; },
      async submitAnswer() { return ok; },
      async submitReport() { return created; }
    };
    const rateLimiter: QcmHttpRateLimiter = { check: async () => ({ allowed: true }) };
    expect(() => createCandidateQcmHttpHandlers(service, { rateLimiter, allowedOrigins: ["*"] })).toThrow();
    expect(() => createCandidateQcmHttpHandlers(service, { rateLimiter, allowedOrigins: ["http://example.test"] })).toThrow();
    expect(() => createCandidateQcmHttpHandlers(service, { rateLimiter, allowedOrigins: [] })).toThrow();
  });

  it("passes route identifiers separately from candidate-controlled JSON", async () => {
    const app = setup();
    const answer = await app.candidate.submitAnswer(
      request("/api/qcm/sessions/s-1/answers", "POST", { deliveryId: "d-1", selectedOptionId: "o-1" }), "s-1"
    );
    const report = await app.candidate.submitReport(
      request("/api/qcm/sessions/s-1/deliveries/d-1/report", "POST", { description: "Erreur" }), "s-1", "d-1"
    );
    expect(answer.status).toBe(200);
    expect(report.status).toBe(201);
    expect(app.calls).toContainEqual({
      method: "submitAnswer", input: { sessionId: "s-1", body: { deliveryId: "d-1", selectedOptionId: "o-1" } }
    });
    expect(app.calls).toContainEqual({
      method: "submitReport", input: { sessionId: "s-1", deliveryId: "d-1", body: { description: "Erreur" } }
    });
  });

  it("returns 429 with a bounded Retry-After when the limiter denies a request", async () => {
    const app = setup();
    app.check.mockResolvedValue({ allowed: false, retryAfterSeconds: 99999 });
    const response = await app.candidate.startSession(request("/api/qcm/sessions", "POST", { track: "external-classic" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("3600");
    expect(app.calls).toHaveLength(0);
  });

  it("fails closed when the distributed rate limiter is unavailable", async () => {
    const app = setup();
    app.check.mockRejectedValue(new Error("limiter offline"));
    const response = await app.candidate.startSession(request("/api/qcm/sessions", "POST", { track: "external-classic" }));
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("limiter offline");
    expect(app.calls).toHaveLength(0);
  });

  it("routes editorial review and resolution through the same bounded transport", async () => {
    const app = setup();
    const review = await app.editorial.moveReportIntoReview(request("/api/admin/reports/r-1/review"), "r-1");
    const resolve = await app.editorial.resolveReport(
      request("/api/admin/reports/r-1/resolve", "POST", { decision: "rejected", adminComment: "Hors sujet" }), "r-1"
    );
    expect(review.status).toBe(200);
    expect(resolve.status).toBe(200);
    expect(app.calls).toContainEqual({ method: "moveReportIntoReview", input: { reportId: "r-1" } });
    expect(app.calls).toContainEqual({
      method: "resolveReport", input: { reportId: "r-1", body: { decision: "rejected", adminComment: "Hors sujet" } }
    });
  });

  it("keeps generic error responses free of internal exception details", async () => {
    const broken: CandidateQcmHttpService = {
      async startSession() { throw new Error("private stack and database internals"); },
      async nextQuestion() { throw new Error("private stack"); },
      async submitAnswer() { throw new Error("private stack"); },
      async submitReport() { throw new Error("private stack"); }
    };
    const handler = createCandidateQcmHttpHandlers(broken, { rateLimiter: { check: async () => ({ allowed: true }) }, allowedOrigins: ["https://example.test"] });
    const response = await handler.startSession(request("/api/qcm/sessions", "POST", { track: "external-classic" }));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("private stack");
  });
});
