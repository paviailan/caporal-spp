import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ abandon: vi.fn() }));
vi.mock("@/auth/neon-candidate-service", () => ({
  neonCandidateQcmService: { abandonSession: mocks.abandon },
  neonCandidateAccountService: {},
  neonCandidateDiagnosticService: {},
  neonCandidateDiagnosticSessionService: {},
  neonCandidateProgramProposalService: {}
}));

import { POST } from "./route";

describe("POST abandon practice session route", () => {
  beforeEach(() => mocks.abandon.mockReset());

  it("passes the route session ID to the authenticated service", async () => {
    mocks.abandon.mockResolvedValue({ status: 200, body: { data: { status: "abandoned" } } });
    const response = await POST(
      new Request("https://example.test/api/practice-sessions/session/abandon", { method: "POST" }),
      { params: Promise.resolve({ sessionId: "session-id" }) }
    );
    expect(response.status).toBe(200);
    expect(mocks.abandon).toHaveBeenCalledWith({ sessionId: "session-id" });
  });
});
