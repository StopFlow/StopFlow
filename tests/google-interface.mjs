// Offline state + markup tests. No DOM, no browser automation and no network.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { fixture, catalogue } from "./google-fixture.mjs";
import { origin,redirect } from "../supabase/functions/_shared/rc-google.mjs";
const script=readFileSync(new URL("../stopflow-134-google.js",import.meta.url),"utf8");

function harness(f=fixture()){
 const ctrl=new AbortController(),s={window:{open:()=>null,confirm:()=>true},document:{hidden:false},location:{origin},
   URL,AbortController,setTimeout,clearTimeout,Date};
 runInNewContext(script,s);
 const operations=[];
 const E=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
 const api={E,signal:ctrl.signal,valid:()=>!ctrl.signal.aborted,current:async()=>{},draw:()=>{},date:v=>String(v),time:v=>String(v),
  menu:(title,body)=>body,connectedCard:card=>card.subtitle+card.options,fbDate:v=>String(v),
  brand:k=>k,btn:(act,t)=>'<button data-act="'+act+'">'+E(t)+'</button>',badge:E,tip:E,empty:(a,b)=>a+" "+b,
  invoke:async body=>{
   operations.push(body.action);
   const response=await f.send(body),data=await response.json();
   if(data.url){
    const params=new URL(data.url).searchParams;
    f.link=redirect+"?state="+params.get("state")+"&code=fixture-code";
    if(f.invalid)data.url="https://other.invalid/"+new URL(data.url).search;
   }
   return {data};
  }};
 const model=s.window.stopflowGoogle(api);
 const auth=async()=>{
  await model.status();
  await model.manage("start");
  await f.back();
  await model.manage("finish");
  assert.match(model.panel(),/Confirmer cette fiche/);
  assert.equal(await model.manage("confirm"),true);
  await model.enter(false);
 };
 return {model,f,s,auth,operations,close:()=>ctrl.abort()};
}

test("Google starts only on click; filters and details never fetch",async t=>{
 const {model:m,f,auth,operations,close}=harness();t.after(close);
 assert.deepEqual(operations,[]);
 await auth();assert.deepEqual(operations,["status","link","finish","confirm"]);
 assert.match(m.inbox(true),/Ta fiche est prête/);assert.doesNotMatch(m.inbox(true),/croquettes/);
 await m.enter(true);
 assert.deepEqual(["all","open","done","check"].map(k=>m.count(k)),[5,2,2,1]);
 assert.match(m.inbox(true),/plaisir de vous revoir/);
 m.select("mode","open");assert.match(m.inbox(true),/Note sans commentaire/);
 m.select("mode","check");assert.match(m.inbox(true),/En cours de validation/);
 m.select("mode","done");m.select("select","4");
 assert.match(m.inbox(true),/croquettes/);assert.doesNotMatch(m.inbox(true),/textarea|publier|brouillon|fb-item-|Répondre/i);
 assert.equal(operations.filter(x=>x==="history").length,1);assert.equal(f.calls.length,4);
 m.hide();assert.doesNotMatch(m.inbox(true),/croquettes|plaisir/);
 m.leave();assert.equal(m.active(),false);assert.equal(m.count("all"),0);
 await m.manage("cancel");assert.equal(f.row,null);assert.equal(f.grant,null);
});

test("popup blocked, early return, redirect validation and denial",async t=>{
 const {model:m,f,close}=harness();t.after(close);
 await m.status();assert.match(m.panel(),/Connecter Google/);
 await m.manage("start");assert.match(m.panel(),/Ouvrir Google/);
 await m.manage("finish");assert.match(m.panel(),/Termine l’autorisation/);
 await f.back(f.link.replace("code=fixture-code","error=access_denied"));
 await m.manage("finish");assert.match(m.panel(),/Accès refusé/);
 f.invalid=true;await m.manage("start");
 assert.doesNotMatch(m.panel(),/other\.invalid|href=/);assert.equal(f.calls.length,0);
});

