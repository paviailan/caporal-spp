import type { ExamTrack } from "./types";

export interface DiagnosticQuestionCandidate {
  id: string;
  version: number;
  track: ExamTrack;
  chapterId: string;
  objectiveId: string;
  difficulty: 1 | 2 | 3 | 4;
  prompt: string;
  options: { id: string; text: string }[];
  correctOptionId: string;
  explanation: string;
}

export interface DiagnosticQuestionDelivery {
  questionId: string;
  questionVersion: number;
  chapterId: string;
  objectiveId: string;
  difficulty: 1 | 2 | 3 | 4;
  prompt: string;
  options: { id: string; text: string }[];
}

export interface DiagnosticAnswer {
  questionId: string;
  selectedOptionId: string;
}

export interface DiagnosticObjectiveResult {
  objectiveId: string;
  chapterId: string;
  questionCount: number;
  answeredCount: number;
  correctCount: number;
  accuracyPercent: number;
  evidence: "insufficient" | "initial";
}

export interface DiagnosticResult {
  track: ExamTrack;
  totalQuestions: number;
  answeredQuestions: number;
  correctAnswers: number;
  accuracyPercent: number;
  objectives: DiagnosticObjectiveResult[];
  notice: string;
}

function assertTrack(track: unknown): asserts track is ExamTrack {
  if (track !== "external-classic" && track !== "external-spv") throw new Error("Unsupported diagnostic track");
}

function validateQuestion(question: DiagnosticQuestionCandidate): void {
  if (!question || typeof question !== "object"
    || typeof question.id !== "string" || !question.id.trim()
    || !Number.isSafeInteger(question.version) || question.version < 1
    || (question.track !== "external-classic" && question.track !== "external-spv")
    || typeof question.chapterId !== "string" || !question.chapterId.trim()
    || typeof question.objectiveId !== "string" || !question.objectiveId.trim()
    || ![1, 2, 3, 4].includes(question.difficulty)
    || typeof question.prompt !== "string" || !question.prompt.trim()
    || typeof question.explanation !== "string" || !question.explanation.trim()
    || typeof question.correctOptionId !== "string" || !question.correctOptionId.trim()) {
    throw new Error("Diagnostic question metadata is invalid");
  }
  if (!Array.isArray(question.options) || question.options.length < 2 || question.options.length > 4) {
    throw new Error("A diagnostic question must contain between two and four options");
  }
  const optionIds = new Set<string>();
  for (const option of question.options) {
    if (!option || typeof option.id !== "string" || !option.id.trim()
      || typeof option.text !== "string" || !option.text.trim() || optionIds.has(option.id)) {
      throw new Error("Diagnostic question options must have unique IDs and non-empty text");
    }
    optionIds.add(option.id);
  }
  if (!optionIds.has(question.correctOptionId)) throw new Error("Diagnostic correct option must belong to the question");
}

function assertObjectiveChapterConsistency(questions: DiagnosticQuestionCandidate[]): void {
  const chapters = new Map<string, string>();
  for (const question of questions) {
    const knownChapter = chapters.get(question.objectiveId);
    if (knownChapter && knownChapter !== question.chapterId) {
      throw new Error("A diagnostic objective cannot belong to multiple chapters");
    }
    chapters.set(question.objectiveId, question.chapterId);
  }
}

/**
 * Selects a balanced, deterministic diagnostic set. Questions are spread across
 * learning objectives before a second question is selected for any objective.
 * The answer key and explanation are deliberately omitted from the delivery.
 */
