import {CandidateFullMock} from "./candidate-full-mock";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{part?:string|string[]}>}){
 const {part}=await searchParams;
 return <CandidateFullMock preferredPart={part==="text-document-qcm"||part==="maths-qcm"?part:undefined}/>;
}
