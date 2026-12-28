import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {scope,redirect,origin} from "../supabase/functions/_shared/rc-google.mjs";
import {handle} from "../supabase/functions/_shared/rc-google-session.mjs";
import {fixture,place,review,catalogue} from "./google-fixture.mjs";

test("disabled by default, hard project boundary, authenticated Direction only",async()=>{
  for(const settings of [{enabled:false},{client:"999-fake.apps.googleusercontent.com"},{secret:""},{pinned:"bad"}]){
    const f=fixture();Object.assign(f.d,settings);
    assert.equal((await f.act("start")).stage,"disabled");assert.equal(f.row,null);
  }
  for(const change of [f=>f.profile.admin=false,f=>f.profile.rights=["reviews"],f=>f.live=false,
    f=>f.claims.is_anonymous=true,f=>f.claims.sub=f.session,f=>f.d.project="https://invalid.test"]){
    const f=fixture();change(f);assert.equal((await f.send({action:"start"})).status,403);
    assert.equal(f.row,null);assert.deepEqual(f.calls,[]);
  }
  const f=fixture();
  assert.equal((await f.send({action:"start"},{origin:"https://other.invalid"})).status,403);
  assert.equal((await f.send({action:"start"},{authorization:""})).status,403);
});

test("no write action, custom target, request body or method reaches Google",async()=>{
  const f=fixture();await f.connect();f.calls.length=0;
  for(const body of [{action:"publish"},{action:"reply"},{action:"delete"},{action:"updateReply"},
    {action:"read",attempt:f.row.attempt,location:"other"},{action:"read",attempt:f.row.attempt,body:"test"},
    {action:"read",attempt:f.row.attempt,url:"https://other.invalid"},{action:"start",id:"33"},null,[]]){
    assert.equal((await f.send(body)).status,400);
  }
  for(const method of ["GET","PATCH","PUT","DELETE"])
    assert.equal((await handle(new Request(origin,{method,headers:{origin}}),f.d)).status,405);
  assert.deepEqual(f.calls,[]);
});

test("one-time consent, user confirmation and separate manual review action",async()=>{
  const f=fixture();assert.equal((await f.act("status")).stage,"ready");
  const x=await f.start();
  assert.equal(f.q.get("scope"),scope);assert.equal(f.q.get("redirect_uri"),redirect);
  assert.equal(f.q.get("access_type"),"online");assert.equal(f.q.get("code_challenge_method"),"S256");
  assert.ok(!JSON.stringify(f.row).includes(f.q.get("state")));
  assert.equal((await f.act("finish")).stage,"waiting");
  assert.equal((await f.back(f.link+"&state=bad")).status,400);
  assert.equal((await f.back(f.link+"&iss=https://invalid.test")).status,400);
  const a=await f.back();assert.equal(a.status,303);assert.equal(a.headers.get("location"),redirect+"?termine");
  assert.equal((await f.back()).status,400);
  assert.equal((await f.act("status")).stage,"returned");
  assert.ok(!JSON.stringify(f.row).includes("fixture-code"));
  assert.deepEqual(f.calls,[]);
  const res=await Promise.all([f.act("finish"),f.act("finish")]);
  assert.equal(res.filter(v=>v.stage==="confirm").length,1);
  assert.equal(f.calls.length,3);
  assert.equal(f.calls[0].init.method,"POST");
  assert.equal(f.calls[0].url.href,"https://oauth2.googleapis.com/token");
  assert.equal(createHash("sha256").update(f.calls[0].init.body.get("code_verifier")).digest("base64url"),f.q.get("code_challenge"));
  assert.equal((await f.act("status")).title,place.title);
  assert.equal((await f.act("read")).error,"expired");
  assert.equal((await f.act("confirm")).stage,"connected");
  assert.equal((await f.act("status")).stage,"connected");
  assert.equal(f.calls.length,3);
  const resp=await f.send({action:"read",attempt:x.attempt});
  assert.match(resp.headers.get("cache-control"),/no-store/);
  const data=await resp.json();assert.equal(data.preview.items.length,5);assert.equal(data.preview.partial,false);
  assert.deepEqual(data.preview.items.map(i=>i.state),["published","none","pending","none","published"]);
  assert.equal(data.preview.items[0].rating,5);assert.equal(data.preview.items[0].answer,f.reviews.reviews[0].reviewReply.comment);
  assert.equal(data.preview.items[3].body,"");assert.equal(f.calls.length,4);
  assert.deepEqual(f.calls.slice(1).map(c=>c.url.hostname),["mybusinessaccountmanagement.googleapis.com","mybusinessbusinessinformation.googleapis.com","mybusiness.googleapis.com"]);
  for(const {init} of f.calls.slice(1)){assert.equal(init.method,"GET");assert.equal(init.redirect,"error");assert.equal(init.body,undefined)}
  const p=f.calls[3].url.searchParams;
  assert.equal(p.get("pageSize"),"5");assert.equal(p.get("orderBy"),"updateTime desc");
  assert.doesNotMatch(p.get("fields"),/reviewer/);assert.match(p.get("fields"),/reviewReplyState/);
  assert.doesNotMatch(JSON.stringify(data),/fixture-|excluded|accounts\/|locations\/|do-not-follow/);
  assert.doesNotMatch(JSON.stringify(f.row),/fixture-|Grand-Place|régal|croquettes|plaisir/);
  assert.equal((await f.act("cancel")).stage,"ready");assert.equal(f.row,null);
  assert.equal((await f.act("read",x.attempt)).error,"expired");
});

