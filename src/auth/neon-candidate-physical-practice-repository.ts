import type { NeonCandidatePool } from "./neon-candidate-practice-repository";
import { PHYSICAL_FORMAT,validatePhysicalMeasure,type PhysicalMeasure,type PhysicalMeasureInput,type PhysicalWorkspace } from "../planning/physical-practice";
import type { ExamTrack } from "../planning/types";
export class PhysicalPracticeError extends Error{constructor(public status:400|404|409,message:string){super(message)}}
export type PhysicalAction={action:"set-enabled";preparationId:string;expectedVersion:number;enabled:boolean}
  |{action:"record";preparationId:string;measure:PhysicalMeasureInput};
type Row=Record<string,unknown>;
function track(value:unknown):ExamTrack{if(value!=="external-classic"&&value!=="external-spv")throw new Error("Invalid track");return value}
function measure(r:Row):PhysicalMeasure {
  return {...validatePhysicalMeasure({kind:r.kind,performedOn:r.performed_on,valueA:Number(r.value_a),valueB:Number(r.value_b)}),id:String(r.id),recordedAt:new Date(r.recorded_at as string|Date).toISOString()};
}
export function createNeonCandidatePhysicalPracticeRepository(pool:NeonCandidatePool){
  return {async workspace(candidateId:string,action?:PhysicalAction):Promise<PhysicalWorkspace>{
    const c=await pool.connect();
    try{
      await c.query("begin");
      const owner=await c.query('select id from auth."user" where id=$1::uuid for update',[candidateId]);
      if(!owner.rows[0])throw new PhysicalPracticeError(404,"Compte introuvable.");
      const p=await c.query("select id,track,version,physical_preparation_enabled from app_private.candidate_preparations where candidate_id=$1::uuid and status='active' for update",[candidateId]);
      const row=p.rows[0];if(!row)throw new PhysicalPracticeError(409,"Configure d'abord ta préparation.");
      const preparationId=String(row.id),t=track(row.track),scope=[candidateId,preparationId,t];
      let enabled=row.physical_preparation_enabled===true,version=Number(row.version);
      const today=String((await c.query("select to_char(clock_timestamp() at time zone 'Europe/Paris','YYYY-MM-DD') as today")).rows[0].today);
      if(action&&action.preparationId!==preparationId)throw new PhysicalPracticeError(404,"Préparation introuvable ou remplacée.");
      if(action?.action==="set-enabled"){
        if(action.expectedVersion!==version)throw new PhysicalPracticeError(409,"Tes réglages ont changé. Actualise avant de continuer.");
        if(action.enabled!==enabled){
          const changed=await c.query(`update app_private.candidate_preparations set physical_preparation_enabled=$4,version=version+1,updated_at=clock_timestamp()
            where candidate_id=$1::uuid and id=$2::uuid and track=$3 and status='active' and version=$5 returning version`,
            [...scope,action.enabled,version]);
          if(!changed.rows[0])throw new PhysicalPracticeError(409,"Tes réglages ont changé. Actualise.");
          enabled=action.enabled;version=Number(changed.rows[0].version);
        }
      }else if(action?.action==="record"){
        if(!enabled)throw new PhysicalPracticeError(409,"Active d'abord le suivi physique.");
        const m=validatePhysicalMeasure(action.measure);
        if(m.performedOn>today)throw new PhysicalPracticeError(400,"La date de mesure ne peut pas être future.");
        // Exact duplicates on the same day are idempotent, including retries.
        await c.query(`insert into app_private.candidate_physical_measurements
          (candidate_id,preparation_id,track_id,kind,performed_on,value_a,value_b) values ($1::uuid,$2::uuid,$3,$4,$5::date,$6,$7)
          on conflict (candidate_id,preparation_id,track_id,kind,performed_on,value_a,value_b) do nothing`,[...scope,m.kind,m.performedOn,m.valueA,m.valueB]);
      }
      let latest:PhysicalMeasure[]=[],recent:PhysicalMeasure[]=[];
      if(enabled){
        const fields="id,kind,performed_on::text as performed_on,value_a,value_b,recorded_at";
        const where="from app_private.candidate_physical_measurements where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3";
        const r=await c.query(`select ${fields} ${where} order by performed_on desc,recorded_at desc,id desc limit 30`,scope);
        const l=await c.query(`select distinct on (kind) ${fields} ${where} order by kind,performed_on desc,recorded_at desc,id desc`,scope);
        recent=r.rows.map(measure);latest=l.rows.map(measure);
      }
      await c.query("commit");
      return {preparationId,track:t,enabled,version,today,format:PHYSICAL_FORMAT,latest,recent};
    }catch(error){try{await c.query("rollback")}catch{/* original error */}throw error}finally{c.release()}
  }};
}