test("incomplete or empty results, rate limit, escaped text, sign-out",async t=>{
 const {model:m,auth,f,close}=harness();t.after(close);
 await auth();
 f.reviews={totalReviewCount:0};await m.enter(true);assert.match(m.inbox(true),/Aucun avis reçu/);
 f.http=429;await m.enter(true);assert.match(m.inbox(true),/Limite de lecture/);assert.doesNotMatch(m.inbox(true),/Aucun avis reçu/);
 f.http=0;f.reviews={reviews:[{comment:'<img src=x onerror=alert()>',reviewReply:{comment:'<script>test</script>'}}]};
 await m.enter(true);assert.match(m.inbox(true),/Lecture incomplète/);
 assert.match(m.inbox(true),/&lt;img/);assert.doesNotMatch(m.inbox(true),/<img|<script/);
 close();assert.equal(m.count("all"),0);assert.doesNotMatch(m.inbox(true),/onerror/);
});

test("hide during provider request drops late data",async t=>{
 const {model:m,auth,f,s,close}=harness();t.after(close);await auth();
 f.beforeReturn=()=>{s.document.hidden=true;m.hide()};
 await m.enter(true);
 assert.equal(m.count("all"),0);assert.doesNotMatch(m.inbox(true),/croquettes/);
});

test("pilot HTML is opt-in, ordered, fail-closed and contains no configured secret",async()=>{
 const {default:build}=await import("../scripts/build-pilot.cjs");
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const gate={STOPFLOW_GOOGLE_TRIAL:"1023816634048",STOPFLOW_GOOGLE_CLIENT_SECRET:"test-not-used"};
 assert.equal(build.googleTrialHtml(html,{}),html);
 assert.equal(build.googleTrialHtml(html,{STOPFLOW_GOOGLE_TRIAL:"true"}),html);
 const out=build.googleTrialHtml(html,gate);
 assert.doesNotMatch(html,/stopflow-134-google\.js/);
 assert.equal(out.match(/stopflow-134-google\.js/g).length,1);
 assert.ok(out.indexOf("stopflow-134-google.js")<out.indexOf("stopflow-133-relation.js"));
 assert.doesNotMatch(out,/test-not-used/);
 assert.throws(()=>build.googleTrialHtml("",gate),/GOOGLE_PILOT_ANCHOR/);
 assert.throws(()=>build.googleTrialHtml(out,gate),/GOOGLE_PILOT_ANCHOR/);
 const env={...gate,STOPFLOW_ENVIRONMENT:"development",STOPFLOW_SUPABASE_URL:build.target};
 assert.throws(()=>build.run({...env,VERCEL_ENV:"production"}),/PILOT_PREVIEW_ONLY/);
 assert.throws(()=>build.run({...env,VERCEL_GIT_COMMIT_REF:"main"}),/PILOT_BRANCH_REQUIRED/);
});

test("several accounts require a choice, only the selected directory is queried",async t=>{
 const {model:m,f,close}=harness();t.after(close);
 f.accounts={accounts:[{name:"accounts/77",accountName:"Autre <groupe>"},{name:"accounts/22",accountName:"L’Union"}]};
 await m.status();await m.manage("start");await f.back();await m.manage("finish");
 assert.match(m.panel(),/Autre &lt;groupe&gt;/);assert.doesNotMatch(m.panel(),/accounts\/|<groupe>/);
 assert.equal(f.calls.length,2);
 assert.equal((await f.act("choose")).error,"invalid");
 assert.equal((await f.send({action:"choose",attempt:f.row.attempt,choice:"accounts/77"})).status,400);
 assert.equal((await f.send({action:"choose",attempt:f.row.attempt,choice:3})).status,200);
 await m.manage("choose","7");assert.equal(f.calls.length,2);
 await m.status();await m.manage("choose","1");assert.match(m.panel(),/Confirmer cette fiche/);
 assert.equal(f.calls.length,3);assert.equal(f.calls[2].url.pathname,"/v1/accounts/22/locations");
 await m.manage("confirm");await m.enter(true);
 assert.equal(m.count("all"),5);assert.equal(f.calls.filter(c=>c.init.method==="GET").length,3);
});

test("a second 401 after one refresh clears the display and the stored grant",async t=>{
 const {model:m,auth,f,close}=harness();t.after(close);await auth();
 await m.enter(true);assert.equal(m.count("all"),5);
 f.http=401;await m.enter(true);assert.equal(m.count("all"),0);
 assert.match(m.inbox(true),/a expiré/);assert.doesNotMatch(m.inbox(true),/croquettes/);
 assert.equal(f.row,null);await m.status();assert.match(m.panel(),/À connecter/);
 assert.equal(f.calls.length,7);assert.equal(f.grant,null);
});

