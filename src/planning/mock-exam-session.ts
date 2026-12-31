import type { CandidatePracticeQuestion } from "./question-selection";
import type { OfficialMockExamPolicyRecord } from "./official-exam-policy";
import type { ExamTrack } from "./types";

export type MockExamSessionStatus = "in-progress" | "submitted" | "expired";

export interface MockExamPart {
  id: string;
  title: string;
  durationMinutes: number;
  questions: CandidatePracticeQuestion[];
}

export interface MockExamSession {
  id: string;
  track: ExamTrack;
  policyId: string;
  policyVersion: string;
  startedAt: string;
  status: MockExamSessionStatus;
  parts: MockExamPart[];
  /** Candidate selections only. Correct answers and explanations are never stored here. */
  answers: Record<string, string>;
  submittedAt?: string;
}

export interface MockExamProgress {
  status: MockExamSessionStatus;
  elapsedSeconds: number;
  totalDurationSeconds: number;
  activePartId: string | null;
  activePartIndex: number | null;
  answeredCount: number;
  questionCount: number;
  remainingSecondsInPart: number;
  remainingSecondsOverall: number;
}

function parseTimestamp(value: string, field: string): number {
  if (typeof value !== "string") throw new Error(`${field} must be a valid ISO timestamp`);
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) {
    throw new Error(`${field} must be a valid ISO timestamp`);
  }
  return timestamp;
}

function validateCandidateQuestion(question: CandidatePracticeQuestion, track: ExamTrack): void {
  if (!question || typeof question !== "object"
    || typeof question.id !== "string" || !question.id.trim() || question.id !== question.id.trim()
    || question.track !== track
    || !Number.isInteger(question.version) || question.version < 1
    || typeof question.domainId !== "string" || !question.domainId.trim() || question.domainId !== question.domainId.trim()
    || typeof question.chapterId !== "string" || !question.chapterId.trim() || question.chapterId !== question.chapterId.trim()
    || typeof question.learningObjectiveId !== "string" || !question.learningObjectiveId.trim()
    || question.learningObjectiveId !== question.learningObjectiveId.trim()
    || typeof question.prompt !== "string" || !question.prompt.trim()
    || ![1, 2, 3, 4].includes(question.difficulty)
    || !Number.isInteger(question.estimatedSeconds) || question.estimatedSeconds < 10 || question.estimatedSeconds > 3600
    || !Array.isArray(question.options) || question.options.length !== 4
    || question.options.some((option) => !option || typeof option.id !== "string" || !option.id.trim()
      || option.id !== option.id.trim() || typeof option.text !== "string" || !option.text.trim())
    || new Set(question.options.map((option) => option.id)).size !== 4) {
    throw new Error("Mock exam contains an invalid candidate question");
  }
}

function projectCandidateQuestion(question: CandidatePracticeQuestion): CandidatePracticeQuestion {
  // Explicit whitelist: unexpected runtime properties must never leak to the candidate.
  return {
    id: question.id,
    version: question.version,
    track: question.track,
    domainId: question.domainId,
    chapterId: question.chapterId,
    learningObjectiveId: question.learningObjectiveId,
    prompt: question.prompt,
    options: question.options.map((option) => ({ id: option.id, text: option.text })),
    difficulty: question.difficulty,
    estimatedSeconds: question.estimatedSeconds
  };
}

/**
 * Creates a timed mock exam from a verified policy and candidate-safe question sets.
 * It intentionally contains no answer keys, explanations or source records.
 */
