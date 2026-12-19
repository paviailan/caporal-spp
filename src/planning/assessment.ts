import type { ExamTrack } from "./types";

export type MasteryStatus =
  | "not-evaluated"
  | "to-discover"
  | "in-progress"
  | "fragile"
  | "mastered"
  | "to-review";

export type EvidenceConfidence = "low" | "medium" | "high";

export type LearningErrorCategory =
  | "knowledge-gap"
  | "confusion"
  | "calculation"
  | "misreading"
  | "reasoning"
  | "rushed";

export interface LearningAttempt {
  track: ExamTrack;
  id: string;
  questionId: string;
  sessionId: string;
  date: string;
  correct: boolean;
  difficulty: 1 | 2 | 3 | 4;
  errorCategory?: LearningErrorCategory;
  invalidated?: boolean;
  technicalInterruption?: boolean;
}

export interface ChapterAssessmentEvidence {
  track: ExamTrack;
  chapterId: string;
  importance: 1 | 2 | 3 | 4 | 5;
  attempts: LearningAttempt[];
}

export interface ChapterAssessment {
  track: ExamTrack;
  chapterId: string;
  status: MasteryStatus;
  confidence: EvidenceConfidence;
  masteryPercent: number;
  accuracyPercent: number;
  validAttemptCount: number;
  distinctQuestionCount: number;
  sessionCount: number;
  difficultyLevels: number[];
  recurringErrorCategories: LearningErrorCategory[];
  lastPracticedOn: string | null;
  nextReviewOn: string;
  reviewIntervalDays: number;
  priorityScore: number;
  isDue: boolean;
  explanation: string;
}

const DAY_MS = 86_400_000;
const ERROR_CATEGORIES: LearningErrorCategory[] = [
  "knowledge-gap", "confusion", "calculation", "misreading", "reasoning", "rushed"
];

