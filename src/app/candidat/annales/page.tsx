import {CandidateAnnales} from "./candidate-annales";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{part?:string|string[]}>}){
 const {part}=await searchParams;
 return <CandidateAnnales preferredPart={typeof part==="string"&&["reading","maths","spv"].includes(part)?part:undefined}/>;
}