test("decline, expiry and superseded attempts",async()=>{
  const f=fixture();await f.start();const stale=f.link;await f.start();
  assert.equal((await f.back(stale)).status,400);
  await f.back(f.link.replace("code=fixture-code","error=access_denied"));
  assert.equal((await f.act("finish")).error,"denied");assert.equal(f.row,null);
  await f.start();f.row.until=0;
  assert.equal((await f.back()).status,400);assert.equal((await f.act("status")).stage,"ready");
  assert.deepEqual(f.calls,[]);
});

test("wrong company, missing rights, duplicates, partial directory or wrong scope stop before reviews",async()=>{
  for(const [key,alter] of [
    ["no_access",f=>f.accounts={}],["location",f=>f.locations.locations[0].title="Autre restaurant"],
    ["location",f=>f.locations.locations[0].storefrontAddress.locality="Bruxelles"],
    ["location",f=>f.d.pinned="44"],["incomplete",f=>f.accounts.nextPageToken="more"],
    ["incomplete",f=>f.locations.nextPageToken="more"],["incomplete",f=>f.accounts.accounts[0].name="invalid"],
    ["ambiguous",f=>f.locations.locations.push({...place,name:"locations/44"})],
    ["denied",f=>f.token.scope="other"],
  ]){
    const f=fixture();alter(f);assert.equal((await f.finish()).error,key);assert.equal(f.row,null);
    assert.ok(!f.calls.some(c=>c.url.pathname.endsWith("/reviews")));
  }
});

test("lost session or access during a read discards the response",async()=>{
  const f=fixture();await f.connect();
  assert.equal((await f.act("read","0".repeat(64))).error,"expired");
  f.claims.session_id=f.actor;assert.equal((await f.act("read")).error,"denied");f.claims.session_id=f.session;
  f.beforeReturn=()=>f.live=false;
  assert.deepEqual(await f.act("read"),{error:"expired"});
});