function buildTimedSession(input: {
  id: string;
  startedAt: string;
  policy: Pick<OfficialMockExamPolicyRecord, "id" | "version" | "track" | "parts">;
  questionsByPart: Record<string, CandidatePracticeQuestion[]>;
}): MockExamSession {
  if (!input || typeof input !== "object") throw new Error("Mock exam input is required");
  if (typeof input.id !== "string" || !input.id.trim() || input.id !== input.id.trim()) {
    throw new Error("Mock exam session ID must be non-empty and trimmed");
  }
  parseTimestamp(input.startedAt, "startedAt");
  const policy = input.policy;
  if (!policy
    || (policy.track !== "external-classic" && policy.track !== "external-spv")
    || typeof policy.id !== "string" || !policy.id.trim()
    || typeof policy.version !== "string" || !policy.version.trim()
    || !Array.isArray(policy.parts) || policy.parts.length === 0) {
    throw new Error("A verified mock exam policy is required");
  }
  if (!input.questionsByPart || typeof input.questionsByPart !== "object" || Array.isArray(input.questionsByPart)) {
    throw new Error("Question sets by exam part are required");
  }

  const policyPartIds = new Set<string>();
  const allQuestionIds = new Set<string>();
  const parts: MockExamPart[] = policy.parts.map((policyPart) => {
    if (!policyPart || typeof policyPart.id !== "string" || !policyPart.id.trim()
      || policyPart.id !== policyPart.id.trim() || policyPartIds.has(policyPart.id)
      || !Number.isInteger(policyPart.durationMinutes) || policyPart.durationMinutes < 1
      || typeof policyPart.title !== "string" || !policyPart.title.trim()) {
      throw new Error("Mock exam policy contains an invalid part");
    }
    policyPartIds.add(policyPart.id);
    const questions = input.questionsByPart[policyPart.id];
    if (!Array.isArray(questions) || questions.length === 0) {
      throw new Error(`Mock exam part ${policyPart.id} must contain at least one question`);
    }
    for (const question of questions) {
      validateCandidateQuestion(question, policy.track);
      if (allQuestionIds.has(question.id)) throw new Error("A question cannot appear twice in the same mock exam");
      allQuestionIds.add(question.id);
    }
    return {
      id: policyPart.id,
      title: policyPart.title,
      durationMinutes: policyPart.durationMinutes,
      questions: questions.map(projectCandidateQuestion)
    };
  });

  const suppliedPartIds = Object.keys(input.questionsByPart);
  if (suppliedPartIds.some((id) => !policyPartIds.has(id)) || suppliedPartIds.length !== policyPartIds.size) {
    throw new Error("Question sets must match the mock exam policy parts exactly");
  }

  return {
    id: input.id,
    track: policy.track,
    policyId: policy.id,
    policyVersion: policy.version,
    startedAt: input.startedAt,
    status: "in-progress",
    parts,
    answers: {}
  };
}

/** National format only; a provisional training format must never be treated as verified. */
export function createMockExamSession(input: {
  id: string;
  startedAt: string;
  policy: OfficialMockExamPolicyRecord;
  questionsByPart: Record<string, CandidatePracticeQuestion[]>;
}): MockExamSession {
  if (input?.policy?.verificationStatus !== "verified") throw new Error("A verified mock exam policy is required");
  return buildTimedSession(input);
}

/** Explicit shorter, non-regulatory training format, separate from the national exam. */
export const TIMED_PRACTICE_COUNT = 10;
export const TIMED_PRACTICE_MINUTES = 15;
export type TimedPracticeSubject = "reading" | "specialty";
export function createTimedPracticeSession(input: {
  id: string; startedAt: string; track: ExamTrack; subject: TimedPracticeSubject; questions: CandidatePracticeQuestion[];
}): MockExamSession {
  if ((input.subject !== "reading" && input.subject !== "specialty")
    || input.questions.length !== TIMED_PRACTICE_COUNT
    || input.questions.some(q => (q.domainId === "text-document") !== (input.subject === "reading"))) {
    throw new Error("Invalid timed practice question set");
  }
  const part = { id: input.subject, title: input.subject === "reading" ? "Compréhension de texte" : input.track === "external-classic" ? "Mathématiques" : "Compétences SPV", durationMinutes: TIMED_PRACTICE_MINUTES, sourceIds: [] };
  return buildTimedSession({
    id: input.id, startedAt: input.startedAt,
    policy: { id: "timed-training", version: "1", track: input.track, parts: [part] },
    questionsByPart: { [part.id]: input.questions }
  });
}

