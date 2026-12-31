import type { Pool } from "pg";
import {validateFullMockDraft,type FullMockDraft} from "../planning/full-mock-subject";
import type { ServerAuthProvider } from "../planning/server-auth";
import { createServerAuthContext } from "../planning/server-auth";
import { authorizeEditorialAction, type EditorialRole } from "../planning/editorial-authorization";
import { buildEditorialCoverage, type ObjectiveQuestionCounts } from "../planning/editorial-coverage";
import { getTrackPedagogicalCatalog } from "../planning/catalog";
import { createNeonEditorialReportRepository } from "./neon-editorial-report-repository";
import type { EditorialQcmServiceResponse } from "../planning/editorial-qcm-service";

const ROLES: readonly EditorialRole[] = ["candidate", "editor", "expert_validator", "admin"];
const STATUSES = ["draft", "source-check", "pedagogical-review", "expert-validation", "published", "update-needed", "suspended", "archived"] as const;
const TRACKS = ["external-classic", "external-spv"] as const;

type EditorialErrorStatus = 400 | 401 | 403 | 404 | 409 | 500;
function response(status: 200, code: string, message: string, data: unknown): EditorialQcmServiceResponse;
function response(status: EditorialErrorStatus, code: string, message: string): EditorialQcmServiceResponse;
function response(status: 200 | EditorialErrorStatus, code: string, message: string, data?: unknown): EditorialQcmServiceResponse {
  if (status === 200) return { status: 200, body: { data } };
  return { status, body: { error: { code, message } } };
}

async function withActor<T>(authProvider: ServerAuthProvider, operation: (userId: string) => Promise<T>): Promise<EditorialQcmServiceResponse> {
  try {
    const context = await createServerAuthContext(authProvider);
    if (!context) return response(401, "unauthenticated", "Connectez-vous avec un compte autorisé.");
    return response(200, "", "", await operation(context.userId));
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/forbidden|insufficient|access denied|authorized editorial role/i.test(message)) {
      return response(403, "forbidden", "Votre compte ne dispose pas des droits éditoriaux nécessaires.");
    }
    if (/not found|was not found/i.test(message)) return response(404, "not_found", "Cette question est introuvable.");
    if (/unsupported|must be|between|invalid|requires/i.test(message)) return response(400, "invalid_request", message);
    return response(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
  }
}

function normalizeRoles(values: readonly string[]): EditorialRole[] {
  return values.filter((value): value is EditorialRole => ROLES.includes(value as EditorialRole));
}

