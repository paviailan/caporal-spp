import {getCloudflareContext} from "@opennextjs/cloudflare";
import {Pool} from "pg";
import {createFeedbackAdminService} from "../planning/feedback-admin";
import {createFeedbackSessionProvider} from "./feedback-admin-session";
import {createNeonFeedbackAdminRepository} from "./neon-feedback-admin-repository";
import {parseFeedbackDatabaseUrl} from "./feedback-admin-environment";
import {createHyperdrivePgPool} from "./hyperdrive-pg-pool";
import {createBetterAuth} from "./create-auth";

type FeedbackBindings={HYPERDRIVE?:{connectionString:string};FEEDBACK_HYPERDRIVE?:{connectionString:string};BETTER_AUTH_URL?:string;BETTER_AUTH_SECRET?:string};
let nodePool:Pool|undefined;
function compose(auth:Parameters<typeof createFeedbackSessionProvider>[0],pool:Pool,request:Request){return createFeedbackAdminService({session:createFeedbackSessionProvider(auth,async()=>new Headers(request.headers)),repository:createNeonFeedbackAdminRepository(pool)})}
export async function getFeedbackAdminService(request:Request){
 let worker:FeedbackBindings|undefined;
 try{worker=getCloudflareContext().env as unknown as FeedbackBindings;}catch(e){if(!(e instanceof Error&&e.message.includes("without having called")&&e.message.includes("initOpenNextCloudflareForDev")))throw e;}
 if(worker){
  const c=worker.HYPERDRIVE?.connectionString,f=worker.FEEDBACK_HYPERDRIVE?.connectionString;
  if(!c||!f||c===f||!worker.BETTER_AUTH_URL||!worker.BETTER_AUTH_SECRET)throw Error("Dedicated feedback binding is not configured");
  const ca=new URL(c),fa=new URL(f);if(ca.username===fa.username||!/^caporal_[a-z0-9_]*feedback[a-z0-9_]*$/.test(decodeURIComponent(fa.username)))throw Error("Invalid feedback binding role");
  const auth=createBetterAuth(createHyperdrivePgPool(c),{baseURL:worker.BETTER_AUTH_URL,secret:worker.BETTER_AUTH_SECRET,schemaName:"auth"});
  return compose(auth,createHyperdrivePgPool(f),request);
 }
 const url=parseFeedbackDatabaseUrl(process.env.FEEDBACK_DATABASE_URL,process.env.DATABASE_URL);
 nodePool??=new Pool({connectionString:url,max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000});
 const {auth}=await import("./auth");return compose(auth,nodePool,request);
}
