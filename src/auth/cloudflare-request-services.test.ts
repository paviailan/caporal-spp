import { describe, expect, it, vi } from "vitest";
import {
  createServicesFromCloudflareBindings,
  type CaporalCloudflareBindings
} from "./cloudflare-request-services";

function bindings(overrides: Partial<CaporalCloudflareBindings> = {}): CaporalCloudflareBindings {
  return {
    HYPERDRIVE: { connectionString: "postgresql://test:test@hyperdrive.example.test/db?sslmode=require" },
    BETTER_AUTH_SECRET: "test-secret-with-at-least-thirty-two-characters",
    BETTER_AUTH_URL: "https://caporal.example.test",
    ...overrides
  };
}

describe("Cloudflare request service composition", () => {
  it("creates independent service and auth instances from the binding set", () => {
    const first = createServicesFromCloudflareBindings(bindings(), async () => new Headers());
    const second = createServicesFromCloudflareBindings(bindings(), async () => new Headers());

    expect(first).not.toBe(second);
    expect(first.auth).not.toBe(second.auth);
    expect(first.authenticator).not.toBe(second.authenticator);
    expect(first.candidateQcmService).not.toBe(second.candidateQcmService);
    expect(first.editorialQcmService).not.toBe(second.editorialQcmService);
    expect(first.editorialAdminService).not.toBe(second.editorialAdminService);
  });

  it("rejects a missing Hyperdrive connection string", () => {
    expect(() => createServicesFromCloudflareBindings(
      bindings({ HYPERDRIVE: { connectionString: " " } }),
      async () => new Headers()
    )).toThrow(/HYPERDRIVE/);
  });

  it("rejects weak Better Auth secrets", () => {
    expect(() => createServicesFromCloudflareBindings(
      bindings({ BETTER_AUTH_SECRET: "short" }),
      async () => new Headers()
    )).toThrow(/32 characters/);
  });

  it("rejects insecure or malformed public auth URLs", () => {
    for (const url of ["http://caporal.example.test", "not-a-url", "https://user:pass@caporal.example.test"]) {
      expect(() => createServicesFromCloudflareBindings(
        bindings({ BETTER_AUTH_URL: url }),
        async () => new Headers()
      )).toThrow();
    }
  });

  it("keeps request headers lazy until Better Auth needs the session", () => {
    const getRequestHeaders = vi.fn(async () => new Headers({ cookie: "session=request-a" }));
    const services = createServicesFromCloudflareBindings(bindings(), getRequestHeaders);

    expect(services.authenticator).toBeDefined();
    expect(getRequestHeaders).not.toHaveBeenCalled();
  });
});
