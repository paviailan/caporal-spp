import type {ExamTrack} from "./types";
export type FullMockPartId="text-document-qcm"|"maths-qcm"|"spv-competencies-qcm";
export function isFullMockPartId(value:unknown):value is FullMockPartId{
 return value==="text-document-qcm"||value==="maths-qcm"||value==="spv-competencies-qcm";
}
export function fullMockSpecialty(track:ExamTrack):FullMockPartId{return track==="external-spv"?"spv-competencies-qcm":"maths-qcm"}
export function fullMockPartAllowed(track:ExamTrack,id:FullMockPartId):boolean{return id==="text-document-qcm"||id===fullMockSpecialty(track)}
export function fullMockQuestionRange(id:FullMockPartId):readonly [number,number]{
 return id==="text-document-qcm"?[25,30]:id==="maths-qcm"?[20,24]:[45,55];
}
export function fullMockQuestionPrefix(id:FullMockPartId):"R"|"M"|"S"{return id==="text-document-qcm"?"R":id==="maths-qcm"?"M":"S"}
export function fullMockPartLabel(id:FullMockPartId):string{return id==="text-document-qcm"?"Compréhension documentaire":id==="maths-qcm"?"Mathématiques":"Activités et compétences de l’équipier SPV"}
