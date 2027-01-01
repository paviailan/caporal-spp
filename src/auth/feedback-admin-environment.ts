/** Node/Vercel only: reject missing, owner-like or candidate-reused credentials.
 * Role ACLs must be independently verified at deployment. */
export function parseFeedbackDatabaseUrl(feedback:string|undefined,candidate:string|undefined){
 if(!feedback||!candidate)throw Error("Feedback database is not configured");
 let f:URL,c:URL;try{f=new URL(feedback);c=new URL(candidate)}catch{throw Error("Invalid feedback database configuration")}
 if(!["postgresql:","postgres:"].includes(f.protocol)||!f.username||!f.password||!f.hostname.endsWith(".neon.tech")||!f.hostname.includes("-pooler.")||f.searchParams.get("sslmode")!=="require"||f.hostname!==c.hostname||f.pathname!==c.pathname||f.port!==c.port||f.username===c.username||!/^caporal_[a-z0-9_]*feedback[a-z0-9_]*$/.test(decodeURIComponent(f.username)))throw Error("Invalid dedicated feedback database configuration");
 return f.toString();
}
