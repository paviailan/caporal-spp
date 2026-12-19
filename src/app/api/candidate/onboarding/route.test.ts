import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRequestServices: vi.fn(),
  getOnboarding: vi.fn(),
  completeOnboarding: vi.fn()
}));

vi.mock("@/auth/request-runtime", () => ({
  getRequestServices: mocks.getRequestServices
}));

import { GET, POST } from "./route";

describe("candidate onboarding API route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRequestServices.mockResolvedValue({
      candidateAccountService: {
        getOnboarding: mocks.getOnboarding,
        completeOnboarding: mocks.completeOnboarding
      }
    });
  });

  it("returns only the authenticated candidate's onboarding data", async () => {
    const request = new Request("https://caporal.example.test/api/candidate/onboarding");
    mocks.getOnboarding.mockResolvedValue({ status: 200, body: { data: { profile: null, activePreparation: null } } });

    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { profile: null, activePreparation: null } });
    expect(mocks.getRequestServices).toHaveBeenCalledWith(request, "candidate");
    expect(mocks.getOnboarding).toHaveBeenCalledOnce();
  });

  it("rejects malformed JSON without calling the onboarding service", async () => {
    const request = new Request("https://caporal.example.test/api/candidate/onboarding", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{"
    });

    const response = await POST(request);

    expect(response.status).toBe(400);
    expect(mocks.completeOnboarding).not.toHaveBeenCalled();
  });

  it("passes the validated JSON body to the candidate account service", async () => {
    const body = {
      displayName: "Candidate",
      track: "external-classic",
      weeklyAvailability: [{ weekday: 1, minutes: 60 }],
      weeklyTargetMinutes: 60
    };
    const request = new Request("https://caporal.example.test/api/candidate/onboarding", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    mocks.completeOnboarding.mockResolvedValue({ status: 201, body: { data: { profile: { displayName: "Candidate" } } } });

    const response = await POST(request);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ data: { profile: { displayName: "Candidate" } } });
    expect(mocks.getRequestServices).toHaveBeenCalledWith(request, "candidate");
    expect(mocks.completeOnboarding).toHaveBeenCalledWith(body);
  });
});
