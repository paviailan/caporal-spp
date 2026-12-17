import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ report: vi.fn() }));
vi.mock("@/auth/neon-candidate-service", () => ({
  neonCandidateQcmService: { submitReport: mocks.report },
  neonCandidateAccountService: {},
  neonCandidateDiagnosticService: {},
  neonCandidateDiagnosticSessionService: {},
  neonCandidateProgramProposalService: {}
}));

import { POST } from "./route";

describe("POST candidate question report route", () => {
  beforeEach(() => mocks.report.mockReset());

  it("rejects malformed JSON without calling the service", async () => {
    const response = await POST(
      new Request("https://example.test/api/practice-sessions/id/questions/delivery/reports", {
        method: "POST", body: "{", headers: { "content-type": "application/json" }
      }),
      { params: Promise.resolve({ sessionId: "session-id", deliveryId: "delivery-id" }) }
    );
    expect(response.status).toBe(400);
    expect(mocks.report).not.toHaveBeenCalled();
  });

  it("passes the exact delivery reference and report body to the service", async () => {
    const body = { category: "incorrect-answer", description: "Erreur dans la correction." };
    mocks.report.mockResolvedValue({ status: 201, body: { data: { status: "open" } } });
    const response = await POST(
      new Request("https://example.test/api/practice-sessions/id/questions/delivery/reports", {
        method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" }
      }),
      { params: Promise.resolve({ sessionId: "session-id", deliveryId: "delivery-id" }) }
    );
    expect(response.status).toBe(201);
    expect(mocks.report).toHaveBeenCalledWith({ sessionId: "session-id", deliveryId: "delivery-id", body });
  });
});
