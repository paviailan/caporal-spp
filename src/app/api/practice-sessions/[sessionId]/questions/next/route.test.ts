import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ next: vi.fn() }));
vi.mock("@/auth/neon-candidate-service", () => ({
  neonCandidateQcmService: { nextQuestion: mocks.next },
  neonCandidateAccountService: {},
  neonCandidateDiagnosticService: {},
  neonCandidateDiagnosticSessionService: {},
  neonCandidateProgramProposalService: {}
}));

import { POST } from "./route";

describe("POST next practice question route", () => {
  beforeEach(() => mocks.next.mockReset());

  it("rejects malformed JSON without calling the service", async () => {
    const response = await POST(
      new Request("https://example.test/api/practice-sessions/id/questions/next", {
        method: "POST", body: "{", headers: { "content-type": "application/json" }
      }),
      { params: Promise.resolve({ sessionId: "session-id" }) }
    );
    expect(response.status).toBe(400);
    expect(mocks.next).not.toHaveBeenCalled();
  });

  it("passes session ID and filters to the service", async () => {
    const filters = { domainId: "math-arithmetic", difficulty: 2 };
    mocks.next.mockResolvedValue({ status: 200, body: { data: { question: null } } });
    const response = await POST(
      new Request("https://example.test/api/practice-sessions/id/questions/next", {
        method: "POST", body: JSON.stringify(filters), headers: { "content-type": "application/json" }
      }),
      { params: Promise.resolve({ sessionId: "session-id" }) }
    );
    expect(response.status).toBe(200);
    expect(mocks.next).toHaveBeenCalledWith({ sessionId: "session-id", filters });
  });
});
