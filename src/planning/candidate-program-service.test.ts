import { describe, expect, it } from "vitest";
import { createCandidateProgramService, type CandidateProgramRecord, type CandidateProgramRepository, type CandidateProgramTransaction, type CandidateProgramSessionState } from "./candidate-program-service";
import { buildCandidateDiagnosticBlueprint } from "./candidate-diagnostic";
import type { CandidatePreparation } from "./candidate-account";
import type { CandidateDiagnosticRecord } from "./candidate-diagnostic-service";
import type { ObjectiveDiagnosticEvidence } from "./candidate-initial-program";
import { getTrackPedagogicalCatalog } from "./catalog";
import { buildLearningProgress, type LearningProgress } from "./learning-progress";
import { recordPracticeAnswer } from "./practice-session";

const candidateId = "10000000-0000-4000-8000-000000000001";
const preparation: CandidatePreparation = {
  id: "20000000-0000-4000-8000-000000000001", candidateId,
  track: "external-classic", status: "active",
  createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z", version: 1,
  targetExamDate: "2027-06-20",
  weeklyAvailability: [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }, { weekday: 6, minutes: 90 }],
  weeklyTargetMinutes: 120, physicalPreparationEnabled: false
};
const blueprint = buildCandidateDiagnosticBlueprint(preparation.track);
const responses = blueprint.domains.flatMap(domain => domain.chapters.map(chapter => ({
  chapterId: chapter.id, level: chapter.importance >= 4 ? "beginner" as const : "comfortable" as const
})));
const diagnostic: CandidateDiagnosticRecord = {
  id: "30000000-0000-4000-8000-000000000001", candidateId, preparationId: preparation.id,
  track: preparation.track, catalogVersion: blueprint.catalogVersion, status: "completed",
  createdAt: "2026-12-02T10:00:00.000Z", updatedAt: "2026-12-02T10:10:00.000Z",
  completedAt: "2026-12-02T10:10:00.000Z"
};
function fixture(authenticatedUserId: string | null = candidateId, evidence: ObjectiveDiagnosticEvidence | null = null) {
  let proposed: CandidateProgramRecord | null = null;
  let approved: CandidateProgramRecord | null = null;
  const history: CandidateProgramRecord[] = [];
  const sessionStates: CandidateProgramSessionState[] = [];
  let activePreparation = { ...preparation };
  let weeklyProgress: LearningProgress = buildLearningProgress("external-classic",[],[],"2026-12-14");
  let currentDate = "2026-12-14";
  const calls = { transactions: 0, inserts: 0, approvals: 0, rejections: 0 };
  const repository: CandidateProgramRepository = {
    async withCandidateTransaction(candidate, operation) {
      calls.transactions++;
      if (candidate !== candidateId) throw new Error("candidate scope mismatch");
      const transaction: CandidateProgramTransaction = {
        async getActivePreparation() { return activePreparation; },
        async getLatestCompletedDiagnostic() { return diagnostic; },
        async listDiagnosticResponses() { return responses; },
        async getLatestCompletedObjectiveDiagnostic(requestedPreparation, track, catalogVersion) {
          expect(requestedPreparation).toBe(activePreparation.id);
          expect(track).toBe(activePreparation.track);
          expect(catalogVersion).toBe(diagnostic.catalogVersion);
          return evidence;
        },
        async getProposedProgram() { return proposed; },
        async getApprovedProgram() { return approved; },
        async listProgramHistory() { return [...history].sort((a,b) => b.planVersion-a.planVersion); },
        async getNextPlanVersion() { return history.length + 1; },
        async insertProgram(program) { proposed = { ...program }; history.push(proposed); calls.inserts++; },
        async getWeeklyProgress() { return weeklyProgress; },
        async approveProgram(_preparationId, programId, updatedAt, preservedStates) {
          if (!proposed || proposed.id !== programId) throw new Error("Stale programme proposal not found");
          if (approved) {
            approved = { ...approved, status: "archived", updatedAt };
            const old = history.find(item => item.id === approved?.id);
            if (old) Object.assign(old, approved);
          }
          approved = { ...proposed, status: "approved", approvedAt: updatedAt, updatedAt };
          proposed = null; Object.assign(history.find(item => item.id === programId)!, approved);
          for (const week of approved.program.weeks) for (const session of week.sessions) {
            const old = preservedStates?.find(state=>state.sessionId===session.id);
            if (old) { sessionStates.push({...old,programId:approved.id}); continue; }
            sessionStates.push({
              programId: approved.id, sessionId: session.id, status: "pending",
              originalDate: session.date, scheduledDate: session.date, title: session.title,
              sessionType: session.type, durationMinutes: session.durationMinutes, updatedAt
            });
          }
          calls.approvals++; return approved;
        },
        async listSessionStates(programId) { return sessionStates.filter(state => state.programId === programId).map(state => ({ ...state })); },
        async updateSessionState(_preparationId, programId, sessionId, status, actualDurationMinutes, updatedAt) {
          const state = sessionStates.find(item => item.programId === programId && item.sessionId === sessionId);
          if (!state || state.status === "completed" || state.status === "skipped") throw new Error("Candidate programme session is immutable or not found");
          state.status = status;
          state.updatedAt = updatedAt;
          if (status === "completed") {
            state.actualDurationMinutes = actualDurationMinutes ?? state.durationMinutes;
            state.completedAt = updatedAt;
          } else {
            delete state.actualDurationMinutes; delete state.completedAt;
          }
          return { ...state };
        },
        async rejectProgram(_preparationId, programId, updatedAt) {
          if (!proposed || proposed.id !== programId) throw new Error("Stale programme proposal not found");
          const rejected = { ...proposed, status: "rejected" as const, updatedAt };
          Object.assign(history.find(item => item.id === programId)!, rejected);
          proposed = null; calls.rejections++; return rejected;
        }
      };
      return operation(transaction);
    }
  };
  const service = createCandidateProgramService({
    authenticator: { async getAuthenticatedUserId() { return authenticatedUserId; } },
    repository,
    today: () => currentDate
  });
  return { service, calls, setProgress(value:LearningProgress){weeklyProgress=value;}, setToday(value:string){currentDate=value;}, setPreparation(value: CandidatePreparation) { activePreparation = value; }, getProposed: () => proposed, getApproved: () => approved, history, sessionStates };
}

