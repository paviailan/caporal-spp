import type {MockOptionId} from "./full-mock-subject";
import type {FullMockSessionView} from "./full-mock-session";

export interface FullMockClockAnchor{receivedAt:number;seconds:number}
export function displayedMockRemaining(anchor:FullMockClockAnchor,monotonicNow:number):number{
 const elapsed=Math.max(0,Math.floor((monotonicNow-anchor.receivedAt)/1000));
 return Math.max(0,Math.min(3600,anchor.seconds-elapsed));
}
export function formatMockRemaining(seconds:number):string{
 const value=Math.max(0,Math.floor(seconds));
 return Math.floor(value/60)+":"+String(value%60).padStart(2,"0");
}
export function toggledMockChoice(selected:readonly MockOptionId[],option:MockOptionId):MockOptionId[]{
 const next=selected.includes(option)?selected.filter(v=>v!==option):[...selected,option];
 return (["A","B","C","D"] as const).filter(o=>next.includes(o));
}
export function mockPlayerProgress(session:FullMockSessionView){
 const answered=session.part.questions.filter(q=>(session.answers[q.id]?.length??0)>0).length;
 const firstBlank=session.part.questions.findIndex(q=>!(session.answers[q.id]?.length));
 return {answered,unanswered:session.part.questions.length-answered,firstUnanswered:firstBlank===-1?0:firstBlank};
}
