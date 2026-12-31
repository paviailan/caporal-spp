import type {Pool,PoolClient} from "pg";
import {assertMockPublicationAllowed,buildMockPublicationState,parseMockPublicationAction} from "../planning/full-mock-publication";
import {editableMockContent,parseMockEditableContent,createMockRevisedDraft,parseMockRevisionAction} from "../planning/full-mock-authoring";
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
  if((e.stage!=="source"&&e.stage!=="pedagogical"&&e.stage!=="expert")||(e.decision!=="approved"&&e.decision!=="rejected")||(e.comment!==null&&typeof e.comment!=="string"))throw new Error("Invalid stored mock decision");
  return {stage:e.stage,decision:e.decision,comment:e.comment,recordedAt:new Date(e.recordedAt).toISOString()};
 });
}
function publicationRow(row:Record<string,unknown>){
 return buildMockPublicationState({subjectId:String(row.subject_id),version:Number(row.version),publishedAt:row.published_at?new Date(row.published_at as string|Date).toISOString():null,
 latestPublished:row.latest_published===true,withdrawnAt:row.withdrawn_at?new Date(row.withdrawn_at as string|Date).toISOString():null,reason:row.reason?String(row.reason):null});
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
     (${reviewRows} where r.subject_id=d.subject_id and r.version=d.version) as entries,
     p.published_at,w.withdrawn_at,w.reason,
     p.published_at is not null and not exists(select from app_private.full_mock_subject_publications newer where newer.subject_id=d.subject_id and newer.version>d.version) as latest_published
     from app_private.full_mock_subject_drafts d
     left join app_private.full_mock_subject_publications p on p.subject_id=d.subject_id and p.version=d.version
     left join app_private.full_mock_subject_withdrawals w on w.subject_id=d.subject_id and w.version=d.version
     order by d.subject_id,d.version desc limit 50`);
   return {canAuthor:canReview,canManagePublication:access.roles.includes("admin"),publicationStates:result.rows.map(publicationRow),drafts:result.rows.map(r=>validateFullMockDraft(r.content as FullMockDraft)),reviewStates:result.rows.map(r=>buildMockReviewState({
      subjectId:r.subject_id,version:r.version,track:((r.content as FullMockDraft).track),latest:r.latest,isOwnVersion:r.authored_by===actor,canReview,canExpert:access.roles.includes("expert_validator"),entries:mapEntries(r.entries)
   }))};
  }),
  publication:(actor:string,body:unknown)=>transaction(pool,async c=>{
   await authorize(c,actor,"mock-subjects.publish");
   const action=parseMockPublicationAction(body);
   await c.query("select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||$1::text,0))",[action.subjectId]);
   const published=await c.query(`select p.subject_id,p.version,p.published_at,w.withdrawn_at,w.reason
     from app_private.full_mock_subject_publications p left join app_private.full_mock_subject_withdrawals w on w.subject_id=p.subject_id and w.version=p.version
     where p.subject_id=$1 order by p.version desc limit 1 for share of p`,[action.subjectId]);
   const latestPublished=published.rows[0];
   if(action.action==="withdraw"){
    if(!latestPublished)throw new MockReviewError(404,"Aucune publication à retirer.");
    if(latestPublished.version!==action.version||latestPublished.withdrawn_at)throw new MockReviewError(409,"Cette publication n’est plus active. Actualise.");
    const r=await c.query("insert into app_private.full_mock_subject_withdrawals(subject_id,version,withdrawn_by,reason) values($1,$2,$3::uuid,$4) returning withdrawn_at,reason",[action.subjectId,action.version,actor,action.reason]);
    return publicationRow({...latestPublished,...r.rows[0],latest_published:true});
   }
   const version=await c.query("select version,authored_by,content from app_private.full_mock_subject_drafts where subject_id=$1 order by version desc limit 1 for share",[action.subjectId]);
   const row=version.rows[0];if(!row)throw new MockReviewError(404,"Sujet introuvable.");
   if(row.version!==action.version)throw new MockReviewError(409,"Version obsolète. Actualise.");
   const draft=validateFullMockDraft(row.content);
   parseMockEditableContent(editableMockContent(draft));
   const events=await c.query(`select (${reviewRows} where r.subject_id=$1 and r.version=$2) as entries`,[action.subjectId,action.version]);
   const review=buildMockReviewState({subjectId:action.subjectId,version:action.version,track:draft.track,latest:true,isOwnVersion:row.authored_by===actor,canReview:false,entries:mapEntries(events.rows[0].entries)});
   const current=latestPublished?.version===action.version?publicationRow({...latestPublished,latest_published:true}):buildMockPublicationState({subjectId:action.subjectId,version:action.version,publishedAt:null,latestPublished:false,withdrawnAt:null,reason:null});
   assertMockPublicationAllowed(review,current);
   const result=await c.query("insert into app_private.full_mock_subject_publications(subject_id,version,track,published_by) values($1,$2,$3,$4::uuid) returning subject_id,version,published_at",[draft.id,draft.version,draft.track,actor]);
   return publicationRow({...result.rows[0],latest_published:true});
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
   return {draft,reviewState:buildMockReviewState({subjectId:draft.id,version:draft.version,track:draft.track,latest:true,isOwnVersion:true,canReview:true,entries:[]})};
  }),
  review:(actor:string,body:unknown)=>transaction(pool,async c=>{
   const expert=body!==null&&typeof body==="object"&&!Array.isArray(body)&&Object.hasOwn(body,"stage")&&(body as {stage:unknown}).stage==="expert";
   const access=await authorize(c,actor,expert?"mock-subjects.review-expert":"mock-subjects.review");
   const action=parseMockReviewAction(body);
   await c.query("select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||$1::text,0))",[action.subjectId]);
   const version=await c.query("select version,authored_by,content from app_private.full_mock_subject_drafts where subject_id=$1 order by version desc limit 1 for share",[action.subjectId]);
   const row=version.rows[0];if(!row)throw new MockReviewError(404,"Sujet introuvable.");
   if(row.version!==action.version)throw new MockReviewError(409,"Version obsolète. Actualise.");
   const draft=validateFullMockDraft(row.content);
   const events=await c.query(`select (${reviewRows} where r.subject_id=$1 and r.version=$2) as entries`,[action.subjectId,action.version]);
   const entries=mapEntries(events.rows[0].entries);
   assertMockReviewAllowed(buildMockReviewState({subjectId:action.subjectId,version:action.version,track:draft.track,latest:true,
    isOwnVersion:row.authored_by===actor,canReview:access.roles.some(r=>r==="editor"||r==="admin"),canExpert:access.roles.includes("expert_validator"),entries}),action);
   const result=await c.query(`insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id,comment)
      values($1,$2,$3,$4,$5::uuid,$6) returning stage,decision,comment,recorded_at as "recordedAt"`,
      [action.subjectId,action.version,action.stage,action.decision,actor,action.comment]);
   return buildMockReviewState({subjectId:action.subjectId,version:action.version,track:draft.track,latest:true,isOwnVersion:false,canReview:access.roles.some(r=>r==="editor"||r==="admin"),canExpert:access.roles.includes("expert_validator"),entries:[...entries,...mapEntries(result.rows)]});
  })
 };
}
