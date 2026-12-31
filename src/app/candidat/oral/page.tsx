import {CandidateOralPractice} from "./candidate-oral-practice";
import {isOralTopicId} from "@/planning/oral-practice";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{theme?:string|string[]}>}){
  const {theme}=await searchParams;
  return <CandidateOralPractice preferredTopicId={isOralTopicId(theme)?theme:undefined}/>;
}
