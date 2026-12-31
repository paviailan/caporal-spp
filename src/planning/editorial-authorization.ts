export type EditorialRole = "candidate" | "editor" | "expert_validator" | "admin";

export type EditorialAction =
  | "question-reports.read"
  | "question-reports.mark-in-review"
  | "question-reports.resolve-confirmed-no-change"
  | "question-reports.resolve-rejected"
  | "question-reports.resolve-duplicate"
  | "question-reports.resolve-corrected"
  | "question-reports.resolve-suspended"
  | "questions.read"
  | "questions.approve-source"
  | "questions.approve-pedagogical"
  | "questions.approve-expert"
  | "questions.publish"
  | "questions.suspend"
  | "lessons.author"
  | "lessons.read"
  | "lessons.approve-source"
  | "lessons.approve-pedagogical"
  | "lessons.approve-expert"
  | "lessons.publish"
  | "mock-subjects.read"
  | "mock-subjects.review"
  | "mock-subjects.review-expert"
  | "mock-subjects.author"
  | "mock-subjects.publish"
  | "roles.manage";

export interface EditorialAuthorizationRepository {
  /**
   * Must query the private role store using a server-only credential.
   * The user ID must be the one returned by the server-validated Auth session.
   */
  getRolesForUser(authenticatedUserId: string): Promise<readonly string[]>;
}

export interface EditorialAuthorization {
  userId: string;
  action: EditorialAction;
  roles: readonly EditorialRole[];
}

const ROLES: readonly EditorialRole[] = [
  "candidate",
  "editor",
  "expert_validator",
  "admin"
];

const EDITOR_ACTIONS = new Set<EditorialAction>([
  "question-reports.read",
  "questions.read",
  "question-reports.mark-in-review",
  "question-reports.resolve-confirmed-no-change",
  "question-reports.resolve-rejected",
  "question-reports.resolve-duplicate",
  "question-reports.resolve-corrected",
  "questions.approve-source",
  "questions.approve-pedagogical",
  "lessons.read", "lessons.author", "lessons.approve-source", "lessons.approve-pedagogical",
  "mock-subjects.read", "mock-subjects.review", "mock-subjects.author"
]);

const EXPERT_ACTIONS = new Set<EditorialAction>([
  "question-reports.read",
  "questions.read",
  "questions.approve-expert",
  "lessons.read", "lessons.approve-expert",
  "mock-subjects.read", "mock-subjects.review-expert"
]);

const ADMIN_ACTIONS = new Set<EditorialAction>([
  "question-reports.read",
  "questions.read",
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
  "lessons.read", "lessons.author", "lessons.approve-source", "lessons.approve-pedagogical", "lessons.approve-expert", "lessons.publish",
  "mock-subjects.read", "mock-subjects.review", "mock-subjects.author", "mock-subjects.publish",
  "roles.manage"
]);

function assertAuthenticatedUserId(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || value.length > 128) {
    throw new Error("A server-authenticated user ID is required");
  }
}

function normalizeRoles(values: readonly string[]): EditorialRole[] {
  if (!Array.isArray(values)) throw new Error("Stored editorial roles must be an array");
  const roles: EditorialRole[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string" || !ROLES.includes(value as EditorialRole)) {
      throw new Error("Unknown stored editorial role; access denied");
    }
    if (seen.has(value)) throw new Error("Duplicate stored editorial role; access denied");
    seen.add(value);
    roles.push(value as EditorialRole);
  }
  return roles;
}

/**
 * Resolves permissions from server-stored roles. Never pass roles from a
 * request body, query string, client-side profile, or unverified JWT metadata.
 */
export async function authorizeEditorialAction(input: {
  repository: EditorialAuthorizationRepository;
  authenticatedUserId: string;
  action: EditorialAction;
}): Promise<EditorialAuthorization> {
  assertAuthenticatedUserId(input.authenticatedUserId);
  if (!input.action || ![
    ...EDITOR_ACTIONS,
    ...EXPERT_ACTIONS,
    ...ADMIN_ACTIONS
  ].includes(input.action)) {
    throw new Error("Unknown editorial action; access denied");
  }

  const storedRoles = await input.repository.getRolesForUser(input.authenticatedUserId);
  const roles = normalizeRoles(storedRoles);
  const allowed = roles.some(role => {
    if (role === "admin") return ADMIN_ACTIONS.has(input.action);
    if (role === "editor") return EDITOR_ACTIONS.has(input.action);
    if (role === "expert_validator") return EXPERT_ACTIONS.has(input.action);
    return false;
  });

  if (!allowed) throw new Error("Forbidden: insufficient editorial permissions");
  return { userId: input.authenticatedUserId, action: input.action, roles };
}
