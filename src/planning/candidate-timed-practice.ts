import { getTrackPedagogicalCatalog } from "./catalog";
import { getOfficialMockExamPolicyRecord } from "./official-exam-policy";
import { getMockExamProgress, TIMED_PRACTICE_COUNT, TIMED_PRACTICE_MINUTES, type MockExamSession, type TimedPracticeSubject } from "./mock-exam-session";
import type { MockExamGradingResult } from "./mock-exam-grading";
import type { ExamTrack } from "./types";

export function buildTimedPracticeAvailability(track: ExamTrack, counts: Record<string, number>) {
  const catalog = getTrackPedagogicalCatalog(track);
  const known = new Set(catalog.domains.map(d => d.id));
  for (const [id, count] of Object.entries(counts)) {
    if (!known.has(id) || !Number.isSafeInteger(count) || count < 0) throw new Error("Invalid published coverage");
  }
  const policy = getOfficialMockExamPolicyRecord(track);
  return {
    track,
    official: {
      available: false as const,
      parts: policy.parts.map(({ title, durationMinutes }) => ({ title, durationMinutes })),
      sources: policy.sources.map(({ title, url }) => ({ title, url })),
      notice: "Les annales authentiques sont consultables à part avec un chronomètre personnel. Les sujets blancs originaux complets sont disponibles seulement après publication. Cette banque propose des séries pédagogiques de 15 minutes, pas une note officielle."
    },
    practice: (["reading", "specialty"] as const).map((subject, index) => {
      const domains = catalog.domains.filter(d => (d.id === "text-document") === (subject === "reading"))
        .map(d => ({ id: d.id, title: d.officialLabel, publishedCount: counts[d.id] ?? 0 }));
      const publishedCount = domains.reduce((sum,d) => sum + d.publishedCount, 0);
      return { subject, title: policy.parts[index].title, domains, publishedCount, available: publishedCount >= TIMED_PRACTICE_COUNT,
        questionCount: TIMED_PRACTICE_COUNT, durationMinutes: TIMED_PRACTICE_MINUTES };
    })
  };
}

export type TimedPracticeAvailability = ReturnType<typeof buildTimedPracticeAvailability>;
export type TimedPracticeResult = Omit<MockExamGradingResult,"learningAttempts">;
export interface TimedPracticeView {
  mode: "non-official-training";
  subject: TimedPracticeSubject;
  session: MockExamSession;
  progress: ReturnType<typeof getMockExamProgress>;
  result: TimedPracticeResult | null;
  serverTime: string;
}
export interface TimedPracticeWorkspace {
  availability: TimedPracticeAvailability;
  current: TimedPracticeView | null;
}
export function timedPracticeView(subject: TimedPracticeSubject, session: MockExamSession, now: string, result: TimedPracticeResult | null): TimedPracticeView {
  const progress = getMockExamProgress(session, now);
  if (session.status === "in-progress" && result !== null) throw new Error("Premature training correction");
  if (session.status !== "in-progress" && !result) throw new Error("Missing training correction");
  return { mode: "non-official-training", subject, session, progress, result, serverTime: now };
}

/** History is deliberately smaller than a correction, and only contains closed sessions. */
export const TIMED_HISTORY_PAGE_SIZE = 10;
export interface TimedPracticeHistoryEntry {
  sessionId: string;
  track: ExamTrack;
  subject: TimedPracticeSubject;
  status: "submitted" | "expired";
  startedAt: string;
  finalizedAt: string;
  scorePercent: number | null;
  correctAnswers: number;
  scoredQuestions: number;
  invalidatedQuestions: number;
}
export interface TimedPracticeHistoryPage {
  entries: TimedPracticeHistoryEntry[];
  nextCursor: string | null;
}
export interface TimedPracticeHistoryDetail {
  entry: TimedPracticeHistoryEntry;
  result: TimedPracticeResult;
}

export function timedPracticeSubjectLabel(track: ExamTrack, subject: TimedPracticeSubject): string {
  return subject === "reading" ? "Compréhension de texte" : track === "external-classic" ? "Mathématiques" : "Compétences SPV";
}
