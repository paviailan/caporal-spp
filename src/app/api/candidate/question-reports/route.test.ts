import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listOwnReports: vi.fn(), scope: vi.fn() }));
vi.mock("@/auth/request-runtime", () => ({
  getRequestServices: vi.fn(async (_request: Request, scope: string) => {
    mocks.scope(scope);
    return { candidateQcmService: { listOwnReports: mocks.listOwnReports } };
  })
}));

import { GET } from "./route";

describe("candidate question report history route", () => {
  beforeEach(() => {
    mocks.listOwnReports.mockReset();
    mocks.scope.mockReset();
  });

  it("uses the candidate-scoped service and returns only its session-derived result", async () => {
    const data = [{ id: "report-1", questionId: "question-1", promptSnapshot: "Question snapshot", status: "open" }];
    mocks.listOwnReports.mockResolvedValue({ status: 200, body: { data } });
    const response = await GET(new Request("https://example.test/api/candidate/question-reports"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data });
    expect(mocks.scope).toHaveBeenCalledWith("candidate");
    expect(mocks.listOwnReports).toHaveBeenCalledOnce();
    expect(mocks.listOwnReports).toHaveBeenCalledWith();
  });

  it("preserves unauthenticated service responses", async () => {
    mocks.listOwnReports.mockResolvedValue({
      status: 401,
      body: { error: { code: "unauthenticated", message: "Connecte-toi." } }
    });
    const response = await GET(new Request("https://example.test/api/candidate/question-reports"));
    expect(response.status).toBe(401);
  });
});
