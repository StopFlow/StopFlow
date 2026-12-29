import test from "node:test";
import assert from "node:assert/strict";
import {fixture, catalogue} from "./google-fixture.mjs";
import {scope} from "../supabase/functions/_shared/rc-google.mjs";

const session2="12345678-0000-4000-8000-0123456789ad";
const actor2="12345678-0000-4000-8000-0123456789ae";
const renewals=f=>f.calls.filter(x=>x.init.body?.get("grant_type")==="refresh_token");
function clock(t) {
  const now=Date.now;
  let delay=0;
  Date.now=()=>now()+delay;
  t.after(()=>{Date.now=now});
  return seconds=>{delay+=seconds*1000};
}
async function linked(f) {
  const reply=await f.connect("link");
  assert.equal(reply.stage,"connected");assert.equal(reply.renewable,true);
  assert.equal(f.row,null);assert.ok(f.grant);
  return reply;
}

test("offline grant requires confirmation, encrypted and bound to the manager, never to the browser",async()=>{
  const f=fixture();
  const offer=await f.finish("link");
  assert.equal(f.q.get("access_type"),"offline");assert.equal(f.q.get("prompt"),"consent select_account");
  assert.equal(f.q.get("scope"),scope);
  assert.equal(offer.stage,"confirm");assert.equal(f.grant,null);
  assert.doesNotMatch(JSON.stringify([offer,f.row]),/fixture-|accounts\/|locations\//);
  assert.equal((await f.act("history")).error,"expired");
  assert.equal((await f.act("confirm")).renewable,true);
  const x=await f.act("status");assert.equal(x.until,null);
  assert.deepEqual(Object.keys(f.grant).sort(),["actor","attempt","sealed"]);
  assert.doesNotMatch(JSON.stringify([f.grant,x]),/fixture-|accounts\/|locations\/|refresh_token|access_token/);
  assert.equal(f.calls.length,3);
  assert.deepEqual(await f.act("link"),x);
  assert.equal((await f.send({action:"link",scope:"arbitrary"})).status,400);
  assert.equal((await f.send({action:"unlink"})).status,400);
  const old=f.grant.attempt;
  assert.equal((await f.act("unlink")).stage,"ready");assert.equal(f.grant,null);assert.equal(f.calls.length,3);
  await linked(f);
  assert.equal((await f.act("unlink",old)).error,"expired");assert.ok(f.grant);
  assert.equal((await f.act("history",old)).error,"expired");
});

test("status after overnight login never polls Google, first read rotates, later pages reuse the access token",async t=>{
  const advance=clock(t), f=fixture();f.reviews=catalogue(110);
  await linked(f);
  const before=f.grant.sealed;
  const first=await f.act("history");
  assert.ok(first.preview.cursor);assert.equal(renewals(f).length,0);
  advance(86400);f.live=false;
  assert.equal((await f.send({action:"status"})).status,403);
  f.session=f.claims.session_id=session2;f.live=true;
  const x=await f.act("status");assert.equal(x.renewable,true);assert.equal(f.calls.length,4);
  f.renewal.refresh_token="fixture-rotated";
  const page=await f.act("history");assert.equal(page.preview.items.length,50);
  assert.equal(f.calls.at(-1).init.headers.authorization,"Bearer fixture-renewed");
  assert.notEqual(f.grant.sealed,before);assert.equal(renewals(f).length,1);
  const [{url,init}]=renewals(f);
  assert.equal(url.href,"https://oauth2.googleapis.com/token");
  assert.equal(init.redirect,"error");assert.equal(init.method,"POST");
  assert.equal(init.body.get("refresh_token"),"fixture-refresh");
  assert.deepEqual([...init.body.keys()].sort(),["client_id","client_secret","grant_type","refresh_token"]);
  const more=cursor=>f.send({action:"history",attempt:x.attempt,cursor}).then(r=>r.json());
  assert.equal((await more(first.preview.cursor)).error,"invalid");
  assert.equal((await more(page.preview.cursor)).preview.items.length,50);
  assert.equal(renewals(f).length,1);
  advance(3600);delete f.renewal.refresh_token;
  assert.ok((await f.act("history")).preview);
  advance(3600);assert.ok((await f.act("history")).preview);
  assert.deepEqual(renewals(f).slice(1).map(x=>x.init.body.get("refresh_token")),["fixture-rotated","fixture-rotated"]);
  assert.ok(f.calls.every(({url,init})=>init.method==="GET"||url.href==="https://oauth2.googleapis.com/token"));
});

test("missing renewal, provider expiry, legacy online attempts and cancellation fail closed",async t=>{
  const advance=clock(t), f=fixture();
  delete f.token.refresh_token;assert.equal((await f.finish("link")).error,"renewal");
  assert.equal(f.row,null);assert.equal(f.grant,null);
  f.token.refresh_token="fixture-refresh";
  await f.finish("link");await f.act("cancel");assert.equal(f.grant,null);
  f.token.refresh_token_expires_in=120;
  const x=await linked(f);assert.ok(x.until>Date.now());
  const n=f.calls.length;advance(121);
  assert.equal((await f.act("status")).error,"expired");assert.equal(f.grant,null);assert.equal(f.calls.length,n);
  const v=await f.connect();assert.ok(!v.renewable);assert.equal(f.grant,null);
  advance(3301);assert.equal((await f.act("status")).stage,"ready");
});

test("quota and network failures preserve the grant, revoked consent removes it",async t=>{
  const advance=clock(t),f=fixture();await linked(f);advance(3600);
  const sealed=f.grant.sealed;
  for (const [status,error] of [[429,"quota"],[500,"offline"],[400,"offline"],[401,"offline"],[200,"incomplete"]]){
    f.renewStatus=status;f.renewal=status===200?{}:{error:"invalid_client",error_description:"private error"};
    assert.deepEqual(await f.act("history"),{error});assert.equal(f.grant.sealed,sealed);
  }
  f.renewStatus=400;f.renewal={error:"invalid_grant",error_description:"private error"};
  assert.deepEqual(await f.act("history"),{error:"expired"});
  assert.equal(f.grant,null);assert.equal((await f.act("status")).stage,"ready");
  assert.equal(f.calls.filter(c=>c.url.pathname.endsWith("/reviews")).length,0);
});

test("a premature 401 retries once with a fresh token and never exposes a revoked result",async()=>{
  const f=fixture();await linked(f);
  let count=0;f.beforeReturn=()=>{f.http=++count===1?401:0};
  assert.ok((await f.act("history")).preview);assert.equal(renewals(f).length,1);assert.equal(count,2);
  f.beforeReturn=()=>{f.grant=null};
  assert.deepEqual(await f.act("history"),{error:"expired"});
});

test("rights, other managers, a lost session and concurrent disconnection never expose or restore access",async t=>{
  const advance=clock(t),f=fixture();const x=await linked(f);
  f.profile.admin=false;assert.equal((await f.send({action:"status"})).status,403);
  f.profile.admin=true;
  const original=f.actor;f.actor=f.claims.sub=f.profile.actor=actor2;
  assert.equal((await f.act("status")).stage,"ready");
  assert.equal((await f.act("history",x.attempt)).error,"expired");
  assert.equal((await f.act("unlink",x.attempt)).error,"expired");assert.ok(f.grant);
  f.actor=f.claims.sub=f.profile.actor=original;
  assert.equal(f.calls.length,3);
  f.beforeReturn=()=>{f.live=false};
  assert.deepEqual(await f.act("history"),{error:"expired"});assert.ok(f.grant);
  f.live=true;advance(3600);f.onRenew=()=>f.act("unlink");
  assert.deepEqual(await f.act("history"),{error:"expired"});assert.equal(f.grant,null);
  assert.equal(f.calls.length,5);
});
