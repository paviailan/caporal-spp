import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCloudflareContext: vi.fn(),
  createServicesFromCloudflareBindings: vi.fn(),
  getAccess: vi.fn()
}));

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: mocks.getCloudflareContext
}));

vi.mock("./cloudflare-request-services", () => ({
  createServicesFromCloudflareBindings: mocks.createServicesFromCloudflareBindings
}));

vi.mock("./auth", () => ({ auth: { marker: "node-auth" } }));
vi.mock("./neon-editorial-admin-service", () => ({
  neonEditorialAdminService: { marker: "node-admin", getAccess: mocks.getAccess }
}));
vi.mock("./neon-editorial-service", () => ({
  neonEditorialQcmService: { marker: "node-editorial" }
}));
vi.mock("./neon-candidate-service", () => ({
  neonCandidateQcmService: { marker: "node-candidate" },
  neonCandidateAccountService: { marker: "node-candidate-account" },
  neonCandidateDiagnosticService: { marker: "node-candidate-diagnostic" },
  neonCandidateDiagnosticSessionService: { marker: "node-candidate-diagnostic-session" },
  neonCandidateProgramProposalService: { marker: "node-candidate-program-proposal" }
}));

import { getRequestServices } from "./request-runtime";

describe("API request service runtime", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses the current Cloudflare bindings and forwards only the incoming request headers", async () => {
    const env = {
      HYPERDRIVE: { connectionString: "postgresql://worker:secret@hyperdrive.example/db" },
      BETTER_AUTH_SECRET: "test-secret-with-at-least-thirty-two-characters",
      BETTER_AUTH_URL: "https://caporal.example.test"
    };
    const services = { candidateQcmService: { marker: "cloudflare-candidate" }, candidateAccountService: { marker: "cloudflare-candidate-account" }, candidateDiagnosticService: { marker: "cloudflare-candidate-diagnostic" }, candidateDiagnosticSessionService: { marker: "cloudflare-candidate-diagnostic-session" } };
    mocks.getCloudflareContext.mockReturnValue({ env });
    mocks.createServicesFromCloudflareBindings.mockReturnValue(services);

    const request = new Request("https://caporal.example.test/api/candidate/progress", {
      headers: { cookie: "better-auth.session_token=request-cookie" }
    });
    const result = await getRequestServices(request, "candidate");

    expect(mocks.createServicesFromCloudflareBindings).toHaveBeenCalledOnce();
    const [receivedEnv, getRequestHeaders] = mocks.createServicesFromCloudflareBindings.mock.calls[0];
    expect(receivedEnv).toBe(env);
    expect((await getRequestHeaders()).get("cookie")).toBe("better-auth.session_token=request-cookie");
    expect(result).toBe(services);
  });

  it("isolates bindings and cookies across simultaneous API requests", async () => {
    const envA = {
      HYPERDRIVE: { connectionString: "postgresql://worker:secret@hyperdrive-a.example/db" },
      BETTER_AUTH_SECRET: "test-secret-with-at-least-thirty-two-characters",
      BETTER_AUTH_URL: "https://a.caporal.example.test"
    };
    const envB = {
      HYPERDRIVE: { connectionString: "postgresql://worker:secret@hyperdrive-b.example/db" },
      BETTER_AUTH_SECRET: "another-test-secret-with-at-least-thirty-two-characters",
      BETTER_AUTH_URL: "https://b.caporal.example.test"
    };
    const servicesA = { candidateQcmService: { marker: "request-A" }, candidateAccountService: { marker: "account-A" }, candidateDiagnosticService: { marker: "diagnostic-A" }, candidateDiagnosticSessionService: { marker: "diagnostic-session-A" } };
    const servicesB = { candidateQcmService: { marker: "request-B" }, candidateAccountService: { marker: "account-B" }, candidateDiagnosticService: { marker: "diagnostic-B" }, candidateDiagnosticSessionService: { marker: "diagnostic-session-B" } };
    mocks.getCloudflareContext
      .mockReturnValueOnce({ env: envA })
      .mockReturnValueOnce({ env: envB });
    mocks.createServicesFromCloudflareBindings
      .mockReturnValueOnce(servicesA)
      .mockReturnValueOnce(servicesB);

    const [first, second] = await Promise.all([
      getRequestServices(new Request("https://a.caporal.example.test/api/candidate/progress", {
        headers: { cookie: "session=A" }
      }), "candidate"),
      getRequestServices(new Request("https://b.caporal.example.test/api/candidate/progress", {
        headers: { cookie: "session=B" }
      }), "candidate")
    ]);

    expect(first.candidateQcmService).toBe(servicesA.candidateQcmService);
    expect(second.candidateQcmService).toBe(servicesB.candidateQcmService);
    expect(first.candidateAccountService).toBe(servicesA.candidateAccountService);
    expect(second.candidateAccountService).toBe(servicesB.candidateAccountService);
    expect(first.candidateDiagnosticService).toBe(servicesA.candidateDiagnosticService);
    expect(first.candidateDiagnosticSessionService).toBe(servicesA.candidateDiagnosticSessionService);
    expect(second.candidateDiagnosticService).toBe(servicesB.candidateDiagnosticService);
    expect(second.candidateDiagnosticSessionService).toBe(servicesB.candidateDiagnosticSessionService);
    const getHeadersA = mocks.createServicesFromCloudflareBindings.mock.calls[0][1] as () => Promise<Headers>;
    const getHeadersB = mocks.createServicesFromCloudflareBindings.mock.calls[1][1] as () => Promise<Headers>;
    expect(mocks.createServicesFromCloudflareBindings.mock.calls[0][0]).toBe(envA);
    expect(mocks.createServicesFromCloudflareBindings.mock.calls[1][0]).toBe(envB);
    expect((await getHeadersA()).get("cookie")).toBe("session=A");
    expect((await getHeadersB()).get("cookie")).toBe("session=B");
  });

  it("preserves all four lazy Node singleton paths for local development", async () => {
    mocks.getCloudflareContext.mockImplementation(() => {
      throw new Error("getCloudflareContext has been called without having called initOpenNextCloudflareForDev");
    });
    const request = new Request("https://caporal.example.test/api");

    const auth = await getRequestServices(request, "auth");
    const admin = await getRequestServices(request, "admin");
    const editorial = await getRequestServices(request, "editorial");
    const candidate = await getRequestServices(request, "candidate");

    expect(auth.auth).toEqual({ marker: "node-auth" });
    expect(admin.editorialAdminService).toMatchObject({ marker: "node-admin" });
    expect(editorial.editorialQcmService).toEqual({ marker: "node-editorial" });
    expect(candidate.candidateQcmService).toEqual({ marker: "node-candidate" });
    expect(candidate.candidateAccountService).toEqual({ marker: "node-candidate-account" });
    expect(candidate.candidateDiagnosticService).toEqual({ marker: "node-candidate-diagnostic" });
    expect(candidate.candidateDiagnosticSessionService).toEqual({ marker: "node-candidate-diagnostic-session" });
    expect(mocks.createServicesFromCloudflareBindings).not.toHaveBeenCalled();
  });

  it("does not hide Cloudflare binding/configuration failures behind the Node fallback", async () => {
    const failure = new Error("HYPERDRIVE binding is missing");
    mocks.getCloudflareContext.mockReturnValue({ env: {} });
    mocks.createServicesFromCloudflareBindings.mockImplementation(() => { throw failure; });

    await expect(getRequestServices(
      new Request("https://caporal.example.test/api/admin/access"),
      "admin"
    )).rejects.toBe(failure);
    expect(mocks.createServicesFromCloudflareBindings).toHaveBeenCalledOnce();
  });

  it("propagates unrelated OpenNext errors instead of silently switching runtimes", async () => {
    const failure = new Error("Unexpected Cloudflare runtime failure");
    mocks.getCloudflareContext.mockImplementation(() => { throw failure; });

    await expect(getRequestServices(
      new Request("https://caporal.example.test/api/admin/access"),
      "admin"
    )).rejects.toBe(failure);
    expect(mocks.createServicesFromCloudflareBindings).not.toHaveBeenCalled();
  });
});