describe("candidate initial programme service", () => {
  it("requires authentication before reading or writing", async () => {
    const db = fixture(null);
    expect((await db.service.getProgram()).status).toBe(401);
    expect((await db.service.generateProposal({})).status).toBe(401);
    expect((await db.service.decideProposal({ programId: diagnostic.id, decision: "approve" })).status).toBe(401);
    expect(db.calls.transactions).toBe(0);
  });
  it("generates and persists a proposed programme from the completed self-assessment", async () => {
    const db = fixture();
    const result = await db.service.generateProposal({});
    expect(result.status).toBe(201);
    expect(db.getProposed()).toMatchObject({
      candidateId, preparationId: preparation.id, diagnosticId: diagnostic.id,
      track: "external-classic", status: "proposed", planVersion: 1, targetExamDate: "2027-06-20"
    });
    expect(db.getProposed()?.program.weeks.length).toBeGreaterThan(10);
    expect(db.getApproved()).toBeNull();
    expect((await db.service.getProgram()).status).toBe(200);
  });

  it("keeps oral slots pending until manual tracking and existing approved states until explicit decision",async()=>{
    const db=fixture();
    db.setPreparation({...preparation,weeklyAvailability:[{weekday:1,minutes:180},{weekday:3,minutes:180},{weekday:6,minutes:180}],weeklyTargetMinutes:480});
    expect((await db.service.generateProposal({})).status).toBe(201);
    const first=db.getProposed()!;
    const oral=first.program.weeks.flatMap(w=>w.sessions).find(s=>s.type==="oral-practice")!;
    expect(oral.oralTopicId).toBe("motivation");
    expect(db.getApproved()).toBeNull();expect(db.sessionStates).toHaveLength(0);
    expect((await db.service.decideProposal({programId:first.id,decision:"approve"})).status).toBe(200);
    expect(db.sessionStates.find(s=>s.sessionId===oral.id)?.status).toBe("pending");
    const previous=structuredClone(db.getApproved()),states=structuredClone(db.sessionStates);
    expect((await db.service.generateProposal({targetExamDate:"2027-07-20"})).status).toBe(201);
    expect(db.getApproved()).toEqual(previous);expect(db.sessionStates).toEqual(states);
    expect((await db.service.decideProposal({programId:db.getProposed()!.id,decision:"reject"})).status).toBe(200);
    expect(db.getApproved()).toEqual(previous);expect(db.sessionStates).toEqual(states);
  });
  it("persists objective provenance only in a proposed plan and leaves approval explicit", async () => {
    const catalogue = getTrackPedagogicalCatalog(preparation.track);
    const objectives = catalogue.domains.flatMap(domain => domain.chapters.flatMap(chapter =>
      chapter.learningObjectiveIds.map(objectiveId => ({ objectiveId, chapterId: chapter.id, questionCount: 1,
        answeredCount: 1, correctCount: 0, accuracyPercent: 0, evidence: "insufficient" as const }))));
    const evidence: ObjectiveDiagnosticEvidence = {
      id: "objective-session", candidateId, preparationId: preparation.id, track: preparation.track, catalogVersion: catalogue.version,
      result: { track: preparation.track, totalQuestions: objectives.length, answeredQuestions: objectives.length, correctAnswers: 0,
        accuracyPercent: 0, objectives, notice: "indicatif" }
    };
    const db = fixture(candidateId, evidence);
    expect((await db.service.generateProposal({})).status).toBe(201);
    expect(db.getProposed()?.program.positioning).toEqual({ basis: "mixed", objectiveDiagnosticSessionId: "objective-session" });
    expect(db.getApproved()).toBeNull();
    expect(db.calls.approvals).toBe(0);
  });

  it("requires an exam date when onboarding did not supply one", async () => {
    const db = fixture();
    db.setPreparation({ ...preparation, targetExamDate: undefined });
    expect((await db.service.generateProposal({})).status).toBe(409);
    expect((await db.service.generateProposal({ targetExamDate: "2027-06-20" })).status).toBe(201);
  });
  it("rejects forged fields, invalid dates and duplicate pending proposals", async () => {
    const db = fixture();
    expect((await db.service.generateProposal({ track: "external-spv" })).status).toBe(400);
    expect((await db.service.generateProposal({ targetExamDate: "2027-02-30" })).status).toBe(400);
    expect((await db.service.generateProposal({})).status).toBe(201);
    expect((await db.service.generateProposal({})).status).toBe(409);
  });
  it("requires the completed diagnostic and uses the active preparation track", async () => {
    const db = fixture();
    db.setPreparation({ ...preparation, track: "external-spv" });
    const result = await db.service.generateProposal({});
    expect(result.status).toBe(409); // classic diagnostic cannot be used for SPV
  });
  it("requires explicit approval and preserves the previous approved programme as history", async () => {
    const db = fixture();
    const first = await db.service.generateProposal({});
    const firstProgram = db.getProposed()!;
    const approved = await db.service.decideProposal({ programId: firstProgram.id, decision: "approve" });
    expect(approved.status).toBe(200);
    expect(db.getApproved()?.status).toBe("approved");
    expect(db.getProposed()).toBeNull();
    db.setPreparation({ ...preparation, targetExamDate: "2027-07-20" });
    const second = await db.service.generateProposal({});
    expect(second.status).toBe(201);
    const secondProgram = db.getProposed()!;
    await db.service.decideProposal({ programId: secondProgram.id, decision: "approve" });
    expect(db.getApproved()?.id).toBe(secondProgram.id);
    expect(db.history.find(item => item.id === firstProgram.id)?.status).toBe("archived");
  });
  it("allows a candidate to reject a proposal without changing an approved programme", async () => {
    const db = fixture();
    await db.service.generateProposal({});
    const first = db.getProposed()!;
    await db.service.decideProposal({ programId: first.id, decision: "approve" });
    db.setPreparation({ ...preparation, targetExamDate: "2027-07-20" });
    await db.service.generateProposal({});
    const second = db.getProposed()!;
    const rejected = await db.service.decideProposal({ programId: second.id, decision: "reject" });
    expect(rejected.status).toBe(200);
    expect(db.getApproved()?.id).toBe(first.id);
    expect(db.history.find(item => item.id === second.id)?.status).toBe("rejected");
  });
  it("keeps the approved exam date across new proposals, rejection and subsequent default generation", async () => {
    const db = fixture();
    const activeDate = async () => (await db.service.getProgram()).body as { data: { targetExamDate: string | null } };
    await db.service.generateProposal({ targetExamDate: "2027-11-25" });
    expect((await activeDate()).data.targetExamDate).toBe("2027-06-20"); // original preparation; proposal not active
    await db.service.decideProposal({ programId: db.getProposed()!.id, decision: "approve" });
    expect((await activeDate()).data.targetExamDate).toBe("2027-11-25");
    await db.service.generateProposal({ targetExamDate: "2027-10-10" });
    expect(db.getProposed()?.targetExamDate).toBe("2027-10-10");
    expect((await activeDate()).data.targetExamDate).toBe("2027-11-25");
    await db.service.decideProposal({ programId: db.getProposed()!.id, decision: "reject" });
    expect((await activeDate()).data.targetExamDate).toBe("2027-11-25");
    expect((await db.service.generateProposal({})).status).toBe(201);
    expect(db.getProposed()?.targetExamDate).toBe("2027-11-25");
  });
  it("does not silently reuse the date of a rejected first proposal when no preparation date was chosen", async () => {
    const db = fixture();
    db.setPreparation({ ...preparation, targetExamDate: undefined });
    expect((await db.service.generateProposal({ targetExamDate: "2027-11-25" })).status).toBe(201);
    await db.service.decideProposal({ programId: db.getProposed()!.id, decision: "reject" });
    expect((await db.service.getProgram()).body).toMatchObject({ data: { targetExamDate: null } });
    expect((await db.service.generateProposal({})).status).toBe(409);
  });
  it("creates pending execution states only after explicit approval", async () => {
    const db = fixture();
    await db.service.generateProposal({});
    expect(db.sessionStates).toHaveLength(0);
    const proposal = db.getProposed()!;
    const approved = await db.service.decideProposal({ programId: proposal.id, decision: "approve" });
    expect(approved.status).toBe(200);
    expect(db.sessionStates.length).toBeGreaterThan(0);
    expect(db.sessionStates.every(state => state.status === "pending")).toBe(true);
    const current = await db.service.getProgram();
    expect((current.body as { data: { sessionStates: CandidateProgramSessionState[] } }).data.sessionStates).toHaveLength(db.sessionStates.length);
  });
  it("tracks completion and missed sessions without rewriting the approved programme", async () => {
    const db = fixture();
    await db.service.generateProposal({});
    const proposal = db.getProposed()!;
    await db.service.decideProposal({ programId: proposal.id, decision: "approve" });
    const first = db.sessionStates[0];
    const completed = await db.service.updateSessionStatus({ programId: proposal.id, sessionId: first.sessionId, status: "completed", actualDurationMinutes: 25 });
    expect(completed.status).toBe(200);
    expect(db.sessionStates[0]).toMatchObject({ status: "completed", actualDurationMinutes: 25 });
    const second = db.sessionStates[1];
    const missed = await db.service.updateSessionStatus({ programId: proposal.id, sessionId: second.sessionId, status: "missed" });
    expect(missed.status).toBe(200);
    expect(db.sessionStates[1].status).toBe("missed");
    const caughtUp = await db.service.updateSessionStatus({ programId: proposal.id, sessionId: second.sessionId, status: "completed" });
    expect(caughtUp.status).toBe(200);
    expect(db.sessionStates[1].actualDurationMinutes).toBe(second.durationMinutes);
  });
  it("rejects forged session fields, invalid durations and updates to completed or non-active programmes", async () => {
    const db = fixture();
    await db.service.generateProposal({});
    const proposal = db.getProposed()!;
    await db.service.decideProposal({ programId: proposal.id, decision: "approve" });
    const state = db.sessionStates[0];
    expect((await db.service.updateSessionStatus({ programId: proposal.id, sessionId: state.sessionId, status: "completed", actualDurationMinutes: 999 })).status).toBe(400);
    expect((await db.service.updateSessionStatus({ programId: proposal.id, sessionId: state.sessionId, status: "completed", candidateId: "victim" })).status).toBe(400);
    await db.service.updateSessionStatus({ programId: proposal.id, sessionId: state.sessionId, status: "completed" });
    expect((await db.service.updateSessionStatus({ programId: proposal.id, sessionId: state.sessionId, status: "missed" })).status).toBe(409);
    expect((await db.service.updateSessionStatus({ programId: "30000000-0000-4000-8000-000000000099", sessionId: state.sessionId, status: "missed" })).status).toBe(409);
  });

});

