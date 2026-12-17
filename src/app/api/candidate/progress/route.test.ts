import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ progress: vi.fn() }));
vi.mock("@/auth/neon-candidate-service", () => ({
  neonCandidateQcmService: { getProgress: mocks.progress },
  neonCandidateAccountService: {},
  neonCandidateDiagnosticService: {},
  neonCandidateDiagnosticSessionService: {},
  neonCandidateProgramProposalService: {}
}));

import { GET } from "./route";

describe("GET candidate progress route", () => {
  beforeEach(() => mocks.progress.mockReset());

  it("passes the requested exam track to the authenticated service", async () => {
    mocks.progress.mockResolvedValue({ status: 200, body: { data: { totalAttempts: 0 } } });
    const response = await GET(new Request("https://example.test/api/candidate/progress?track=external-classic"));
    expect(response.status).toBe(200);
    expect(mocks.progress).toHaveBeenCalledWith({ track: "external-classic" });
  });
});