export function buildDiagnosticQuestionSet(
  track: ExamTrack,
  candidates: DiagnosticQuestionCandidate[],
  requestedCount: number
): DiagnosticQuestionDelivery[] {
  assertTrack(track);
  if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 100) {
    throw new Error("requestedCount must be an integer from 1 to 100");
  }
  if (!Array.isArray(candidates)) throw new Error("Diagnostic question candidates must be an array");

  const ids = new Set<string>();
  const eligible = candidates.filter(question => {
    validateQuestion(question);
    if (ids.has(question.id)) throw new Error("Diagnostic question IDs must be unique");
    ids.add(question.id);
    return question.track === track;
  });
  assertObjectiveChapterConsistency(eligible);
  const grouped = new Map<string, DiagnosticQuestionCandidate[]>();
  for (const question of eligible) {
    const group = grouped.get(question.objectiveId) ?? [];
    group.push(question);
    grouped.set(question.objectiveId, group);
  }
  for (const group of grouped.values()) {
    group.sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id));
  }
  const objectiveIds = [...grouped.keys()].sort();
  const selected: DiagnosticQuestionCandidate[] = [];
  let round = 0;
  while (selected.length < requestedCount) {
    let added = false;
    for (const objectiveId of objectiveIds) {
      const question = grouped.get(objectiveId)?.[round];
      if (!question) continue;
      selected.push(question);
      added = true;
      if (selected.length === requestedCount) break;
    }
    if (!added) break;
    round += 1;
  }
  return selected.map(question => ({
    questionId: question.id,
    questionVersion: question.version,
    chapterId: question.chapterId,
    objectiveId: question.objectiveId,
    difficulty: question.difficulty,
    prompt: question.prompt,
    options: question.options.map(option => ({ ...option }))
  }));
}

/** Scores only the submitted diagnostic snapshot; it never creates QCM practice attempts. */
export function scoreDiagnostic(
  track: ExamTrack,
  questionSet: DiagnosticQuestionCandidate[],
  answers: DiagnosticAnswer[]
): DiagnosticResult {
  assertTrack(track);
  if (!Array.isArray(questionSet) || !Array.isArray(answers)) throw new Error("Diagnostic questions and answers are required");
  const questions = new Map<string, DiagnosticQuestionCandidate>();
  for (const question of questionSet) {
    validateQuestion(question);
    if (question.track !== track || questions.has(question.id)) throw new Error("Diagnostic question set is invalid");
    questions.set(question.id, question);
  }
  assertObjectiveChapterConsistency(questionSet);
  const answerByQuestion = new Map<string, string>();
  for (const answer of answers) {
    if (!answer || !questions.has(answer.questionId) || answerByQuestion.has(answer.questionId)) {
      throw new Error("Diagnostic answers must reference one unique question from this session");
    }
    const question = questions.get(answer.questionId)!;
    if (!question.options.some(option => option.id === answer.selectedOptionId)) {
      throw new Error("Selected option does not belong to the diagnostic question");
    }
    answerByQuestion.set(answer.questionId, answer.selectedOptionId);
  }
  const grouped = new Map<string, DiagnosticQuestionCandidate[]>();
  for (const question of questionSet) {
    const group = grouped.get(question.objectiveId) ?? [];
    group.push(question);
    grouped.set(question.objectiveId, group);
  }
  let correctAnswers = 0;
  const objectives = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([objectiveId, questionsForObjective]) => {
    const answered = questionsForObjective.filter(question => answerByQuestion.has(question.id));
    const correctCount = answered.filter(question => answerByQuestion.get(question.id) === question.correctOptionId).length;
    correctAnswers += correctCount;
    return {
      objectiveId,
      chapterId: questionsForObjective[0].chapterId,
      questionCount: questionsForObjective.length,
      answeredCount: answered.length,
      correctCount,
      accuracyPercent: answered.length ? Math.round(correctCount / answered.length * 100) : 0,
      evidence: answered.length >= 2 ? "initial" as const : "insufficient" as const
    };
  });
  const answeredQuestions = answerByQuestion.size;
  return {
    track,
    totalQuestions: questionSet.length,
    answeredQuestions,
    correctAnswers,
    accuracyPercent: answeredQuestions ? Math.round(correctAnswers / answeredQuestions * 100) : 0,
    objectives,
    notice: "Évaluation indicative de départ : les résultats orientent les premières révisions et ne constituent ni une certification ni une prédiction de réussite."
  };
}