async function weeklyFixture(saturated = false) {
  const db = fixture();
  await db.service.generateProposal({});
  const original = db.getProposed()!;
  const currentWeek = original.program.weeks[0];
  const oldSession = {...currentWeek.sessions[0],id:"original-session",date:"2026-12-14",chapterId:"MATH-02",durationMinutes:20,title:"Original"};
  currentWeek.sessions=[oldSession];currentWeek.plannedMinutes=20;currentWeek.availableMinutes=120;
  if (saturated) {
    currentWeek.sessions.push({...oldSession,id:"later-review",date:"2026-12-16",chapterId:"MATH-05",title:"Révision partages",type:"review",priority:30},
      {...oldSession,id:"learning",date:"2026-12-19",durationMinutes:80,chapterId:"MATH-03",type:"learning",priority:10});
    currentWeek.plannedMinutes=120;
  }
  original.program.weeks=[currentWeek];original.program.totalPlannedMinutes=currentWeek.plannedMinutes;
  await db.service.decideProposal({programId:original.id,decision:"approve"});
  const question={id:"q1",version:1,track:"external-classic" as const,chapterId:"MATH-01",difficulty:2 as const,status:"published" as const,options:[{id:"A",text:"A"},{id:"B",text:"B"},{id:"C",text:"C"},{id:"D",text:"D"}],correctOptionId:"A",explanation:"correct"};
  const attempt=recordPracticeAnswer(question,"B","2026-12-12T12:00:00.000Z","answer","session");
  db.setProgress(buildLearningProgress("external-classic",[attempt],[{chapterId:"MATH-01",importance:4}],"2026-12-14"));
  return {...db,original};
}
describe("candidate controlled weekly adaptation",()=>{
  it("adds a due review, preserves completed actual duration after explicit approval and archives the old plan",async()=>{
    const db=await weeklyFixture();
    await db.service.updateSessionStatus({programId:db.original.id,sessionId:"original-session",status:"completed",actualDurationMinutes:25});
    const result=await db.service.generateProposal({mode:"weekly"});
    expect(result.status).toBe(201);
    const proposed=db.getProposed()!;
    expect(proposed.program.weeklyAdaptation).toMatchObject({sourceProgramId:db.original.id,beforeMinutes:25,afterMinutes:45,budgetMinutes:120});
    expect(db.getApproved()?.id).toBe(db.original.id);
    expect(proposed.program.totalPlannedMinutes).toBe(40);
    expect((await db.service.decideProposal({programId:proposed.id,decision:"approve"})).status).toBe(200);
    expect(db.getApproved()?.id).toBe(proposed.id);
    expect(db.sessionStates.find(s=>s.programId===proposed.id&&s.sessionId==="original-session")).toMatchObject({status:"completed",actualDurationMinutes:25});
    expect(db.sessionStates.filter(s=>s.programId===proposed.id)).toHaveLength(2);
  });
  it("substitutes only a strictly future lower-priority review with equal volume and preserves old history",async()=>{
    const db=await weeklyFixture(true);
    await db.service.updateSessionStatus({programId:db.original.id,sessionId:"original-session",status:"completed",actualDurationMinutes:20});
    const result=await db.service.generateProposal({mode:"weekly"});
    expect(result.status).toBe(201);
    const proposed=db.getProposed()!;
    expect(proposed.program.weeklyAdaptation).toMatchObject({beforeMinutes:120,afterMinutes:120,budgetMinutes:120,
      additions:[{chapterId:"MATH-01",date:"2026-12-16",minutes:20,replaces:{sessionId:"later-review",chapterId:"MATH-05"}}]});
    expect(proposed.program.totalPlannedMinutes).toBe(120);
    expect(db.getApproved()?.program.weeks[0].sessions.map(s=>s.id)).toContain("later-review");
    expect((await db.service.decideProposal({programId:proposed.id,decision:"approve"})).status).toBe(200);
    expect(db.sessionStates.find(s=>s.programId===db.original.id&&s.sessionId==="later-review")).toMatchObject({status:"pending"});
    expect(db.sessionStates.filter(s=>s.programId===proposed.id).map(s=>s.sessionId)).not.toContain("later-review");
    expect(db.sessionStates.find(s=>s.programId===proposed.id&&s.sessionId==="original-session")).toMatchObject({status:"completed",actualDurationMinutes:20});
    expect(db.sessionStates.find(s=>s.programId===proposed.id&&s.sessionId==="learning")).toMatchObject({status:"pending",sessionType:"learning"});
  });
  it("blocks substitution if candidate changes the replacement before approval",async()=>{
    const db=await weeklyFixture(true);
    expect((await db.service.generateProposal({mode:"weekly"})).status).toBe(201);
    const proposed=db.getProposed()!;
    await db.service.updateSessionStatus({programId:db.original.id,sessionId:"later-review",status:"missed"});
    expect((await db.service.decideProposal({programId:proposed.id,decision:"approve"})).status).toBe(409);
    expect((await db.service.decideProposal({programId:proposed.id,decision:"reject"})).status).toBe(200);
    expect(db.getApproved()?.id).toBe(db.original.id);
    expect((await db.service.generateProposal({mode:"weekly"})).status).toBe(409);
  });
  it("rejects stale changes and lets the candidate refuse without altering the source programme",async()=>{
    const db=await weeklyFixture();
    expect((await db.service.generateProposal({mode:"weekly"})).status).toBe(201);
    const proposed=db.getProposed()!;
    await db.service.updateSessionStatus({programId:db.original.id,sessionId:"original-session",status:"missed"});
    expect((await db.service.decideProposal({programId:proposed.id,decision:"approve"})).status).toBe(409);
    expect(db.getApproved()?.id).toBe(db.original.id);
    expect((await db.service.decideProposal({programId:proposed.id,decision:"reject"})).status).toBe(200);
    expect(db.getApproved()?.id).toBe(db.original.id);
    expect(db.sessionStates.find(s=>s.programId===db.original.id)).toMatchObject({status:"missed"});
  });
  it("refuses a stale proposal on another date",async()=>{
    const db=await weeklyFixture();
    expect((await db.service.generateProposal({mode:"weekly"})).status).toBe(201);
    db.setToday("2026-12-15");
    expect((await db.service.decideProposal({programId:db.getProposed()!.id,decision:"approve"})).status).toBe(409);
  });
  it("uses the same preparation-bounded review on the dashboard without modifying the programme",async()=>{
    const db=await weeklyFixture();
    const result=await db.service.getWeeklyReview();
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({data:{suggestions:[{chapterId:"MATH-01",minutes:20}]}});
    expect(db.getProposed()).toBeNull();
    expect(db.getApproved()?.id).toBe(db.original.id);
    expect((await fixture(null).service.getWeeklyReview()).status).toBe(401);
  });
  it("does not generate without measured QCM evidence",async()=>{
    const db=await weeklyFixture();
    db.setProgress(buildLearningProgress("external-classic",[],[],"2026-12-14"));
    expect((await db.service.generateProposal({mode:"weekly"})).status).toBe(409);
    expect(db.getProposed()).toBeNull();
  });
});
