import { getTrackPedagogicalCatalog } from "./catalog";
import type { ExamTrack } from "./types";

export type ObjectiveQuestionCounts = {track:ExamTrack;objectiveId:string;published:number;inReview:number};

/** Objective coverage (not number of questions) distinguishes available
 * candidate content from work waiting for validation. Unknown/mismatched
 * objectives and withdrawn content do not inflate coverage. */
export function buildEditorialCoverage(tracks:readonly ExamTrack[], counts:readonly ObjectiveQuestionCounts[]) {
  const byKey=new Map(counts.map(row=>[`${row.track}:${row.objectiveId}`,row]));
  return tracks.map(track=>{
    const catalog=getTrackPedagogicalCatalog(track);
    const domains=catalog.domains.map(domain=>{
      const chapters=domain.chapters.map(chapter=>{
        const objectives=chapter.learningObjectiveIds.map((id,index)=>{
          const row=byKey.get(`${track}:${id}`);
          return {id,title:chapter.learningObjectives[index],published:row?.published??0,inReview:row?.inReview??0};
        });
        return {id:chapter.id,title:chapter.title,objectives};
      });
      const objectives=chapters.flatMap(c=>c.objectives);
      return {id:domain.id,title:domain.officialLabel,chapters, total:objectives.length,
        published:objectives.filter(o=>o.published>0).length,
        pendingOnly:objectives.filter(o=>o.published===0&&o.inReview>0).length,
        missing:objectives.filter(o=>o.published===0&&o.inReview===0).length};
    });
    return {track,domains,total:domains.reduce((sum,d)=>sum+d.total,0),published:domains.reduce((sum,d)=>sum+d.published,0),
      pendingOnly:domains.reduce((sum,d)=>sum+d.pendingOnly,0),missing:domains.reduce((sum,d)=>sum+d.missing,0)};
  });
}
