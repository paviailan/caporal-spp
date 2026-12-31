import { describe, expect, it } from "vitest";
import { buildCandidateDiagnosticBlueprint } from "./candidate-diagnostic";
import { buildCandidateInitialProgram, type ObjectiveDiagnosticEvidence } from "./candidate-initial-program";
import { getProgramChapters, getTrackPedagogicalCatalog } from "./catalog";
import { oralTopics } from "./oral-practice";
import { generateInitialProgram } from "./program";
import { createOfficialMockExamPolicy } from "./official-exam-policy";
import type { CandidatePreparation } from "./candidate-account";
import type { CandidateDiagnosticRecord } from "./candidate-diagnostic-service";

const candidateId = "10000000-0000-4000-8000-000000000001";
const preparation: CandidatePreparation = {
  id: "20000000-0000-4000-8000-000000000001",
  candidateId,
  track: "external-classic",
  status: "active",
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  version: 1,
  targetExamDate: "2027-06-20",
  weeklyAvailability: [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }, { weekday: 6, minutes: 90 }],
  weeklyTargetMinutes: 120,
  physicalPreparationEnabled: false
};
const blueprint = buildCandidateDiagnosticBlueprint(preparation.track);
const responses = blueprint.domains.flatMap(domain => domain.chapters.map(chapter => ({
  chapterId: chapter.id,
  level: chapter.importance >= 4 ? "beginner" as const : "comfortable" as const
})));
const diagnostic: CandidateDiagnosticRecord = {
  id: "30000000-0000-4000-8000-000000000001",
  candidateId,
  preparationId: preparation.id,
  track: preparation.track,
  catalogVersion: blueprint.catalogVersion,
  status: "completed",
  createdAt: "2026-12-02T10:00:00.000Z",
  updatedAt: "2026-12-02T10:10:00.000Z",
  completedAt: "2026-12-02T10:10:00.000Z"
};