test("empty, partial and malformed results remain distinct",async()=>{
  const f=fixture();await f.connect();
  f.reviews={totalReviewCount:0};assert.deepEqual((await f.act("read")).preview.items,[]);
  for(const bad of [{},{totalReviewCount:10},{reviews:null,totalReviewCount:0},{reviews:[review(1),review(1)]},
    {reviews:[{...review(1),reviewId:12}]},{reviews:Array(6).fill({})}]){
    f.reviews=bad;assert.equal((await f.act("read")).error,"incomplete");
  }
  f.reviews={reviews:[{...review(1),name:"accounts/22/locations/99/reviews/fixture-1"}]};
  assert.equal((await f.act("read")).error,"location");
  assert.equal(f.row,null);await f.connect();
  f.reviews={reviews:[review(1),review(2,"a","REJECTED","b"),review(4,"c","NEW","d"),{...review(3),starRating:null}]};
  const {preview}=await f.act("read");assert.equal(preview.partial,true);
  assert.deepEqual(preview.items.map(i=>i.state),["unknown","rejected","unknown","unknown"]);
  assert.equal(preview.items[2].answer,"d");
});

test("provider failures are scrubbed and never retried",async()=>{
  for(const [http,error] of [[401,"expired"],[403,"denied"],[404,"location"],[429,"quota"],[500,"offline"]]){
    const f=fixture();await f.connect();
    f.http=http;const n=f.calls.length;assert.deepEqual(await f.act("read"),{error});assert.equal(f.calls.length,n+1);
    assert.equal((await f.act("status")).stage,[401,403,404].includes(http)?"ready":"connected");
    assert.equal(f.calls.length,n+1);
  }
});

test("history is read-only, scoped to this association, with opaque continuation",async()=>{
  const f=fixture();await f.connect();f.calls.length=0;f.reviews=catalogue(52);
  const req=async cursor=>(await f.send({action:"history",attempt:f.row.attempt,cursor})).json();
  const first=(await req()).preview;
  assert.equal(first.items.length,50);assert.equal(first.total,52);assert.equal(first.average,4.1);
  assert.ok(first.cursor);assert.equal(new Set(first.items.map(r=>r.key)).size,50);
  assert.doesNotMatch(JSON.stringify(first),/artificial-id|only\+google|excluded|fixture-only-token/);
  const last=(await req(first.cursor)).preview;
  assert.equal(last.items.length,2);assert.equal(last.cursor,null);
  assert.equal(f.calls[1].url.searchParams.get("pageToken"),"only+google/50?=");
  for(const {init,url} of f.calls){
    assert.equal(init.method,"GET");assert.equal(url.pathname,"/v4/accounts/22/locations/33/reviews");
    assert.equal(url.searchParams.get("pageSize"),"50");assert.doesNotMatch(url.searchParams.get("fields"),/reviewer/);
  }
  assert.equal((await req("https://example.invalid")).error,"invalid");
  assert.equal((await f.send({action:"history",attempt:f.row.attempt,pageToken:"other"})).status,400);
  assert.equal((await f.send({action:"history",attempt:f.row.attempt,cursor:first.cursor,location:"other"})).status,400);
  assert.equal(f.calls.length,2);
  await f.act("cancel");await f.connect();f.calls.length=0;
  assert.equal((await req(first.cursor)).error,"invalid");assert.equal(f.calls.length,0);
  assert.notEqual((await req()).preview.items[0].key,first.items[0].key);
});

test("history rejects stale continuations, oversize pages, other establishments and lost access",async()=>{
  const f=fixture();await f.connect();f.reviews=catalogue(60);
  const req=async cursor=>(await f.send({action:"history",attempt:f.row.attempt,cursor})).json();
  const {cursor}= (await req()).preview;
  f.reviews={reviews:[review(0)],nextPageToken:"only+google/50?="};
  assert.equal((await req(cursor)).error,"incomplete");
  f.reviews={reviews:Array(51).fill(review(0))};assert.equal((await req()).error,"incomplete");
  f.reviews={reviews:[{...review(0),name:"accounts/22/locations/44/reviews/fixture-0"}]};
  assert.equal((await req()).error,"location");
  assert.equal(f.row,null);
  await f.connect();f.reviews=catalogue(58);
  const retry=(await req()).preview.cursor;
  f.profile.admin=false;assert.equal((await req(retry)).error,"denied");
  f.profile.admin=true;f.beforeReturn=()=>{f.live=false};
  assert.equal((await req(retry)).preview,undefined);
});
