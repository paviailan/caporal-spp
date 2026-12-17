import { describe, expect, it, vi } from "vitest";
import { createNeonCandidateDiagnosticBankRepository } from "./neon-candidate-diagnostic-bank-repository";
describe("Neon candidate diagnostic bank repository", () => {
  it("loads published questions with their exact current version and answer keys for server scoring", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [
      { question_id: "10000000-0000-4000-8000-000000000001", current_version: 2, track_id: "external-classic", chapter_id: "MATH-01", learning_objective_id: "MATH-01-OBJ-01", difficulty: 2, prompt: "Question", explanation: "Private explanation", correct_option_id: "20000000-0000-4000-8000-000000000001", option_id: "20000000-0000-4000-8000-000000000001", option_text: "A" },
      { question_id: "10000000-0000-4000-8000-000000000001", current_version: 2, track_id: "external-classic", chapter_id: "MATH-01", learning_objective_id: "MATH-01-OBJ-01", difficulty: 2, prompt: "Question", explanation: "Private explanation", correct_option_id: "20000000-0000-4000-8000-000000000001", option_id: "20000000-0000-4000-8000-000000000002", option_text: "B" }
    ] });
    const repository = createNeonCandidateDiagnosticBankRepository({ query } as never);
    const questions = await repository.listPublishedQuestions("external-classic");
    expect(query).toHaveBeenCalledWith(expect.stringContaining("q.status = 'published'"), ["external-classic"]);
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({ version: 2, correctOptionId: "20000000-0000-4000-8000-000000000001", explanation: "Private explanation" });
    expect(questions[0].options).toHaveLength(2);
  });
});