export function createNeonEditorialAdminService(pool: Pool, authProvider: ServerAuthProvider) {
  const repository = createNeonEditorialReportRepository(pool);
  return {
  readMockSubjectDrafts(): Promise<EditorialQcmServiceResponse> {
    return withActor(authProvider, async userId => {
      const client=await pool.connect();
      try{
        await client.query("begin");
        await authorizeEditorialAction({repository:{async getRolesForUser(id){
          const result=await client.query("select role from app_private.user_roles where user_id=$1::uuid and revoked_at is null order by role for share",[id]);
          return result.rows.map((r:{role:string})=>r.role);
        }},authenticatedUserId:userId,action:"mock-subjects.read"});
        const result=await client.query("select content from app_private.full_mock_subject_drafts order by subject_id,version desc limit 50");
        const drafts=result.rows.map((r:{content:FullMockDraft})=>validateFullMockDraft(r.content));
        await client.query("commit");
        return {drafts};
      }catch(e){try{await client.query("rollback")}catch{/* original error */}throw e;}finally{client.release();}
    });
  },
  getAccess(): Promise<EditorialQcmServiceResponse> {
    return withActor(authProvider, userId => repository.withEditorialTransaction(async transaction => {
      const roles = normalizeRoles(await transaction.getRolesForUser(userId));
      return { roles, canRead: roles.some(role => role !== "candidate") };
    }));
  },

  listQuestions(input: { status?: unknown; track?: unknown; domainId?:unknown; chapterId?:unknown; objectiveId?:unknown; order?:unknown; unpublishedOnly?:unknown; limit?: unknown; offset?: unknown }): Promise<EditorialQcmServiceResponse> {
    return withActor(authProvider, async userId => {
      const status = input.status === undefined || input.status === "" ? undefined : String(input.status);
      const track = input.track === undefined || input.track === "" ? undefined : String(input.track);
      if (status !== undefined && !STATUSES.includes(status as typeof STATUSES[number])) throw new Error("status is unsupported");
      if (track !== undefined && !TRACKS.includes(track as typeof TRACKS[number])) throw new Error("track is unsupported");
      const filterId=(value:unknown,name:string)=>{
        if(value===undefined||value==="")return undefined;
        if(typeof value!=="string"||value.length>100||value.trim()!==value)throw new Error(name+" is invalid");
        return value;
      };
      const domainId=filterId(input.domainId,"domainId");
      const chapterId=filterId(input.chapterId,"chapterId");
      const objectiveId=filterId(input.objectiveId,"objectiveId");
      const selectedTracks=track?[track as typeof TRACKS[number]]:TRACKS;
      const matchingPath=selectedTracks.some(item=>getTrackPedagogicalCatalog(item).domains.some(domain=>
        (!domainId||domain.id===domainId)&&domain.chapters.some(chapter=>
          (!chapterId||chapter.id===chapterId)&&(!objectiveId||chapter.learningObjectiveIds.includes(objectiveId)))));
      if(!matchingPath)throw new Error("Catalogue filter combination is invalid");
      const order=input.order===undefined||input.order===""?"coverage":input.order;
      if(order!=="coverage"&&order!=="recent")throw new Error("order is unsupported");
      const unpublishedOnly=input.unpublishedOnly===undefined||input.unpublishedOnly===""||input.unpublishedOnly==="false"?false:
        input.unpublishedOnly==="true"?true:null;
      if(unpublishedOnly===null)throw new Error("unpublishedOnly is invalid");
      const limit = input.limit === undefined ? 20 : Number(input.limit);
      const offset = input.offset === undefined ? 0 : Number(input.offset);
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error("limit must be between 1 and 50");
      if (!Number.isInteger(offset) || offset < 0 || offset > 10000) throw new Error("offset must be between 0 and 10000");

      const client = await pool.connect();
      try {
        await client.query("begin isolation level repeatable read");
        await authorizeEditorialAction({
          repository: { async getRolesForUser(id) {
            const result = await client.query(
              `select role from app_private.user_roles
                where user_id = $1::uuid and revoked_at is null
                order by role asc for share`,
              [id]
            );
            return result.rows.map((row: { role: string }) => row.role);
          } },
          authenticatedUserId: userId,
          action: "questions.read"
        });
        const values=[status?status.replaceAll("-","_"):null,track??null,domainId??null,chapterId??null,objectiveId??null,unpublishedOnly];
        // Join only the actual current version. No option, answer, explanation or
        // source rows are selected in the queue. A gap is evaluated from the
        // whole bank, not the status-filtered queue.
        const hasPublished=`exists (select 1 from app_private.questions p
            join app_private.question_versions pv on pv.question_id=p.id and pv.version=p.current_version
            where p.track_id=q.track_id and p.domain_id=q.domain_id and p.chapter_id=q.chapter_id
              and p.learning_objective_id=q.learning_objective_id and p.status='published')`;
        const fromWhere=`from app_private.questions q
          join app_private.question_versions v on v.question_id=q.id and v.version=q.current_version
          where ($1::text is null or q.status=$1)
            and ($2::text is null or q.track_id=$2)
            and ($3::text is null or q.domain_id=$3)
            and ($4::text is null or q.chapter_id=$4)
            and ($5::text is null or q.learning_objective_id=$5)
            and (not $6::boolean or not ${hasPublished})`;
        const [items,count,coverageCounts]=await Promise.all([
          client.query(
            `select q.id,q.track_id,q.domain_id,q.chapter_id,q.learning_objective_id,q.status,q.current_version,q.updated_at,
                left(v.prompt,180) as prompt_preview, char_length(v.prompt)>180 as prompt_truncated,
                not ${hasPublished} as objective_unpublished
              ${fromWhere}
              order by case when $7::text='coverage' and q.status in ('draft','source_check','pedagogical_review','expert_validation')
                and not ${hasPublished} then 0 else 1 end,
                q.updated_at desc,q.id desc limit $8 offset $9`,
            [...values,order,limit,offset]
          ),
          client.query(`select count(*)::int as total ${fromWhere}`,values),
          client.query(
            `select q.track_id,q.learning_objective_id,
                count(*) filter (where q.status='published')::int as published,
                count(*) filter (where q.status in ('draft','source_check','pedagogical_review','expert_validation'))::int as in_review
              from app_private.questions q
              join app_private.question_versions v on v.question_id=q.id and v.version=q.current_version
              where ($1::text is null or q.track_id=$1)
              group by q.track_id,q.learning_objective_id`,
            [track ?? null]
          )
        ]);
        const coverage = buildEditorialCoverage(selectedTracks,
          coverageCounts.rows.map((row:Record<string,unknown>):ObjectiveQuestionCounts=>({
            track:String(row.track_id) as typeof TRACKS[number],objectiveId:String(row.learning_objective_id),
            published:Number(row.published),inReview:Number(row.in_review)
          })));
        await client.query("commit");
        return {
          items: items.rows.map((row:Record<string,unknown>)=>{
            const itemTrack=String(row.track_id) as typeof TRACKS[number];
            const domain=getTrackPedagogicalCatalog(itemTrack).domains.find(d=>d.id===row.domain_id);
            const chapter=domain?.chapters.find(c=>c.id===row.chapter_id);
            const objectiveIndex=chapter?.learningObjectiveIds.indexOf(String(row.learning_objective_id))??-1;
            return {
              id:String(row.id),track:itemTrack,domainId:String(row.domain_id),chapterId:String(row.chapter_id),
              objectiveId:String(row.learning_objective_id),domainLabel:domain?.officialLabel??String(row.domain_id),
              chapterLabel:chapter?.title??String(row.chapter_id),
              objectiveLabel:(objectiveIndex>=0?chapter?.learningObjectives[objectiveIndex]:undefined)??String(row.learning_objective_id),
              promptPreview:String(row.prompt_preview)+(row.prompt_truncated===true?"…":""),
              objectiveUnpublished:row.objective_unpublished===true,
              status:String(row.status).replaceAll("_","-"),currentVersion:Number(row.current_version),
              updatedAt:row.updated_at instanceof Date?row.updated_at.toISOString():new Date(String(row.updated_at)).toISOString()
            };
          }),
          total: Number(count.rows[0]?.total ?? 0),
          coverage,
          limit,
          offset
        };
      } catch (error) {
        try { await client.query("rollback"); } catch { /* preserve original error */ }
        throw error;
      } finally {
        client.release();
      }
    });
  },

  getQuestion(questionId: unknown): Promise<EditorialQcmServiceResponse> {
    return withActor(authProvider, async userId => {
      if (typeof questionId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(questionId)) {
        throw new Error("questionId is invalid");
      }
      return repository.withEditorialTransaction(async transaction => {
        await authorizeEditorialAction({
          repository: transaction,
          authenticatedUserId: userId,
          action: "question-reports.read"
        });
        const question = await transaction.getQuestion(questionId);
        if (!question) throw new Error("Question was not found");
        const catalog = getTrackPedagogicalCatalog(question.track);
        const domain = catalog.domains.find(item => item.id === question.domainId);
        const chapter = domain?.chapters.find(item => item.id === question.chapterId);
        if (!domain || !chapter) throw new Error("Question catalogue reference was not found");
        return { question, domainLabel: domain.officialLabel, chapterLabel: chapter.title, requiresExpertValidation: domain.requiresExpertValidation };
      });
    });
  }
  };
}

