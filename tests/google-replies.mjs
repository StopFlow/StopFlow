import test from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./google-fixture.mjs";
import {replies} from "./google-reply-fixture.mjs";
import {googleBrief} from "../supabase/functions/_shared/rc-google-replies.mjs";
import {origin,project} from "../supabase/functions/_shared/rc-google.mjs";
import api from "../api/facebook-draft.js";
const text="Merci de nous avoir fait part de cette attente. Nous vous présentons nos excuses.";
async function start(i=1){
 const f=replies(fixture());await f.connect("link");
 const attempt=f.grant.attempt;
 const row=async()=> (await f.act("history")).preview.items[i];
 const x=await row();
 const call=async input=>(await f.send({attempt,...input})).json();
 const prep=(body=text,ref=x.ref)=>call({action:"prepare_reply",ref,text:body});
 const send=(ticket,body=text,confirmed=true)=>call({action:"publish_reply",ticket,text:body,confirmed});
 return {f,attempt,x,call,row,prep,send};
}
test("Avis · préparer, publier, relire et modifier une réponse à la même adresse",async()=>{
 const {x,f,prep,send}=await start();
 assert.ok(x.ref);assert.doesNotMatch(JSON.stringify(x),/fixture-1|locations\/33|excluded/);
 const p=await prep();assert.equal(p.result,"prepared");assert.equal(f.writes.length,0);
 const a=await send(p.ticket);
 assert.equal(a.result,"published");assert.equal(a.item.answer,text);assert.equal(f.checks,3);
 assert.deepEqual(f.writes,[{href:"https://mybusiness.googleapis.com/v4/accounts/22/locations/33/reviews/fixture-1/reply",comment:text}]);
 assert.equal((await prep(text,a.item.ref)).error,"unchanged");
 const b=await prep("Merci pour votre retour.",a.item.ref);
 assert.equal((await send(b.ticket,"Merci pour votre retour.")).result,"published");
 assert.equal(f.writes[1].href,f.writes[0].href);
 assert.equal((await send(p.ticket)).result,"changed");assert.equal(f.writes.length,2);
});
test("Avis · aucun envoi sans confirmation, cible valide, texte exact et droits",async()=>{
 const {f,x,attempt,send,prep}=await start();const {ticket}=await prep();
 for(const input of [{action:"publish_reply",text,ticket},{action:"publish_reply",text,ticket,confirmed:false},
  {action:"publish_reply",text,ticket,confirmed:true,target:"other"},{action:"prepare_reply",text,ref:x.ref,id:"custom"}])
   assert.equal((await f.send({attempt,...input})).status,400);
 for(const body of ["","   ","\t","a\u0000b","é".repeat(2049),"💚".repeat(1025),"\ud800"])assert.equal((await prep(body)).error,"invalid");
 assert.equal((await prep("é".repeat(2048))).result,"prepared");
 assert.equal((await send(ticket,text+"!")).error,"stale");
 assert.equal((await send(x.ref)).error,"stale");
 f.session=f.claims.session_id="12345678-0000-4000-8000-0123456789ad";
 assert.equal((await send(ticket)).error,"stale");
 f.profile.rights=["connections","reviews"];
 assert.equal((await send(ticket)).error,"denied");
 assert.ok(!(await f.act("history")).preview.items[0].ref);
 f.profile.rights.push("publish");f.profile.admin=false;
 assert.equal((await prep()).error,"denied");
 assert.equal(f.writes.length,0);
});
test("Avis · avis en attente, incomplets, identifiants invalides et anciens accès en lecture seule",async()=>{
 const {x,f,prep}=await start(2);assert.equal(x.ref,undefined);
 const raw=f.reviews.reviews[1];raw.reviewId="..";
 assert.equal((await f.act("history")).preview.items[1].ref,undefined);
 raw.reviewId="fixture-1";delete raw.createTime;
 assert.equal((await f.act("history")).preview.items[1].ref,undefined);
 assert.ok((await prep()).error);assert.equal(f.writes.length,0);
 const temp=fixture();await temp.connect("start");
 assert.ok((await temp.act("history")).preview.items.every(x=>!x.ref));
});
test("Avis · autres réponses, modification client, ticket expiré, autre cible et retrait des droits",async t=>{
 for(const change of ["body","same-reply","reply","swap","denied","expired"]){
  const {f,prep,send}=await start();const p=await prep(),prior=Date.now;
  const r=f.reviews.reviews[1];
  if(change==="body")r.comment="Nouveau commentaire";
  if(change.includes("reply"))r.reviewReply={comment:change==="reply"?"Une autre réponse":text,reviewReplyState:"APPROVED",updateTime:r.updateTime};
  if(change==="swap")f.swap=true;
  if(change==="denied")f.onRead=()=>{f.live=false};
  if(change==="expired")Date.now=()=>prior()+125000;
  try{const a=await send(p.ticket);assert.ok(a.error||a.result==="changed");assert.equal(f.writes.length,0)}
  finally{Date.now=prior}
 }
});
test("Avis · double appui simultané, reprise après déconnexion réseau, aucun renvoi",async()=>{
 const {f,prep,send}=await start();
 const tickets=await Promise.all([prep(),prep()]);f.drop=true;f.delayed=true;
 const result=await Promise.all(tickets.map(p=>send(p.ticket)));
 assert.deepEqual(result.map(r=>r.error).sort(),["duplicate","uncertain"]);
 assert.equal((await send(tickets[0].ticket)).error,"duplicate");
 assert.equal(f.writes.length,1);
});
test("Avis · modération, refus, erreur et absence de confirmation n’indiquent jamais une publication",async()=>{
 for(const [status,expected] of [["PENDING","pending"],["REJECTED","rejected"],["UNSPECIFIED","unknown"],["delayed","uncertain"],[401,"reply_denied"],[403,"reply_denied"],[429,"reply_quota"],[400,"reply_refused"],[500,"uncertain"]]){
  const {f,prep,send}=await start(0);
  if(typeof status==="number")f.problem=status;
  else if(status==="delayed")f.delayed=true;
  else f.moderation=status;
  const r=await send((await prep()).ticket);
  assert.equal(r.result||r.error,expected);assert.equal(f.writes.length,1);assert.ok(f.grant);
  if(status==="PENDING")assert.equal(r.item.ref,undefined);
 }
});
test("Avis · seul le résumé thématique arrive au modèle, correction distincte, plafond et consentement",async()=>{
 const {f,attempt,row}=await start();
 f.reviews.reviews[1].comment="Déçu du service, attente démesurée. Les djotes sont toujours excellentes. SECRET-CLIENT";
 const x=await row();
 const summary=googleBrief(x);
 assert.equal(summary.tone,"mitigé");
 assert.deepEqual(summary.points,["longue attente à table","service décevant","tarte al djote appréciée"]);
 const env={VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"pilot/stopflow-v1-20261117",STOPFLOW_SUPABASE_URL:project,
   STOPFLOW_GOOGLE_TRIAL:"1023816634048",OPENAI_API_KEY:"fake-key",STOPFLOW_AI_LEDGER_TOKEN:"L".repeat(64),STOPFLOW_SUPABASE_PUBLIC_KEY:"mock"};
 const input={channel:"google",attempt,style:"direction",ref:x.ref,consent:true,requestId:crypto.randomUUID()};
 let n=0,mode="generate";
 const fetcher=async (url,options)=>{
  if(url===project+"/functions/v1/stopflow-google"){
   const task=JSON.parse(options.body);assert.ok(!task.text&&!task.comment);assert.equal(task.action,"draft_claim");
   return f.send(task,{"x-stopflow-ledger":options.headers["x-stopflow-ledger"]});
  }
  assert.equal(url,"https://api.openai.com/v1/responses");
  n++;
  const b=JSON.parse(options.body);
  for(const s of ["SECRET-CLIENT",input.ref,attempt,"fixture-1","fixture-only-token","Facebook"])assert.ok(!options.body.includes(s));
  assert.equal(b.store,false);
  if(mode==="generate")assert.match(b.input,/longue attente/);else assert.equal(b.input,"Merci de votre visites.");
  return Response.json({status:"completed",output:[{role:"assistant",type:"message",content:[{type:"output_text",
   text:mode==="generate"?text:"Merci de votre visite."}]}]});
 };
 const run=(task=input,conf=env)=>api.run(task,"Bearer test.test.test",origin,conf,fetcher);
 assert.equal((await run({...input,consent:false})).http,400);
 assert.equal((await run(input,{...env,STOPFLOW_GOOGLE_TRIAL:"0"})).data.error,"ai_disabled");
 assert.equal((await run(input,{...env,STOPFLOW_AI_LEDGER_TOKEN:"z".repeat(64)})).data.error,"denied");
 assert.equal(n,0);{const ans=await run();assert.ok(ans.data.draft,JSON.stringify(ans));}
 assert.equal((await run()).data.error,"ai_used");assert.equal(n,1);
 mode="proof";
 const {style,...proof}=input;
 const correct=await run({...proof,requestId:crypto.randomUUID(),operation:"proofread",text:"Merci de votre visites."});
 assert.equal(correct.data.draft,"Merci de votre visite.");
 f.budget=0;
 assert.equal((await run({...input,requestId:crypto.randomUUID()})).data.error,"ai_limit");
 assert.equal(n,2);assert.equal(f.writes.length,0);
});
