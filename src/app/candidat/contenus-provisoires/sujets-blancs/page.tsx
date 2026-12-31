import {CandidateFullMock} from "../../sujets-blancs/candidate-full-mock";
import {isFullMockPartId} from "@/planning/full-mock-format";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{part?:string|string[]}>}){
 const {part}=await searchParams;
 return <CandidateFullMock provisional preferredPart={isFullMockPartId(part)?part:undefined}/>;
}