function parseDate(value: string, field: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${field} must use YYYY-MM-DD`);
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error(`${field} must be a real calendar date`);
  }
  return timestamp;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function assertEvidence(evidence: ChapterAssessmentEvidence): void {
  if (evidence.track !== "external-classic" && evidence.track !== "external-spv") {
    throw new Error("track must be external-classic or external-spv");
  }
  if (!evidence.chapterId.trim() || evidence.chapterId !== evidence.chapterId.trim()) {
    throw new Error("chapterId must be non-empty and trimmed");
  }
  if (![1, 2, 3, 4, 5].includes(evidence.importance)) {
    throw new Error("importance must be between 1 and 5");
  }
  if (!Array.isArray(evidence.attempts)) throw new Error("attempts must be an array");

  const ids = new Set<string>();
  const sessionDates = new Map<string, string>();
  for (const attempt of evidence.attempts) {
    if (attempt.track !== evidence.track) {
      throw new Error(`attempt ${attempt.id} belongs to a different exam track`);
    }
    if (!attempt.id.trim() || attempt.id !== attempt.id.trim() || ids.has(attempt.id)) {
      throw new Error("attempt IDs must be unique, non-empty and trimmed");
    }
    ids.add(attempt.id);
    if (!attempt.questionId.trim() || attempt.questionId !== attempt.questionId.trim()) {
      throw new Error(`questionId for attempt ${attempt.id} must be non-empty and trimmed`);
    }
    if (!attempt.sessionId.trim() || attempt.sessionId !== attempt.sessionId.trim()) {
      throw new Error(`sessionId for attempt ${attempt.id} must be non-empty and trimmed`);
    }
    parseDate(attempt.date, `date for attempt ${attempt.id}`);
    const existingSessionDate = sessionDates.get(attempt.sessionId);
    if (existingSessionDate && existingSessionDate !== attempt.date) {
      throw new Error(`session ${attempt.sessionId} cannot span multiple dates`);
    }
    sessionDates.set(attempt.sessionId, attempt.date);
    if (typeof attempt.correct !== "boolean") throw new Error(`correct must be boolean for ${attempt.id}`);
    if (![1, 2, 3, 4].includes(attempt.difficulty)) {
      throw new Error(`difficulty must be between 1 and 4 for ${attempt.id}`);
    }
    if (attempt.errorCategory && !ERROR_CATEGORIES.includes(attempt.errorCategory)) {
      throw new Error(`invalid error category for ${attempt.id}`);
    }
  }
}

/**
 * Evaluates chapter mastery from valid, multi-session evidence.
 * Invalidated questions and technical interruptions never count as answers.
 * Thresholds are product rules to calibrate, not official or scientifically validated cut-offs.
 */
export function assessChapterMastery(
  evidence: ChapterAssessmentEvidence,
  today: string
): ChapterAssessment {
  const todayTimestamp = parseDate(today, "today");
  assertEvidence(evidence);

  const futureAttempt = evidence.attempts.find((attempt) =>
    parseDate(attempt.date, `date for attempt ${attempt.id}`) > todayTimestamp
  );
  if (futureAttempt) throw new Error(`attempt ${futureAttempt.id} cannot be in the future`);

  const validAttempts = evidence.attempts
    .filter((attempt) => !attempt.invalidated && !attempt.technicalInterruption)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const validAttemptCount = validAttempts.length;
  const correctCount = validAttempts.filter((attempt) => attempt.correct).length;
  const accuracy = validAttemptCount === 0 ? 0 : correctCount / validAttemptCount;
  const accuracyPercent = Math.round(accuracy * 100);

  const sessionMap = new Map<string, LearningAttempt[]>();
  for (const attempt of validAttempts) {
    const group = sessionMap.get(attempt.sessionId) ?? [];
    group.push(attempt);
    sessionMap.set(attempt.sessionId, group);
  }
  const sessions = [...sessionMap.entries()]
    .map(([id, attempts]) => ({
      id,
      date: attempts[attempts.length - 1].date,
      accuracy: attempts.filter((attempt) => attempt.correct).length / attempts.length
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const sessionCount = sessions.length;
  const difficultyLevels = [...new Set(validAttempts.map((attempt) => attempt.difficulty))].sort();
  const distinctQuestionCount = new Set(validAttempts.map((attempt) => attempt.questionId)).size;

  const errorCounts = new Map<LearningErrorCategory, number>();
  for (const attempt of validAttempts) {
    if (!attempt.correct && attempt.errorCategory) {
      errorCounts.set(attempt.errorCategory, (errorCounts.get(attempt.errorCategory) ?? 0) + 1);
    }
  }
  const recurringErrorCategories = [...errorCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([category]) => category)
    .sort();

  const lastPracticedOn = validAttempts.length > 0 ? validAttempts[validAttempts.length - 1].date : null;
  const confidence: EvidenceConfidence = validAttemptCount >= 8 && distinctQuestionCount >= 5 && sessionCount >= 2
    ? "high"
    : validAttemptCount >= 3 && distinctQuestionCount >= 3 && sessionCount >= 2
      ? "medium"
      : "low";

  const recentSessions = sessions.slice(-2);
  const stableRecentSessions = recentSessions.length === 2
    && recentSessions.every((session) => session.accuracy >= 0.7);
  const masteryCriteriaMet = validAttemptCount >= 8
    && distinctQuestionCount >= 5
    && sessionCount >= 2
    && accuracy >= 0.8
    && difficultyLevels.length >= 2
    && stableRecentSessions
    && recurringErrorCategories.length === 0;

  let status: MasteryStatus;
  if (validAttemptCount === 0) status = "not-evaluated";
  else if (masteryCriteriaMet) status = "mastered";
  else if (validAttemptCount <= 2 || sessionCount < 2) status = "to-discover";
  else if (accuracy < 0.6 || recurringErrorCategories.length > 0) status = "fragile";
  else status = "in-progress";

  const reviewIntervalDays = status === "mastered" ? 21
    : status === "in-progress" ? 3
      : 1;
  const nextReviewTimestamp = lastPracticedOn === null
    ? todayTimestamp
    : parseDate(lastPracticedOn, "lastPracticedOn") + reviewIntervalDays * DAY_MS;
  const nextReviewOn = formatDate(nextReviewTimestamp);
  const isDue = nextReviewTimestamp <= todayTimestamp;
  const overdueDays = Math.max(0, Math.floor((todayTimestamp - nextReviewTimestamp) / DAY_MS));
  const priorityScore = Math.round(
    evidence.importance * 20
    + (100 - accuracyPercent) * 0.5
    + recurringErrorCategories.length * 10
    + Math.min(overdueDays, 30)
  );
  if (status === "mastered" && isDue) status = "to-review";

  const confidenceFactor = confidence === "high" ? 1 : confidence === "medium" ? 0.85 : 0.65;
  const masteryPercent = Math.round(accuracy * confidenceFactor * 100);
  const explanations = [
    `score de maîtrise pondéré par la confiance : ${masteryPercent}%`,
    `${validAttemptCount} réponse(s) valide(s) sur ${distinctQuestionCount} question(s) distincte(s)`,
    `${sessionCount} session(s) distincte(s), réussite de ${accuracyPercent}%`,
    difficultyLevels.length >= 2 ? "plusieurs niveaux de difficulté évalués" : "plusieurs niveaux de difficulté restent à évaluer",
    recurringErrorCategories.length > 0
      ? `erreurs récurrentes : ${recurringErrorCategories.join(", ")}`
      : "aucune catégorie d'erreur récurrente détectée",
    status === "mastered" || status === "to-review"
      ? "seuils de maîtrise atteints ; une révision d'entretien reste prévue"
      : "la maîtrise durable n'est pas encore confirmée"
  ];

  return {
    track: evidence.track,
    chapterId: evidence.chapterId,
    status,
    confidence,
    masteryPercent,
    accuracyPercent,
    validAttemptCount,
    distinctQuestionCount,
    sessionCount,
    difficultyLevels,
    recurringErrorCategories,
    lastPracticedOn,
    nextReviewOn,
    reviewIntervalDays,
    priorityScore,
    isDue,
    explanation: explanations.join(" ; ")
  };
}