test("805 reviews, creation vs update dates, filters across pages and replies, no new requests",async t=>{
 const {model:m,auth,f,close,operations}=harness();t.after(close);await auth();
 f.reviews=catalogue();await m.enter(true);
 assert.equal(m.count("all"),50);assert.match(m.inbox(true),/50 sur 805 avis chargés/);
 assert.equal(operations.filter(x=>x==="history").length,1);
 await m.more();
 assert.equal(m.count("all"),805);assert.match(m.inbox(true),/Historique complet/);
 assert.match(m.inbox(true),/4,1 ★/);assert.doesNotMatch(m.inbox(true),/Charger tout/);
 assert.deepEqual(["open","done","check"].map(k=>m.count(k)),[268,269,268]);
 const top=()=>m.results().split("<article")[1];
 assert.match(top(),/avis 1</);m.select("order","updated");assert.match(top(),/réponse 0</);assert.match(top(),/Mis à jour le/);
 m.select("order","old");assert.match(top(),/réponse 0</);
 m.select("page","32");assert.match(m.results(),/801–805 sur 805/);
 m.select("query","FIDELITE, a bientot ! · reponse 804");assert.match(top(),/réponse 804</);
 m.select("mode","open");assert.match(m.results(),/Aucun avis dans cette sélection/);
 m.select("reset");m.select("mode","open");m.select("content","text");m.select("rating","four");
 assert.match(m.results(),/Sans réponse/);assert.doesNotMatch(m.results(),/Note sans commentaire|class="response"|validation|refusée/);
 assert.doesNotMatch(m.results(),/aria-label="[1235] sur 5"/);
 m.select("content","stars");m.select("rating","all");assert.match(m.results(),/Note sans commentaire/);
 m.select("reset");m.select("order","low");assert.match(top(),/1 sur 5/);
 m.select("order","high");assert.match(top(),/5 sur 5/);
 assert.equal(operations.filter(x=>x==="history").length,17);
 m.leave();assert.equal(m.count("all"),0);
});

test("quota, pause, manual resume and hidden tab during history",async t=>{
 const {model:m,auth,f,close,s}=harness();t.after(close);await auth();f.reviews=catalogue(68);
 await m.enter(true);f.http=429;await m.more();
 assert.match(m.inbox(true),/Limite de lecture/);assert.equal(m.count("all"),50);
 f.http=0;f.beforeReturn=()=>m.pause();await m.more();
 assert.equal(m.count("all"),50);assert.match(m.inbox(true),/Charger tout/);
 f.beforeReturn=null;await m.more();assert.equal(m.count("all"),68);
 await m.enter(true);f.beforeReturn=()=>{s.document.hidden=true;m.hide()};await m.more();
 assert.equal(m.count("all"),0);assert.doesNotMatch(m.inbox(true),/accueil à la brasserie/);
});

test("overlapping pages never inflate counts or indicate a complete catalogue",async t=>{
 const {model:m,auth,f,close}=harness();t.after(close);await auth();
 f.reviews=catalogue(52);await m.enter(true);
 const rows=catalogue(51)(new URL("https://example.invalid/")).reviews;
 f.reviews={reviews:[rows[49],{...rows[48],reviewId:"new"}],totalReviewCount:52};
 await m.more();assert.equal(m.count("all"),51);
 assert.match(m.inbox(true),/Historique incomplet/);assert.doesNotMatch(m.inbox(true),/Historique complet/);
});

test("returning manager sees the connection without a Google call and can cancel the disconnect prompt",async t=>{
 const first=harness(),f=first.f;await first.auth();first.close();
 f.claims.session_id=f.session="12345678-0000-4000-8000-0123456789ad";
 const {model:m,s,close}=harness(f);t.after(close);
 await m.status();
 assert.match(m.panel(),/Renouvellement automatique/);assert.match(m.panel(),/Déconnecter Google/);
 assert.equal(f.calls.length,3);assert.equal(m.count("all"),0);
 s.window.confirm=()=>false;await m.manage("cancel");assert.ok(f.grant);
 await m.enter(true);assert.equal(m.count("all"),5);
 m.leave();s.window.confirm=()=>true;await m.manage("cancel");
 assert.equal(f.grant,null);assert.match(m.panel(),/Connecter Google/);assert.equal(f.calls.length,4);
});
