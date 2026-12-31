import {readingLessonDrafts} from "../src/content/reading-lesson-drafts";
import {mathsLessonDrafts} from "../src/content/maths-lesson-drafts";
import {spvAdminFireLessonDrafts} from "../src/content/spv-admin-fire-lesson-drafts";
import {spvSapLessonDrafts} from "../src/content/spv-sap-lesson-drafts";
import {spvDivTopLessonDrafts} from "../src/content/spv-div-top-lesson-drafts";
import {validateLessonDraft} from "../src/planning/lessons";

// Emits SQL only, no connection or automatic publication. Only new draft versions.
const literal=(s:string)=>"'"+s.replaceAll("'","''")+"'";
const sql=[...readingLessonDrafts,...mathsLessonDrafts,...spvAdminFireLessonDrafts,...spvSapLessonDrafts,...spvDivTopLessonDrafts].map(value=>{
 const d=validateLessonDraft(value);
 return `insert into app_private.lesson_versions(track_id,domain_id,chapter_id,version,content,status)
 values (${literal(d.track)},${literal(d.domainId)},${literal(d.chapterId)},${d.version},${literal(JSON.stringify(d.content))}::jsonb,'draft')
 on conflict (track_id,domain_id,chapter_id,version) do nothing returning id,track_id,chapter_id,status`;
});
process.stdout.write(JSON.stringify(sql)+"\n");
