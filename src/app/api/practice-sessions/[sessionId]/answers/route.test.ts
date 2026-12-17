import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock("@/auth/neon-candidate-service", () => ({
  neonCandidateQcmService: { submitAnswer: mocks.submit },
  neonCandidateAccountService: {},
  neonCandidateDiagnosticService: {},
  neonCandidateDiagnosticSessionService: {},
  neonCandidateProgramProposalService: {}
}));

import { POST } from "./route";

describe("POST candidate answer route", () => {
  beforeEach(() => mocks.submit.mockReset());

  it("rejects malformed JSON without calling the service", async () => {
    const response = await POST(
      new Request("https://example.test/api/practice-sessions/id/answers", {
        method: "POST", body: "{", headers: { "content-type": "application/json" }
      }),
      { params: Promise.resolve({ sessionId: "session-id" }) }
    );
    expect(response.status).toBe(400);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("passes session ID and answer payload to the service", async () => {
    const body = { deliveryId: "delivery-id", selectedOptionId: "option-id", idempotencyKey: "key-id" };
    mocks.submit.mockResolvedValue({ status: 200, body: { data: { correct: true } } });
    const response = await POST(
      new Request("https://example.test/api/practice-sessions/id/answers", {
        method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" }
      }),
      { params: Promise.resolve({ sessionId: "session-id" }) }
    );
    expect(response.status).toBe(200);
    expect(mocks.submit).toHaveBeenCalledWith({ sessionId: "session-id", body });
  });
});
