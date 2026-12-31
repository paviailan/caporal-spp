import type {Pool,PoolClient} from "pg";
import {createMockRevisedDraft,parseMockRevisionAction} from "../planning/full-mock-authoring";
import {authorizeEditorialAction,type EditorialAction} from "../planning/editorial-authorization";
import {validateFullMockDraft,type FullMockDraft} from "../planning/full-mock-subject";
import {assertMockReviewAllowed,buildMockReviewState,MockReviewError,parseMockReviewAction,type MockReviewEntry} from "../planning/full-mock-review";

async function authorize(c:PoolClient,id:string,action:EditorialAction){
 return authorizeEditorialAction({repository:{async getRolesForUser(userId){
  const r=await c.query("select role from app_private.user_roles where user_id=$1::uuid and revoked_at is null order by role for share",[userId]);
  return r.rows.map((row:{role:string})=>row.role);
 }},authenticatedUserId:id,action});
}
function mapEntries(raw:unknown):MockReviewEntry[]{
 if(!Array.isArray(raw))throw new Error("Invalid stored mock decisions");
 return raw.map(e=>{
  if((e.stage!=="source"&&e.stage!=="pedagogical")||(e.decision!=="approved"&&e.decision!=="rejected")||(e.comment!==null&&typeof e.comment!=="string"))throw new Error("Invalid stored mock decision");
  return {stage:e.stage,decision:e.decision,comment:e.comment,recordedAt:new Date(e.recordedAt).toISOString()};
 });
}
const reviewRows="select coalesce(jsonb_agg(jsonb_build_object('stage',r.stage,'decision',r.decision,'comment',r.comment,'recordedAt',r.recorded_at) order by r.recorded_at,r.stage),'[]'::jsonb) from app_private.full_mock_subject_reviews r";
async function transaction<T>(pool:Pool,operation:(c:PoolClient)=>Promise<T>):Promise<T>{
 const c=await pool.connect();
 try{await c.query("begin");const result=await operation(c);await c.query("commit");return result}
 catch(e){try{await c.query("rollback")}catch{/* original error */}throw e}finally{c.release()}
}
export function createNeonMockEditorialRepository(pool:Pool){
 return {
  read:(actor:string)=>transaction(pool,async c=>{
   const access=await authorize(c,actor,"mock-subjects.read");
   const canReview=access.roles.some(r=>r==="editor"||r==="admin");
   const result=await c.query(`select d.content,d.authored_by,d.version,d.subject_id,
     not exists(select from app_private.full_mock_subject_drafts newer where newer.subject_id=d.subject_id and newer.version>d.version) as latest,
     (${reviewRows} where r.subject_id=d.subject_id and r.version=d.version) as entries
     from app_private.full_mock_subject_drafts d order by d.subject_id,d.version desc limit 50`);
   return {canAuthor:canReview,drafts:result.rows.map(r=>validateFullMockDraft(r.content as FullMockDraft)),reviewStates:result.rows.map(r=>buildMockReviewState({
      subjectId:r.subject_id,version:r.version,latest:r.latest,isOwnVersion:r.authored_by===actor,canReview,entries:mapEntries(r.entries)
   }))};
  }),
  revise:(actor:string,body:unknown)=>transaction(pool,async c=>{
   await authorize(c,actor,"mock-subjects.author");
   const action=parseMockRevisionAction(body);
   await c.query("select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||$1::text,0))",[action.subjectId]);
   const version=await c.query("select version,authored_by,content,to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD') as authored_at from app_private.full_mock_subject_drafts where subject_id=$1 order by version desc limit 1 for share",[action.subjectId]);
   const row=version.rows[0];if(!row)throw new MockReviewError(404,"Sujet introuvable.");
   if(row.version!==action.baseVersion)throw new MockReviewError(409,"Version de base obsolète. Actualise.");
   const draft=createMockRevisedDraft(validateFullMockDraft(row.content),action.content,row.authored_at);
   await c.query("insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by) values($1,$2,$3,$4::jsonb,$5::uuid)",[draft.id,draft.version,draft.track,JSON.stringify(draft),actor]);
   return {draft,reviewState:buildMockReviewState({subjectId:draft.id,version:draft.version,latest:true,isOwnVersion:true,canReview:true,entries:[]})};
  }),
  review:(actor:string,body:unknown)=>transaction(pool,async c=>{
   await authorize(c,actor,"mock-subjects.review");
   const action=parseMockReviewAction(body);
   await c.query("select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||$1::text,0))",[action.subjectId]);
   const version=await c.query("select version,authored_by,content from app_private.full_mock_subject_drafts where subject_id=$1 order by version desc limit 1 for share",[action.subjectId]);
   const row=version.rows[0];if(!row)throw new MockReviewError(404,"Sujet introuvable.");
   if(row.version!==action.version)throw new MockReviewError(409,"Version obsolète. Actualise.");
   validateFullMockDraft(row.content);
   const events=await c.query(`select (${reviewRows} where r.subject_id=$1 and r.version=$2) as entries`,[action.subjectId,action.version]);
   const entries=mapEntries(events.rows[0].entries);
   assertMockReviewAllowed(buildMockReviewState({subjectId:action.subjectId,version:action.version,latest:true,
    isOwnVersion:row.authored_by===actor,canReview:true,entries}),action);
   const result=await c.query(`insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id,comment)
      values($1,$2,$3,$4,$5::uuid,$6) returning stage,decision,comment,recorded_at as "recordedAt"`,
      [action.subjectId,action.version,action.stage,action.decision,actor,action.comment]);
   return buildMockReviewState({subjectId:action.subjectId,version:action.version,latest:true,isOwnVersion:false,canReview:true,entries:[...entries,...mapEntries(result.rows)]});
  })
 };
}