function objectiveEvidence(): ObjectiveDiagnosticEvidence {
  const catalog = getTrackPedagogicalCatalog(preparation.track);
  const chapters = catalog.domains.flatMap(domain => domain.chapters);
  const objectives = chapters.flatMap((chapter, i) => chapter.learningObjectiveIds.map(objectiveId => ({
    objectiveId, chapterId: chapter.id, questionCount: 1, answeredCount: 1,
    correctCount: i === 0 ? 0 : 1, accuracyPercent: i === 0 ? 0 : 100, evidence: "insufficient" as const
  })));
  const correctAnswers = objectives.reduce((sum, item) => sum + item.correctCount, 0);
  return { id: "objective-session", candidateId, preparationId: preparation.id, track: preparation.track, catalogVersion: catalog.version,
    result: { track: preparation.track, totalQuestions: objectives.length, answeredQuestions: objectives.length,
      correctAnswers, accuracyPercent: Math.round(correctAnswers / objectives.length * 100), objectives, notice: "indicatif" } };
}
describe("candidate initial programme adapter", () => {
  it("uses a completed scoped objective diagnostic to adjust priorities without marking mastery or reducing effort", () => {
    const input = { preparation, diagnostic, responses, startDate: "2026-12-14", planVersion: 1 };
    const baseline = buildCandidateInitialProgram(input).program;
    const mixed = buildCandidateInitialProgram({ ...input, objectiveEvidence: objectiveEvidence() });
    expect(mixed.positioningBasis).toBe("mixed");
    expect(mixed.program.positioning).toEqual({ basis: "mixed", objectiveDiagnosticSessionId: "objective-session" });
    const chapter = getTrackPedagogicalCatalog(preparation.track).domains.flatMap(d => d.chapters)
      .find((ch, index) => index > 0 && ch.learningObjectiveIds.length >= 2)!;
    const before = baseline.weeks.flatMap(w => w.sessions).find(s => s.chapterId === chapter.id);
    const after = mixed.program.weeks.flatMap(w => w.sessions).find(s => s.chapterId === chapter.id);
    expect(before).toBeDefined();
    expect(after).toBeDefined();
    expect(after?.priority).toBeLessThan(before!.priority);
    expect(after?.type).toBe(before?.type);
    for (const w of mixed.program.weeks) expect(w.plannedMinutes).toBeLessThanOrEqual(w.availableMinutes);
  });

  it("rejects foreign, stale and incomplete objective evidence", () => {
    const input = { preparation, diagnostic, responses, startDate: "2026-12-14", planVersion: 1 };
    const evidence = objectiveEvidence();
    for (const invalid of [{ ...evidence, candidateId: "other" }, { ...evidence, preparationId: "other" },
      { ...evidence, catalogVersion: "stale" }, { ...evidence, track: "external-spv" as const },
      { ...evidence, result: { ...evidence.result, answeredQuestions: 1 } },
      { ...evidence, result: { ...evidence.result, objectives: evidence.result.objectives.slice(1) } }]) {
      expect(() => buildCandidateInitialProgram({ ...input, objectiveEvidence: invalid })).toThrow(/Objective diagnostic/);
    }
  });

  it("generates a deterministic track-specific draft from a completed self-positioning", () => {
    const first = buildCandidateInitialProgram({ preparation, diagnostic, responses, startDate: "2026-12-14", planVersion: 1 });
    const second = buildCandidateInitialProgram({ preparation, diagnostic, responses, startDate: "2026-12-14", planVersion: 1 });
    expect(first.positioningBasis).toBe("self-reported");
    expect(first.catalogVersion).toBe(blueprint.catalogVersion);
    expect(first.mockExamPolicyIncluded).toBe(true);
    expect(first.program).toEqual(second.program);
    expect(first.program.track).toBe("external-classic");
    expect(first.program.weeks.length).toBeGreaterThan(10);
  });
  it.each(["external-classic", "external-spv"] as const)("respects the selected weekly budget on the real %s catalogue", track => {
    const trackBlueprint = buildCandidateDiagnosticBlueprint(track);
    const trackResponses = trackBlueprint.domains.flatMap(domain => domain.chapters.map(chapter => ({
      chapterId: chapter.id, level: "beginner" as const
    })));
    const trackPreparation = {
      ...preparation, track, targetExamDate: "2027-06-20",
      weeklyAvailability: [{ weekday: 1, minutes: 180 }, { weekday: 3, minutes: 180 }, { weekday: 6, minutes: 180 }],
      weeklyTargetMinutes: 120
    };
    const generated = buildCandidateInitialProgram({
      preparation: trackPreparation, diagnostic: { ...diagnostic, track, catalogVersion: trackBlueprint.catalogVersion },
      responses: trackResponses, startDate: "2026-12-31", planVersion: 1
    }).program;
    const validChapters = new Set(trackResponses.map(response => response.chapterId));
    for (const week of generated.weeks) {
      expect(week.availableMinutes).toBeLessThanOrEqual(120);
      expect(week.plannedMinutes).toBeLessThanOrEqual(week.availableMinutes);
      expect(week.plannedMinutes).toBe(week.sessions.reduce((sum, session) => sum + session.durationMinutes, 0));
      for (const session of week.sessions) {
        expect(session.track).toBe(track);
        expect(session.date).toBeTruthy();
        expect(session.date < trackPreparation.targetExamDate).toBe(true);
        if (session.chapterId) expect(validChapters.has(session.chapterId)).toBe(true);
      }
    }
  });

  it("does not generate a programme without an exam date or a completed diagnostic", () => {
    expect(() => buildCandidateInitialProgram({
      preparation: { ...preparation, targetExamDate: undefined }, diagnostic, responses, startDate: "2026-12-14", planVersion: 1
    })).toThrow(/target exam date is required/);
    expect(() => buildCandidateInitialProgram({
      preparation, diagnostic: { ...diagnostic, status: "in-progress" }, responses, startDate: "2026-12-14", planVersion: 1
    })).toThrow(/completed candidate self-assessment/);
  });
  it("rejects cross-candidate, cross-preparation, cross-track and stale catalogue diagnostics", () => {
    expect(() => buildCandidateInitialProgram({
      preparation, diagnostic: { ...diagnostic, candidateId: "other" }, responses, startDate: "2026-12-14", planVersion: 1
    })).toThrow(/belong to this candidate/);
    expect(() => buildCandidateInitialProgram({
      preparation, diagnostic: { ...diagnostic, preparationId: "other" }, responses, startDate: "2026-12-14", planVersion: 1
    })).toThrow(/belong to this candidate/);
    expect(() => buildCandidateInitialProgram({
      preparation, diagnostic: { ...diagnostic, catalogVersion: "old" }, responses, startDate: "2026-12-14", planVersion: 1
    })).toThrow(/catalogue version/);
    const spv = { ...preparation, track: "external-spv" as const };
    expect(() => buildCandidateInitialProgram({
      preparation: spv, diagnostic, responses, startDate: "2026-12-14", planVersion: 1
    })).toThrow(/belong to this candidate/);
  });
  it("keeps the first weeks without official mock exams when the horizon is too short", () => {
    const shortPreparation = { ...preparation, targetExamDate: "2026-12-31" };
    const shortBlueprint = buildCandidateDiagnosticBlueprint(shortPreparation.track);
    const shortDiagnostic = { ...diagnostic, catalogVersion: shortBlueprint.catalogVersion };
    const result = buildCandidateInitialProgram({
      preparation: shortPreparation, diagnostic: shortDiagnostic, responses, startDate: "2026-12-14", planVersion: 1
    });
    expect(result.mockExamPolicyIncluded).toBe(false);
  });
});

