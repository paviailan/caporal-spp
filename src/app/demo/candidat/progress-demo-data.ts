import { buildLearningProgress } from "../../../planning/learning-progress";
import { recordPracticeAnswer, type PublishedPracticeQuestion } from "../../../planning/practice-session";

const options = [{ id: "A", text: "Choix A" }, { id: "B", text: "Choix B" }, { id: "C", text: "Choix C" }, { id: "D", text: "Choix D" }];
const dates = ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
const successRates = [true, true, true, false, false, false];

export function createCandidateProgressDemo() {
  const attempts = dates.flatMap((date, sessionIndex) => [0, 1].map(questionIndex => {
    const chapterId = questionIndex === 0 ? "MATH-01" : "MATH-02";
    const question: PublishedPracticeQuestion = {
      id: `DEMO-${sessionIndex}-${questionIndex}`, version: 1, track: "external-classic",
      chapterId, difficulty: sessionIndex < 3 ? 1 : 2, status: "published", options,
      correctOptionId: "B", explanation: "Explication fictive réservée à cette démonstration."
    };
    const correct = questionIndex === 0 ? successRates[sessionIndex] : sessionIndex < 3;
    return recordPracticeAnswer(question, correct ? "B" : "A", `${date}T10:00:00.000Z`,
      `DEMO-PROGRESS-${sessionIndex}-${questionIndex}`, `DEMO-PROGRESS-SESSION-${sessionIndex}`,
      correct ? undefined : questionIndex === 0 ? "calculation" : "misreading");
  }));
  return buildLearningProgress("external-classic", attempts, [
    { chapterId: "MATH-01", importance: 5 }, { chapterId: "MATH-02", importance: 4 },
    { chapterId: "MATH-03", importance: 2 }
  ], "2026-12-05");
}
