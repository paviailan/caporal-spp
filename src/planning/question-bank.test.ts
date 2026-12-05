import { describe, expect, it } from "vitest";
import { getTrackPedagogicalCatalog } from "./catalog";
import {
  assertBankQuestionValid, getQuestionPublicationBlockers, isQuestionAvailableForPractice,
  publishBankQuestion, type BankQuestion
} from "./question-bank";

const classicCatalog = getTrackPedagogicalCatalog("external-classic");
const spvCatalog = getTrackPedagogicalCatalog("external-spv");

function makeQuestion(track: "external-classic" | "external-spv" = "external-classic"): BankQuestion {
  const catalog = track === "external-classic" ? classicCatalog : spvCatalog;
  const domain = catalog.domains.find((item) => item.id === (track === "external-classic" ? "math-arithmetic" : "spv-fire"))!;
  const chapter = domain.chapters[0];
  return {
    id: `Q-${track}-001`, track, domainId: domain.id, chapterId: chapter.id,
    learningObjectiveId: chapter.learningObjectiveIds[0], status: "draft", currentVersion: 1,
    versions: [{
      version: 1, prompt: "Quelle proposition répond à la question ?",
      options: [{ id: "A", text: "Réponse A" }, { id: "B", text: "Réponse B" }, { id: "C", text: "Réponse C" }, { id: "D", text: "Réponse D" }],
      correctOptionId: "B",
      explanation: "L'explication détaillée présente la règle et le raisonnement qui permettent de retenir cette réponse.",
      difficulty: 2, estimatedSeconds: 45,
      sources: [{
        id: "SRC-001", type: "official-regulatory", title: "Référentiel réglementaire",
        issuer: "Ministère de l'Intérieur", reference: "Programme national de l'épreuve",
        url: "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042580333",
        publishedAt: "2020-12-01", verifiedAt: "2026-12-04",
        licenseNote: "Référence réglementaire ; l'énoncé et les réponses sont une création éditoriale."
      }]
    }],
    reviews: []
  };
}

