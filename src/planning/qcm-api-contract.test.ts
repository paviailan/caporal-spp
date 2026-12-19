import { describe, expect, it } from "vitest";
import {
  parseDeliveryId,
  parsePracticeSessionId,
  parseStartPracticeSessionBody,
  parseSubmitPracticeAnswerBody,
  parseSubmitQuestionReportBody,
  QcmApiValidationError
} from "./qcm-api-contract";

const sessionId = "20000000-0000-4000-8000-000000000001";
const deliveryId = "30000000-0000-4000-8000-000000000001";
const optionId = "70000000-0000-4000-8000-000000000001";
const idempotencyKey = "60000000-0000-4000-8000-000000000001";

describe("QCM API request contracts", () => {
  it.each(["external-classic", "external-spv"])("accepts supported track %s", track => {
    expect(parseStartPracticeSessionBody({ track })).toEqual({ track });
  });

  it("rejects malformed or forged session creation payloads", () => {
    for (const body of [null, [], "x", {}, { track: "internal" }, { track: "external-classic", candidateId: "victim" }]) {
      expect(() => parseStartPracticeSessionBody(body)).toThrow(QcmApiValidationError);
    }
  });

  it("accepts canonical UUID session and delivery IDs", () => {
    expect(parsePracticeSessionId(sessionId)).toBe(sessionId);
    expect(parseDeliveryId(deliveryId)).toBe(deliveryId);
  });

  it("rejects malformed, non-string and unsupported UUIDs", () => {
    for (const value of ["", "not-a-uuid", "20000000-0000-0000-0000-000000000001", null, 123, " "]) {
      expect(() => parsePracticeSessionId(value)).toThrow(QcmApiValidationError);
      expect(() => parseDeliveryId(value)).toThrow(QcmApiValidationError);
    }
  });

  it("accepts a minimal answer payload and normalizes UUID casing", () => {
    expect(parseSubmitPracticeAnswerBody({
      deliveryId: deliveryId.toUpperCase(),
      selectedOptionId: optionId.toUpperCase(),
      idempotencyKey: idempotencyKey.toUpperCase()
    })).toEqual({ deliveryId, selectedOptionId: optionId, idempotencyKey });
  });

  it("accepts an optional known error category", () => {
    expect(parseSubmitPracticeAnswerBody({
      deliveryId, selectedOptionId: optionId, idempotencyKey, errorCategory: "misreading"
    }).errorCategory).toBe("misreading");
  });

  it("rejects client correctness, identity, timestamp, version and issuance fields", () => {
    for (const extra of [
      { correct: true }, { candidateId: "victim" }, { answeredAt: "2026-12-06T00:00:00.000Z" },
      { questionVersion: 999 }, { issuance: {} }, { role: "admin" }
    ]) {
      expect(() => parseSubmitPracticeAnswerBody({
        deliveryId, selectedOptionId: optionId, idempotencyKey, ...extra
      })).toThrow(/unsupported field/);
    }
  });

  it("rejects malformed answer IDs and unsupported error categories", () => {
    expect(() => parseSubmitPracticeAnswerBody({
      deliveryId: "bad", selectedOptionId: optionId, idempotencyKey
    })).toThrow(/valid UUID/);
    expect(() => parseSubmitPracticeAnswerBody({
      deliveryId, selectedOptionId: optionId, idempotencyKey, errorCategory: "admin"
    })).toThrow(/errorCategory/);
  });

  it("accepts all known report categories and trims bounded text", () => {
    const categories = [
      "incorrect-answer", "ambiguous-wording", "multiple-valid-answers",
      "outdated-reference", "incorrect-explanation", "calculation-error", "other"
    ];
    for (const category of categories) {
      expect(parseSubmitQuestionReportBody({
        category, description: "  Je signale une erreur.  ", suggestedAnswer: "  Proposition  "
      })).toEqual({ category, description: "Je signale une erreur.", suggestedAnswer: "Proposition" });
    }
  });

  it("rejects report author, question version, status and editorial decision from the client", () => {
    for (const extra of [
      { reporterId: "victim" }, { questionVersion: 2 }, { status: "resolved" },
      { decision: "corrected" }, { reviewedBy: "admin" }, { promptSnapshot: "forged" }
    ]) {
      expect(() => parseSubmitQuestionReportBody({
        category: "other", description: "Erreur", ...extra
      })).toThrow(/unsupported field/);
    }
  });

  it("enforces report category and description/suggested-answer lengths", () => {
    expect(() => parseSubmitQuestionReportBody({ category: "admin", description: "x" })).toThrow(/category/);
    expect(() => parseSubmitQuestionReportBody({ category: "other", description: " " })).toThrow(/description/);
    expect(() => parseSubmitQuestionReportBody({ category: "other", description: "x".repeat(2001) })).toThrow(/description/);
    expect(() => parseSubmitQuestionReportBody({ category: "other", description: "x", suggestedAnswer: "y".repeat(1001) })).toThrow(/suggestedAnswer/);
  });

  it("rejects a null, array or primitive report payload", () => {
    for (const body of [null, [], "text", 7]) {
      expect(() => parseSubmitQuestionReportBody(body)).toThrow(QcmApiValidationError);
    }
  });
});
