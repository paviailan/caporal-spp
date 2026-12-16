import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { readFile } from "node:fs/promises";
import { getTrackPedagogicalCatalog } from "../planning/catalog";
import { createNeonEditorialQcmService } from "../planning/editorial-qcm-service";
import { createNeonEditorialReportRepository } from "./neon-editorial-report-repository";
import { createNeonCandidatePracticeRepository } from "./neon-candidate-practice-repository";

const adminUrl = process.env.AUTH_TEST_DATABASE_URL;
const integration = describe.skipIf(!adminUrl)("Neon editorial report repository", () => {
  const databaseName = "caporal_neon_editorial_test";
  const editorId = "20000000-0000-4000-8000-000000000001";
  const candidateId = "20000000-0000-4000-8000-000000000002";
  const secondCandidateId = "20000000-0000-4000-8000-000000000011";
  const adminId = "20000000-0000-4000-8000-000000000010";
  const questionId = "20000000-0000-4000-8000-000000000003";
  const reportId = "20000000-0000-4000-8000-000000000004";
  const optionIds = [
    "20000000-0000-4000-8000-000000000005",
    "20000000-0000-4000-8000-000000000006",
    "20000000-0000-4000-8000-000000000007",
    "20000000-0000-4000-8000-000000000008"
  ];
  const adminPool = new Pool({ connectionString: adminUrl });
  let pool: Pool;
  let repository: ReturnType<typeof createNeonEditorialReportRepository>;
  let candidateRepository: ReturnType<typeof createNeonCandidatePracticeRepository>;

  beforeAll(async () => {
    await adminPool.query(`drop database if exists ${databaseName}`);
    await adminPool.query(`create database ${databaseName}`);
    const url = new URL(adminUrl!);
    url.pathname = `/${databaseName}`;
    pool = new Pool({ connectionString: url.toString() });

    await pool.query('create schema auth');
    await pool.query('create table auth."user" (id uuid primary key)');
    const roleMigration = await readFile(
      new URL("../../database/neon/migrations/0001_editorial_roles.sql", import.meta.url), "utf8"
    );
    const qcmMigration = await readFile(
      new URL("../../database/neon/migrations/0002_qcm_editorial.sql", import.meta.url), "utf8"
    );
    const candidatePracticeMigration = await readFile(
      new URL("../../database/neon/migrations/0003_candidate_practice.sql", import.meta.url), "utf8"
    );
    const pendingDeliveryMigration = await readFile(
      new URL("../../database/neon/migrations/0004_one_pending_candidate_delivery.sql", import.meta.url), "utf8"
    );
    const editorialEventsMigration = await readFile(
      new URL("../../database/neon/migrations/0005_question_editorial_events.sql", import.meta.url), "utf8"
    );
    const candidateAccountsMigration = await readFile(
      new URL("../../database/neon/migrations/0006_candidate_accounts.sql", import.meta.url), "utf8"
    );
    await pool.query(roleMigration);
    await pool.query(qcmMigration);
    await pool.query(candidatePracticeMigration);
    await pool.query(pendingDeliveryMigration);
    await pool.query(editorialEventsMigration);
    await pool.query(candidateAccountsMigration);

    await pool.query('insert into auth."user" (id) values ($1), ($2), ($3), ($4)', [editorId, candidateId, adminId, secondCandidateId]);
    await pool.query(
      "insert into app_private.candidate_profiles (id, display_name) values ($1, 'Candidate One'), ($2, 'Candidate Two')",
      [candidateId, secondCandidateId]
    );
    await pool.query(
      `insert into app_private.candidate_preparations
        (candidate_id, track, weekly_availability, weekly_target_minutes)
       values
        ($1, 'external-classic', '[{"weekday":1,"minutes":60}]'::jsonb, 120),
        ($2, 'external-classic', '[{"weekday":2,"minutes":60}]'::jsonb, 120)`,
      [candidateId, secondCandidateId]
    );
    await pool.query(
      `insert into app_private.user_roles (user_id, role)
       values ($1, 'editor'), ($2, 'admin')`,
      [editorId, adminId]
    );

    const catalog = getTrackPedagogicalCatalog("external-classic");
    const domain = catalog.domains.find(item => item.id === "math-arithmetic")!;
    const chapter = domain.chapters[0];
    const objectiveId = chapter.learningObjectiveIds[0];
    await pool.query(
      'insert into app_private.pedagogical_domains (track_id,id,label,requires_expert_validation) values ($1,$2,$3,$4)',
      [catalog.track, domain.id, domain.officialLabel, domain.requiresExpertValidation]
    );
    await pool.query(
      'insert into app_private.pedagogical_chapters (track_id,domain_id,id,label) values ($1,$2,$3,$4)',
      [catalog.track, domain.id, chapter.id, chapter.title]
    );
    await pool.query(
      'insert into app_private.learning_objectives (track_id,domain_id,chapter_id,id,label) values ($1,$2,$3,$4,$5)',
      [catalog.track, domain.id, chapter.id, objectiveId, chapter.learningObjectives[0]]
    );

    const seedClient = await pool.connect();
    try {
      await seedClient.query("begin");
      await seedClient.query(
      `insert into app_private.questions
        (id,stable_key,track_id,domain_id,chapter_id,learning_objective_id,status,current_version)
       values ($1,'integration-question',$2,$3,$4,$5,'draft',1)`,
      [questionId, catalog.track, domain.id, chapter.id, objectiveId]
    );
    await seedClient.query(
      `insert into app_private.question_versions
        (question_id,version,prompt,explanation,difficulty,estimated_seconds,correct_option_id)
       values ($1,1,'Combien font 2 + 2 ?','La somme vaut quatre.',1,30,$2)`,
      [questionId, "20000000-0000-4000-8000-000000000005"]
    );
    for (let index = 0; index < optionIds.length; index++) {
      await seedClient.query(
        'insert into app_private.question_options (id,question_id,version,option_text,position) values ($1,$2,1,$3,$4)',
        [optionIds[index], questionId, ["4","3","5","6"][index], index + 1]
      );
    }
    await seedClient.query(
      `insert into app_private.question_sources
        (question_id,version,source_type,title,issuer,reference,verified_at,license_note)
       values ($1,1,'original_content','Contenu original','Équipe pédagogique','TEST-001','2026-12-09','Création originale')`,
      [questionId]
    );
    await seedClient.query(
      `insert into app_private.question_reports
        (id,reporter_id,question_id,question_version,prompt_snapshot,category,description)
       values ($1,$2,$3,1,'Combien font 2 + 2 ?','incorrect_answer','La correction semble erronée.')`,
      [reportId, candidateId, questionId]
    );
      await seedClient.query("commit");
    } catch (error) {
      await seedClient.query("rollback");
      throw error;
    } finally {
      seedClient.release();
    }
    repository = createNeonEditorialReportRepository(pool);
    candidateRepository = createNeonCandidatePracticeRepository(pool);
  });

  afterAll(async () => {
    if (pool) await pool.end();
    await adminPool.query(`drop database if exists ${databaseName}`);
    await adminPool.end();
  });

  function serviceFor(userId: string | null) {
    return createNeonEditorialQcmService({
      repository,
      authenticator: { async getAuthenticatedUserId() { return userId; } },
      clock: () => new Date("2026-12-09T12:01:00.000Z")
    });
  }

  it("lists reports with status filtering and pagination only for authorized editorial users", async () => {
    const editorQueue = await serviceFor(editorId).listReports({ status: "open", limit: 1, offset: 0 });
    expect(editorQueue).toMatchObject({
      status: 200,
      body: { data: { total: 1, limit: 1, offset: 0, items: [{ id: reportId, status: "open" }] } }
    });
    const emptyQueue = await serviceFor(editorId).listReports({ status: "resolved", limit: 10, offset: 0 });
    expect(emptyQueue).toMatchObject({ status: 200, body: { data: { total: 0, items: [] } } });
    const candidateQueue = await serviceFor(candidateId).listReports({});
    expect(candidateQueue).toMatchObject({ status: 403 });
  });

  it("requires source and pedagogical approvals before admin publication and audits each step", async () => {
    const editor = serviceFor(editorId);
    const blocked = await serviceFor(adminId).publishQuestion({ questionId });
    expect(blocked).toMatchObject({ status: 400, body: { error: { code: "invalid_request" } } });

    const source = await editor.reviewQuestion({
      questionId, body: { stage: "source", decision: "approved", comment: "Référence contrôlée." }
    });
    expect(source).toMatchObject({ status: 200, body: { data: { status: "pedagogical-review" } } });

    const pedagogical = await editor.reviewQuestion({
      questionId, body: { stage: "pedagogical", decision: "approved" }
    });
    expect(pedagogical).toMatchObject({ status: 200, body: { data: { status: "pedagogical-review" } } });

    const candidatePublish = await serviceFor(candidateId).publishQuestion({ questionId });
    expect(candidatePublish).toMatchObject({ status: 403 });
    const published = await serviceFor(adminId).publishQuestion({ questionId });
    expect(published).toMatchObject({ status: 200, body: { data: { status: "published" } } });

    const reviews = await pool.query(
      'select stage, decision from app_private.editorial_reviews where question_id = $1 and version = 1 order by stage',
      [questionId]
    );
    expect(reviews.rows).toEqual([
      { stage: "pedagogical", decision: "approved" },
      { stage: "source", decision: "approved" }
    ]);
    const events = await pool.query(
      'select event_type from app_private.question_editorial_events where question_id = $1 order by created_at, event_type',
      [questionId]
    );
    expect(events.rows.map(row => row.event_type).sort()).toEqual(["published", "review_recorded", "review_recorded"]);
  });

  it("rejects unauthenticated and candidate access without changing the report", async () => {
    const unauthenticated = await serviceFor(null).moveReportIntoReview({ reportId });
    expect(unauthenticated).toMatchObject({ status: 401 });
    const candidate = await serviceFor(candidateId).moveReportIntoReview({ reportId });
    expect(candidate).toMatchObject({ status: 403 });
    const result = await pool.query('select status from app_private.question_reports where id = $1', [reportId]);
    expect(result.rows[0].status).toBe("open");
  });

  it("reviews and resolves through the Neon application service, persisting a new version and audit history", async () => {
    const service = serviceFor(editorId);
    const reviewResponse = await service.moveReportIntoReview({ reportId });
    expect(reviewResponse).toMatchObject({ status: 200, body: { data: { status: "in-review" } } });

    const correctedResponse = await service.resolveReport({
      reportId,
      body: {
        decision: "corrected",
        adminComment: "Correction vérifiée.",
        correctedVersion: {
          version: 2,
          prompt: "Combien font 3 + 1 ?",
          explanation: "Trois plus un font quatre.",
          difficulty: 1,
          estimatedSeconds: 30,
          correctOptionId: optionIds[0],
          options: [
            { id: optionIds[0], text: "4" },
            { id: optionIds[1], text: "3" },
            { id: optionIds[2], text: "5" },
            { id: optionIds[3], text: "6" }
          ],
          sources: [{
            id: "new-source-id",
            type: "original-content",
            title: "Contenu original",
            issuer: "Équipe pédagogique",
            reference: "TEST-002",
            verifiedAt: "2026-12-09",
            licenseNote: "Création originale"
          }]
        }
      }
    });
    if (correctedResponse.status !== 200) {
      throw new Error("Neon editorial correction request did not succeed");
    }
    const corrected = correctedResponse.body.data as {
      report: { status: string; decision: string };
      question: { currentVersion: number; status: string; versions: unknown[] };
    };
    expect(corrected.report.status).toBe("resolved");
    expect(corrected.report.decision).toBe("corrected");
    expect(corrected.question.currentVersion).toBe(2);
    expect(corrected.question.status).toBe("update-needed");
    expect(corrected.question.versions).toHaveLength(2);

    const events = await pool.query(
      'select event_type from app_private.question_report_events where report_id = $1 order by created_at',
      [reportId]
    );
    expect(events.rows.map(row => row.event_type)).toEqual(["review_started", "resolved"]);
    const stored = await pool.query(
      'select current_version,status from app_private.questions where id = $1',
      [questionId]
    );
    expect(stored.rows[0]).toMatchObject({ current_version: 2, status: "update_needed" });
  });

  it("persists candidate sessions, exact issued versions and idempotent answer attempts", async () => {
    await pool.query(
      "update app_private.questions set status = 'published' where id = $1",
      [questionId]
    );
    const session = await pool.query(
      "insert into app_private.practice_sessions (candidate_id, track_id) values ($1, 'external-classic') returning id",
      [candidateId]
    );
    const sessionId = session.rows[0].id as string;
    const delivery = await pool.query(
      `insert into app_private.issued_questions
        (session_id, candidate_id, track_id, question_id, question_version)
       values ($1, $2, 'external-classic', $3, 1)
       returning id, delivery_token`,
      [sessionId, candidateId, questionId]
    );
    const deliveryId = delivery.rows[0].id as string;
    expect(delivery.rows[0].delivery_token).toBeTruthy();

    await pool.query(
      `insert into app_private.practice_attempts
        (issued_question_id, session_id, candidate_id, question_id, question_version,
         selected_option_id, is_correct, idempotency_key)
       values ($1, $2, $3, $4, 1, $5, false, $6)`,
      [deliveryId, sessionId, candidateId, questionId, optionIds[1],
       "20000000-0000-4000-8000-000000000009"]
    );
    await expect(pool.query(
      `insert into app_private.practice_attempts
        (issued_question_id, session_id, candidate_id, question_id, question_version,
         selected_option_id, is_correct, idempotency_key)
       values ($1, $2, $3, $4, 1, $5, false, $6)`,
      [deliveryId, sessionId, candidateId, questionId, optionIds[1],
       "20000000-0000-4000-8000-000000000010"]
    )).rejects.toMatchObject({ code: "23505" });

    const foreignSession = await pool.query(
      "insert into app_private.practice_sessions (candidate_id, track_id) values ($1, 'external-classic') returning id",
      [editorId]
    );
    await expect(pool.query(
      `insert into app_private.issued_questions
        (session_id, candidate_id, track_id, question_id, question_version)
       values ($1, $2, 'external-classic', $3, 1)`,
      [foreignSession.rows[0].id, candidateId, questionId]
    )).rejects.toMatchObject({ code: "23503" });

    const attempt = await pool.query(
      "select is_correct, selected_option_id from app_private.practice_attempts where issued_question_id = $1",
      [deliveryId]
    );
    expect(attempt.rows[0]).toMatchObject({ is_correct: false, selected_option_id: optionIds[1] });
  });

  it("runs the candidate QCM flow transactionally without leaking answer keys before submission", async () => {
    await pool.query(
      "update app_private.questions set status = 'published' where id = $1",
      [questionId]
    );
    await expect(candidateRepository.startSession(candidateId, "external-spv"))
      .rejects.toThrow("Requested QCM track does not match the candidate active preparation");
    await expect(candidateRepository.startSession(editorId, "external-classic"))
      .rejects.toThrow("Candidate must complete an active preparation before starting QCM practice");
    const session = await candidateRepository.startSession(candidateId, "external-classic");
    expect(session).toMatchObject({ track: "external-classic", status: "active" });

    const issued = await candidateRepository.issueNextQuestion(candidateId, session.id);
    expect(issued).not.toBeNull();
    if (!issued) throw new Error("Expected a published question to be issued");
    const resumedDelivery = await candidateRepository.issueNextQuestion(candidateId, session.id);
    expect(resumedDelivery?.deliveryToken).toBe(issued.deliveryToken);
    expect(resumedDelivery?.question.id).toBe(issued.question.id);
    expect(JSON.stringify(issued)).not.toContain("correctOptionId");
    expect(JSON.stringify(issued)).not.toContain("explanation");
    expect(issued.question.options).toHaveLength(4);

    // A second real candidate must not be able to enumerate, mutate or answer in the first candidate's session.
    const secondCandidateSession = await candidateRepository.startSession(secondCandidateId, "external-classic");
    expect(secondCandidateSession.id).not.toBe(session.id);
    await expect(candidateRepository.issueNextQuestion(secondCandidateId, session.id))
      .rejects.toThrow("Candidate practice session was not found");
    await expect(candidateRepository.closeSession(secondCandidateId, session.id, "completed"))
      .rejects.toThrow("Candidate practice session was not found");
    await expect(candidateRepository.submitAnswer({
      candidateId: secondCandidateId,
      sessionId: session.id,
      deliveryToken: issued.deliveryToken,
      selectedOptionId: optionIds[1],
      idempotencyKey: "20000000-0000-4000-8000-000000000032"
    })).rejects.toThrow("Candidate practice session was not found");
    await expect(candidateRepository.submitReport({
      candidateId: secondCandidateId,
      sessionId: session.id,
      deliveryToken: issued.deliveryToken,
      category: "incorrect-answer",
      description: "Cross-account report attempt."
    })).rejects.toThrow("Candidate practice session was not found");
    expect(await candidateRepository.listSessions(secondCandidateId, "external-classic"))
      .toEqual([expect.objectContaining({ id: secondCandidateSession.id })]);
    expect((await candidateRepository.getProgress(secondCandidateId, "external-classic", "2026-12-09")).totalAttempts)
      .toBe(0);

    const wrongOption = optionIds[1];
    const idempotencyKey = "20000000-0000-4000-8000-000000000030";
    const answer = await candidateRepository.submitAnswer({
      candidateId,
      sessionId: session.id,
      deliveryToken: issued.deliveryToken,
      selectedOptionId: wrongOption,
      idempotencyKey,
      errorCategory: "knowledge-gap"
    });
    expect(answer).toMatchObject({
      correct: false,
      selectedOptionId: wrongOption,
      correction: {
        correctOptionId: optionIds[0],
        explanation: "Trois plus un font quatre."
      }
    });

    const retry = await candidateRepository.submitAnswer({
      candidateId,
      sessionId: session.id,
      deliveryToken: issued.deliveryToken,
      selectedOptionId: wrongOption,
      idempotencyKey,
      errorCategory: "knowledge-gap"
    });
    expect(retry.attemptId).toBe(answer.attemptId);

    await expect(candidateRepository.submitAnswer({
      candidateId,
      sessionId: session.id,
      deliveryToken: issued.deliveryToken,
      selectedOptionId: optionIds[0],
      idempotencyKey,
      errorCategory: undefined
    })).rejects.toThrow("Idempotency key was already used with a different answer");

    await expect(candidateRepository.submitAnswer({
      candidateId,
      sessionId: session.id,
      deliveryToken: issued.deliveryToken,
      selectedOptionId: wrongOption,
      idempotencyKey: "20000000-0000-4000-8000-000000000031"
    })).rejects.toThrow("Question delivery has already been consumed");

    await expect(candidateRepository.issueNextQuestion(editorId, session.id))
      .rejects.toThrow("Candidate practice session was not found");

    const report = await candidateRepository.submitReport({
      candidateId,
      sessionId: session.id,
      deliveryToken: issued.deliveryToken,
      category: "incorrect-answer",
      description: "La correction semble erronée.",
      suggestedAnswer: "Vérifier la formulation."
    });
    expect(report).toMatchObject({
      questionId,
      questionVersion: 2,
      category: "incorrect-answer",
      status: "open"
    });
    await expect(candidateRepository.submitReport({
      candidateId,
      sessionId: session.id,
      deliveryToken: issued.deliveryToken,
      category: "incorrect-answer",
      description: "Deuxième signalement."
    })).rejects.toThrow("A report already exists for this question delivery");

    const ownReports = await candidateRepository.listOwnReports(candidateId);
    expect(ownReports).toEqual(expect.arrayContaining([expect.objectContaining({ id: report.id, questionVersion: 2, promptSnapshot: "Combien font 3 + 1 ?", status: "open" })]));
    expect(await candidateRepository.listOwnReports(secondCandidateId)).toEqual([]);

    const sessions = await candidateRepository.listSessions(candidateId, "external-classic");
    expect(sessions.some(item => item.id === session.id && item.status === "active")).toBe(true);
    expect(sessions.reduce((total, item) => total + item.totalAttempts, 0)).toBe(2);
    const editorSessions = await candidateRepository.listSessions(editorId, "external-classic");
    expect(editorSessions.some(item => item.id === session.id)).toBe(false);
    await expect(candidateRepository.closeSession(editorId, session.id, "completed"))
      .rejects.toThrow("Candidate practice session was not found");

    const progress = await candidateRepository.getProgress(candidateId, "external-classic", new Date().toISOString().slice(0, 10));
    expect(progress.totalAttempts).toBe(2);
    expect(progress.correctAttempts).toBe(0);
    expect(progress.chapterAssessments.length).toBeGreaterThan(0);
    expect(progress.history).toHaveLength(2);

    const completed = await candidateRepository.closeSession(candidateId, session.id, "completed");
    expect(completed.status).toBe("completed");
    const idempotentClose = await candidateRepository.closeSession(candidateId, session.id, "completed");
    expect(idempotentClose.status).toBe("completed");
  });


});

void integration;