describe("versioned QCM question bank", () => {
  it("validates a question linked to a real chapter and learning objective", () => {
    expect(() => assertBankQuestionValid(makeQuestion(), classicCatalog)).not.toThrow();
  });
  it("rejects cross-track questions and unknown chapter or objective links", () => {
    expect(() => assertBankQuestionValid(makeQuestion("external-spv"), classicCatalog)).toThrow(/different exam track/);
    const wrongChapter = makeQuestion(); wrongChapter.chapterId = "SPV-INC-01";
    expect(() => assertBankQuestionValid(wrongChapter, classicCatalog)).toThrow(/does not belong to domain/);
    const wrongObjective = makeQuestion(); wrongObjective.learningObjectiveId = "UNKNOWN-OBJ";
    expect(() => assertBankQuestionValid(wrongObjective, classicCatalog)).toThrow(/Unknown learning objective/);
  });
  it("requires exactly four distinct options and one existing correct option", () => {
    const short = makeQuestion(); short.versions[0].options.pop();
    expect(() => assertBankQuestionValid(short, classicCatalog)).toThrow(/exactly four/);
    const wrongAnswer = makeQuestion(); wrongAnswer.versions[0].correctOptionId = "E";
    expect(() => assertBankQuestionValid(wrongAnswer, classicCatalog)).toThrow(/exactly one correct option/);
    const duplicate = makeQuestion(); duplicate.versions[0].options[3].text = duplicate.versions[0].options[0].text;
    expect(() => assertBankQuestionValid(duplicate, classicCatalog)).toThrow(/texts must be distinct/);
  });
  it("requires an explanation, a source and valid timing and difficulty", () => {
    const noExplanation = makeQuestion(); noExplanation.versions[0].explanation = " ";
    expect(() => assertBankQuestionValid(noExplanation, classicCatalog)).toThrow(/detailed explanation/);
    const noSource = makeQuestion(); noSource.versions[0].sources = [];
    expect(() => assertBankQuestionValid(noSource, classicCatalog)).toThrow(/at least one source/);
    const badTiming = makeQuestion(); badTiming.versions[0].estimatedSeconds = 5;
    expect(() => assertBankQuestionValid(badTiming, classicCatalog)).toThrow(/estimatedSeconds/);
    const badDifficulty = makeQuestion(); badDifficulty.versions[0].difficulty = 5 as 1;
    expect(() => assertBankQuestionValid(badDifficulty, classicCatalog)).toThrow(/difficulty/);
  });
  it("requires unique versions and the latest version as current", () => {
    const duplicate = makeQuestion(); duplicate.versions.push({ ...duplicate.versions[0] });
    expect(() => assertBankQuestionValid(duplicate, classicCatalog)).toThrow(/version numbers must be unique/);
    const stale = makeQuestion(); stale.versions.push({ ...stale.versions[0], version: 2 });
    expect(() => assertBankQuestionValid(stale, classicCatalog)).toThrow(/highest available/);
  });
  it("requires source and pedagogical review before publication in the classic track", () => {
    const question = makeQuestion();
    expect(getQuestionPublicationBlockers(question, classicCatalog)).toEqual(["Missing source validation", "Missing pedagogical validation"]);
    expect(() => publishBankQuestion(question, classicCatalog)).toThrow(/cannot be published/);
    question.reviews = [
      { stage: "source", decision: "approved", reviewerId: "editor-1", reviewedAt: "2026-12-04" },
      { stage: "pedagogical", decision: "approved", reviewerId: "reviewer-1", reviewedAt: "2026-12-04" }
    ];
    const published = publishBankQuestion(question, classicCatalog);
    expect(published.status).toBe("published");
    expect(isQuestionAvailableForPractice(published)).toBe(true);
    expect(isQuestionAvailableForPractice(question)).toBe(false);
  });
  it("requires expert validation for SPV operational questions", () => {
    const question = makeQuestion("external-spv");
    question.reviews = [
      { stage: "source", decision: "approved", reviewerId: "editor-1", reviewedAt: "2026-12-04" },
      { stage: "pedagogical", decision: "approved", reviewerId: "reviewer-1", reviewedAt: "2026-12-04" }
    ];
    expect(getQuestionPublicationBlockers(question, spvCatalog)).toEqual(["Missing expert validation"]);
    expect(() => publishBankQuestion(question, spvCatalog)).toThrow(/Missing expert validation/);
    question.reviews.push({ stage: "expert", decision: "approved", reviewerId: "expert-1", reviewedAt: "2026-12-04" });
    expect(publishBankQuestion(question, spvCatalog).status).toBe("published");
  });
  it("does not allow rejected reviews, duplicate review stages or unsafe URLs", () => {
    const rejected = makeQuestion();
    rejected.reviews = [
      { stage: "source", decision: "rejected", reviewerId: "editor-1", reviewedAt: "2026-12-04" },
      { stage: "pedagogical", decision: "approved", reviewerId: "reviewer-1", reviewedAt: "2026-12-04" }
    ];
    expect(() => publishBankQuestion(rejected, classicCatalog)).toThrow(/source validation was not approved/);
    const duplicate = makeQuestion();
    duplicate.reviews = [
      { stage: "source", decision: "approved", reviewerId: "editor-1", reviewedAt: "2026-12-04" },
      { stage: "source", decision: "approved", reviewerId: "editor-2", reviewedAt: "2026-12-04" }
    ];
    expect(() => assertBankQuestionValid(duplicate, classicCatalog)).toThrow(/one current review/);
    const unsafe = makeQuestion(); unsafe.versions[0].sources[0].url = "http://example.com";
    expect(() => assertBankQuestionValid(unsafe, classicCatalog)).toThrow(/HTTPS/);
  });
  it("keeps suspended and archived questions out of practice", () => {
    const suspended = makeQuestion(); suspended.status = "suspended";
    expect(isQuestionAvailableForPractice(suspended)).toBe(false);
    expect(() => publishBankQuestion(suspended, classicCatalog)).toThrow(/cannot be republished/);
    const archived = makeQuestion(); archived.status = "archived";
    expect(isQuestionAvailableForPractice(archived)).toBe(false);
  });
  it("returns an independent published copy", () => {
    const question = makeQuestion();
    question.reviews = [
      { stage: "source", decision: "approved", reviewerId: "editor-1", reviewedAt: "2026-12-04" },
      { stage: "pedagogical", decision: "approved", reviewerId: "reviewer-1", reviewedAt: "2026-12-04" }
    ];
    const published = publishBankQuestion(question, classicCatalog);
    published.versions[0].options[0].text = "changed";
    expect(question.versions[0].options[0].text).toBe("Réponse A");
  });
});