/** Returns the current timed state without mutating the session. */
export function getMockExamProgress(session: MockExamSession, now: string): MockExamProgress {
  if (!session || !Array.isArray(session.parts) || session.parts.length === 0) {
    throw new Error("A valid mock exam session is required");
  }
  const started = parseTimestamp(session.startedAt, "startedAt");
  const current = parseTimestamp(now, "now");
  if (current < started) throw new Error("Mock exam time cannot precede its start");
  const elapsedSeconds = Math.floor((current - started) / 1000);
  const totalDurationSeconds = session.parts.reduce((sum, part) => sum + part.durationMinutes * 60, 0);
  const questionCount = session.parts.reduce((sum, part) => sum + part.questions.length, 0);
  const answeredCount = Object.keys(session.answers).length;
  if (session.status !== "in-progress" || elapsedSeconds >= totalDurationSeconds) {
    return {
      status: session.status === "in-progress" ? "expired" : session.status,
      elapsedSeconds,
      totalDurationSeconds,
      activePartId: null,
      activePartIndex: null,
      answeredCount,
      questionCount,
      remainingSecondsInPart: 0,
      remainingSecondsOverall: Math.max(0, totalDurationSeconds - elapsedSeconds)
    };
  }

  let elapsedBeforePart = 0;
  for (let index = 0; index < session.parts.length; index += 1) {
    const part = session.parts[index];
    const durationSeconds = part.durationMinutes * 60;
    if (elapsedSeconds < elapsedBeforePart + durationSeconds) {
      return {
        status: "in-progress",
        elapsedSeconds,
        totalDurationSeconds,
        activePartId: part.id,
        activePartIndex: index,
        answeredCount,
        questionCount,
        remainingSecondsInPart: elapsedBeforePart + durationSeconds - elapsedSeconds,
        remainingSecondsOverall: totalDurationSeconds - elapsedSeconds
      };
    }
    elapsedBeforePart += durationSeconds;
  }
  throw new Error("Unable to determine active mock exam part");
}

/**
 * Records or changes a candidate choice while its part is active.
 * It never evaluates correctness or returns a correction.
 */
export function recordMockExamAnswer(
  session: MockExamSession,
  input: { questionId: string; selectedOptionId: string; answeredAt: string }
): MockExamSession {
  if (!session || session.status !== "in-progress") throw new Error("Mock exam is not accepting answers");
  if (typeof input.questionId !== "string" || !input.questionId.trim()
    || typeof input.selectedOptionId !== "string" || !input.selectedOptionId.trim()) {
    throw new Error("Question ID and selected option are required");
  }
  const progress = getMockExamProgress(session, input.answeredAt);
  if (progress.status !== "in-progress" || progress.activePartIndex === null) {
    throw new Error("Mock exam time has expired");
  }
  const part = session.parts[progress.activePartIndex];
  const question = part.questions.find((item) => item.id === input.questionId);
  if (!question) {
    const belongsToOtherPart = session.parts.some((item) => item.questions.some((candidate) => candidate.id === input.questionId));
    throw new Error(belongsToOtherPart
      ? "Question is outside the active exam part"
      : "Question does not belong to this mock exam");
  }
  if (!question.options.some((option) => option.id === input.selectedOptionId)) {
    throw new Error("Selected option does not belong to this question");
  }
  return {
    ...session,
    answers: { ...session.answers, [question.id]: input.selectedOptionId }
  };
}

/** Finalizes early or at the deadline. The returned session still contains no corrections. */
export function submitMockExam(session: MockExamSession, submittedAt: string): MockExamSession {
  if (!session || session.status !== "in-progress") throw new Error("Mock exam has already been finalized");
  const progress = getMockExamProgress(session, submittedAt);
  if (progress.status === "expired") {
    return { ...session, status: "expired" };
  }
  return { ...session, status: "submitted", submittedAt };
}
