import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ complete: vi.fn() }));
vi.mock("@/auth/neon-candidate-service", () => ({
  neonCandidateQcmService: { completeSession: mocks.complete },
  neonCandidateAccountService: {},
  neonCandidateDiagnosticService: {},
  neonCandidateDiagnosticSessionService: {},
  neonCandidateProgramProposalService: {}
}));

import { POST } from "./route";

describe("POST complete practice session route", () => {
  beforeEach(() => mocks.complete.mockReset());

  it("passes the route session ID to the authenticated service", async () => {
    mocks.complete.mockResolvedValue({ status: 200, body: { data: { status: "completed" } } });
    const response = await POST(
      new Request("https://example.test/api/practice-sessions/session/complete", { method: "POST" }),
      { params: Promise.resolve({ sessionId: "session-id" }) }
    );
    expect(response.status).toBe(200);
    expect(mocks.complete).toHaveBeenCalledWith({ sessionId: "session-id" });
  });
});
