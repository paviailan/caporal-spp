import { describe, expect, it } from "vitest";
import {
  authorizeEditorialAction,
  type EditorialAction,
  type EditorialAuthorizationRepository
} from "./editorial-authorization";

const userId = "10000000-0000-4000-8000-000000000001";

function repository(roles: readonly string[]): EditorialAuthorizationRepository {
  return { async getRolesForUser(id) {
    expect(id).toBe(userId);
    return roles;
  } };
}

describe("server-side editorial authorization", () => {
  it("allows an editor to review and correct a reported question", async () => {
    await expect(authorizeEditorialAction({
      repository: repository(["editor"]),
      authenticatedUserId: userId,
      action: "question-reports.resolve-corrected"
    })).resolves.toMatchObject({ userId, action: "question-reports.resolve-corrected", roles: ["editor"] });
  });

  it("allows an expert validator to approve expert validation only", async () => {
    await expect(authorizeEditorialAction({
      repository: repository(["expert_validator"]),
      authenticatedUserId: userId,
      action: "questions.approve-expert"
    })).resolves.toMatchObject({ roles: ["expert_validator"] });

    await expect(authorizeEditorialAction({
      repository: repository(["expert_validator"]),
      authenticatedUserId: userId,
      action: "questions.publish"
    })).rejects.toThrow(/insufficient editorial permissions/);
    await expect(authorizeEditorialAction({
      repository: repository(["expert_validator"]),
      authenticatedUserId: userId,
      action: "questions.approve-pedagogical"
    })).rejects.toThrow(/insufficient editorial permissions/);
  });

  it("does not let an editor suspend or publish questions or manage roles", async () => {
    const repo = repository(["editor"]);
    for (const action of ["question-reports.resolve-suspended", "questions.suspend", "questions.publish", "roles.manage"] as EditorialAction[]) {
      await expect(authorizeEditorialAction({ repository: repo, authenticatedUserId: userId, action }))
        .rejects.toThrow(/insufficient editorial permissions/);
    }
  });

  it("allows an administrator to perform every defined editorial action", async () => {
    const actions: EditorialAction[] = [
      "question-reports.read",
      "question-reports.mark-in-review",
      "question-reports.resolve-confirmed-no-change",
      "question-reports.resolve-rejected",
      "question-reports.resolve-duplicate",
      "question-reports.resolve-corrected",
      "question-reports.resolve-suspended",
      "questions.approve-source",
      "questions.approve-pedagogical",
      "questions.approve-expert",
      "questions.publish",
      "questions.suspend",
      "roles.manage"
    ];
    for (const action of actions) {
      await expect(authorizeEditorialAction({
        repository: repository(["admin"]),
        authenticatedUserId: userId,
        action
      })).resolves.toMatchObject({ action });
    }
  });

  it("denies candidates and users with no stored role", async () => {
    for (const roles of [[], ["candidate"]]) {
      await expect(authorizeEditorialAction({
        repository: repository(roles),
        authenticatedUserId: userId,
        action: "question-reports.read"
      })).rejects.toThrow(/insufficient editorial permissions/);
    }
  });

  it("supports explicitly assigned multiple roles without escalating the individual grants", async () => {
    await expect(authorizeEditorialAction({
      repository: repository(["candidate", "expert_validator"]),
      authenticatedUserId: userId,
      action: "questions.approve-expert"
    })).resolves.toMatchObject({ roles: ["candidate", "expert_validator"] });

    await expect(authorizeEditorialAction({
      repository: repository(["candidate", "expert_validator"]),
      authenticatedUserId: userId,
      action: "questions.publish"
    })).rejects.toThrow(/insufficient editorial permissions/);
  });

  it("fails closed for unknown or duplicate database roles", async () => {
    for (const roles of [["admin-ish"], ["admin", "unexpected"], ["editor", "editor"]]) {
      await expect(authorizeEditorialAction({
        repository: repository(roles),
        authenticatedUserId: userId,
        action: "questions.publish"
      })).rejects.toThrow(/access denied/);
    }
  });

  it("rejects malformed authenticated user IDs before querying roles", async () => {
    let queried = false;
    const repo: EditorialAuthorizationRepository = {
      async getRolesForUser() { queried = true; return ["admin"]; }
    };
    for (const id of ["", " user ", "x".repeat(129)]) {
      await expect(authorizeEditorialAction({
        repository: repo,
        authenticatedUserId: id,
        action: "questions.publish"
      })).rejects.toThrow(/authenticated user ID/);
    }
    expect(queried).toBe(false);
  });

  it("rejects unknown actions at runtime", async () => {
    await expect(authorizeEditorialAction({
      repository: repository(["admin"]),
      authenticatedUserId: userId,
      action: "admin.all" as EditorialAction
    })).rejects.toThrow(/Unknown editorial action/);
  });

  it("uses only the authenticated ID to load roles, never a caller-supplied role list", async () => {
    const received: string[] = [];
    const repo: EditorialAuthorizationRepository = {
      async getRolesForUser(id) { received.push(id); return ["candidate"]; }
    };
    await expect(authorizeEditorialAction({
      repository: repo,
      authenticatedUserId: userId,
      action: "roles.manage"
    })).rejects.toThrow(/insufficient editorial permissions/);
    expect(received).toEqual([userId]);
  });
});