describe("oral preparation in new candidate programmes",()=>{
  it.each(["external-classic","external-spv"] as const)("adds only free-capacity oral slots, preserving all written sessions for %s",track=>{
    const bp=buildCandidateDiagnosticBlueprint(track);
    const answers=bp.domains.flatMap(d=>d.chapters.map(c=>({chapterId:c.id,level:"beginner" as const})));
    const prep={...preparation,track,weeklyAvailability:[{weekday:1,minutes:180},{weekday:3,minutes:180},{weekday:5,minutes:180},{weekday:6,minutes:120}],weeklyTargetMinutes:600};
    const startDate="2026-12-31";
    const generated=buildCandidateInitialProgram({preparation:prep,diagnostic:{...diagnostic,track,catalogVersion:bp.catalogVersion},responses:answers,startDate,planVersion:1}).program;
    const baseline=generateInitialProgram({track,startDate,examDate:prep.targetExamDate!,planVersion:1,availability:prep.weeklyAvailability,weeklyTargetMinutes:prep.weeklyTargetMinutes,chapters:getProgramChapters(track),selfAssessment:answers,mockExamPolicy:createOfficialMockExamPolicy(track,{firstWeekNumber:4,cadenceWeeks:4}).policy});
    const all=generated.weeks.flatMap(w=>w.sessions),oral=all.filter(s=>s.type==="oral-practice");
    expect(all.filter(s=>s.type!=="oral-practice")).toEqual(baseline.weeks.flatMap(w=>w.sessions));
    expect(generated.unscheduledChapterIds).toEqual(baseline.unscheduledChapterIds);
    expect(generated.unscheduledReviewChapterIds).toEqual(baseline.unscheduledReviewChapterIds);
    expect(generated.unscheduledMockExamWeeks).toEqual(baseline.unscheduledMockExamWeeks);
    expect(oral).toHaveLength(3);
    expect(oral.map(s=>s.oralTopicId)).toEqual(oralTopics(track).map(t=>t.id));
    const last=generated.weeks.filter(w=>w.startDate<prep.targetExamDate!).at(-1)!.weekNumber;
    expect(oral.map(s=>s.weekNumber)).toEqual([last-4,last-2,last]);
    expect(oral.every(s=>s.durationMinutes===20&&s.date<prep.targetExamDate!&&s.track===track)).toBe(true);
    for(const week of generated.weeks){
      expect(week.plannedMinutes).toBeLessThanOrEqual(week.availableMinutes);
      expect(week.plannedMinutes).toBe(week.sessions.reduce((sum,s)=>sum+s.durationMinutes,0));
      for(const date of new Set(week.sessions.map(s=>s.date))){
        const day=new Date(date+"T00:00:00Z").getUTCDay();
        const capacity=prep.weeklyAvailability.find(slot=>slot.weekday===day)?.minutes??0;
        expect(week.sessions.filter(s=>s.date===date).reduce((sum,s)=>sum+s.durationMinutes,0)).toBeLessThanOrEqual(capacity);
      }
    }
  });
  it("reports missing oral time instead of displacing written work in a saturated short horizon",()=>{
    const prep={...preparation,targetExamDate:"2027-01-04",weeklyAvailability:[{weekday:4,minutes:20}],weeklyTargetMinutes:20};
    const result=buildCandidateInitialProgram({preparation:prep,diagnostic,responses,startDate:"2026-12-31",planVersion:1}).program;
    const baseline=generateInitialProgram({track:prep.track,startDate:"2026-12-31",examDate:prep.targetExamDate,planVersion:1,availability:prep.weeklyAvailability,weeklyTargetMinutes:20,chapters:getProgramChapters(prep.track),selfAssessment:responses});
    expect(result.weeks).toEqual(baseline.weeks);
    expect(result.unscheduledOralPracticeWeeks).toEqual([1]);
    expect(result.warnings.some(w=>w.includes("préparation orale"))).toBe(true);
    expect(result.weeks.at(-1)?.availableMinutes).toBe(0);
  });
});
