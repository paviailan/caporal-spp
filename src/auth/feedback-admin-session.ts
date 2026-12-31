import type {FeedbackSessionProvider} from "../planning/feedback-admin";
import {isAuthenticatedUserId} from "../planning/server-auth";
import type {BetterAuthServerApi,RequestHeadersProvider} from "./better-auth-provider";
function record(value:unknown):value is Record<string,unknown>{return value!==null&&typeof value==="object"&&!Array.isArray(value)}
/** The token never appears in HTTP output or caller parameters. The database
 * independently revalidates the live session and role inside each operation. */
export function createFeedbackSessionProvider(auth:BetterAuthServerApi,requestHeaders:RequestHeadersProvider):FeedbackSessionProvider{
 return {async getVerifiedSessionToken(){
  const result=await auth.api.getSession({headers:await requestHeaders()});
  if(result===null)return null;
  if(!record(result)||!record(result.user)||!record(result.session)||!isAuthenticatedUserId(result.user.id)||result.session.userId!==result.user.id||typeof result.session.token!=="string"||result.session.token.length<16||result.session.token.length>512)throw Error("Invalid verified session");
  return result.session.token;
 }};
}
