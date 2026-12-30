// Google v4 and the one-use guard are entirely simulated.
import assert from "node:assert/strict";
export function replies(f) {
 const db=f.d.db(), base=f.d.fetcher, claims=new Set(), jobs=new Set();
 f.checks=0;f.writes=[];f.guard=claims;f.jobs=jobs;f.moderation="APPROVED";
 db.claimReply=async(who,attempt,rev,until)=>{
  if(!f.live||!f.profile.rights.includes("publish")||attempt!==f.grant?.attempt||
    who.actor!==f.actor||until<=Date.now()||claims.has(rev))return false;
  claims.add(rev);return true;
 };
 db.reserveDraft=async(who,attempt,requestId,proof,until)=>{
  if(proof!=="L".repeat(64)||who.actor!==f.actor||until<=Date.now()||attempt!==f.grant?.attempt)return {error:"denied"};
  if(jobs.has(requestId))return {error:"ai_used"};
  if(f.budget===0)return {error:"ai_limit"};
  jobs.add(requestId);return {stage:"reserved",sign:true,formal:true,warning:false};
 };
 f.d.fetcher=async(href,init)=>{
  const u=new URL(href);
  const match=/^\/v4\/accounts\/22\/locations\/33\/reviews\/(fixture-\d+)(\/reply)?$/.exec(u.pathname);
  if(!match)return base(href,init);
  assert.equal(u.origin,"https://mybusiness.googleapis.com");
  assert.equal(init.redirect,"error");
  assert.equal(init.cache,"no-store");
  const x=f.reviews.reviews.find(r=>r.reviewId===match[1]);
  if(!x)return Response.json({}, {status:404});
  if(!match[2]){
   assert.equal(init.method,"GET");assert(!u.search.includes("reviewer"));
   f.checks++;
   if(f.onRead)await f.onRead(x);
   if(f.failRead)return Response.json({},{status:f.failRead});
   return Response.json(f.swap?f.reviews.reviews[0]:x);
  }
  assert.equal(init.method,"PUT");
  assert.deepEqual(Object.keys(JSON.parse(init.body)),["comment"]);
  const {comment}=JSON.parse(init.body);
  f.writes.push({href,comment});
  if(f.problem)return Response.json({error:"private"}, {status:f.problem});
  const reply={comment,reviewReplyState:f.moderation,updateTime:new Date().toISOString()};
  if(!f.delayed)x.reviewReply=reply;
  if(f.drop)throw Error("connection interrupted");
  return Response.json(reply);
 };
 return f;
}
