// Real Relation client event handlers with a minimal, non-rendering host. No DOM layout, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { setImmediate as tick } from "node:timers/promises";
import { fixture } from "./google-fixture.mjs";
import { origin, project, redirect } from "../supabase/functions/_shared/rc-google.mjs";

async function session({admin=true,enabled=true}={}){
 const f=fixture(),calls=[],events={};
 if(!admin)Object.assign(f.profile,{admin:false,manager:false,rights:["access"]});
 let base,closed=false;
 const stub=()=>({
  append(){},style:{},setAttribute(){},removeAttribute(){},showModal(){},remove(){},replaceChildren(){},
  querySelectorAll:()=>[],querySelector:s=>s==="button"||s==="#workspace"||s===".rc-reception"?{}:null,
  addEventListener(){},attachShadow:()=>({
   append:(style,node)=>{if(node)base=node},
   addEventListener:(key,handler)=>{events[key]=handler},replaceChildren:()=>{closed=true},
  }),
 });
 const env={document:{body:stub(),hidden:false,createElement:stub,addEventListener(){}},
  session:{authMode:"supabase",id:f.actor},stopflowEnvironment:{environment:"development",supabaseUrl:project},
  supabaseClient:{
   auth:{getSession:async()=>({data:{session:{user:{id:f.actor}}}}),onAuthStateChange:fn=>{events.out=()=>fn("SIGNED_OUT")}},
   from:()=>({select:()=>({limit:async()=>({data:[{summary:{access:true}}]})})}),
   rpc:async(name,{p_action})=>({data:p_action==="access"?f.profile:{cases:[],team:[]}}),
   functions:{invoke:async(name,{body})=>{
    calls.push(name+":"+body.action);
    if(name==="stopflow-google"){
     const data=await (await f.send(body)).json();
     if(data.url)f.link=redirect+"?state="+new URL(data.url).searchParams.get("state")+"&code=fixture-code";
     return {data};
    }
    assert.equal(name,"stopflow-facebook");
    assert.ok(["overview","status","preview"].includes(body.action));
    return {data:{stage:"connected",page:"Exemple",id:"12345",overview:{open:1},
      preview:{reviews:[],comments:[{body:"Exemple Facebook",at:"2026-12-25T10:00:00Z",replyState:"open"}]}}};
   }},
  },
  location:{origin},URL,performance,AbortController,addEventListener(){},setTimeout,clearTimeout,setInterval:()=>0,clearInterval,
  requestAnimationFrame:cb=>setTimeout(cb,0),open:()=>null,
 };
 env.window=env;
 for(const file of [...(enabled?["stopflow-134-google.js"]:[]),"stopflow-133-relation.js"])
  runInNewContext(readFileSync(new URL("../"+file,import.meta.url),"utf8"),env,{filename:file});
 env.stopflowRelation.decorate(env.document.body);await tick();await env.stopflowRelation.open();await tick();
 const click=async(act,v="")=>{
  assert.ok(base.innerHTML.includes('data-act="'+act+'"'),"Missing "+act);
  events.click({target:{closest:()=>({dataset:{act,v}})},preventDefault(){}});
  for(let i=0;base.inert&&i<500;i++)await new Promise(resolve=>setTimeout(resolve,5));
  await tick();assert.ok(!base.inert&&!closed,"Unavailable "+act);
 };
 return {f,click,calls,html:()=>base.innerHTML,close:()=>events.out(),closed:()=>closed};
}

test("Relation client routes a manual read to Google and returns to Facebook independently",async t=>{
 const s=await session();t.after(s.close);
 assert.match(s.html(),/Avis Google/);
 assert.deepEqual(s.calls,["stopflow-facebook:overview"]);
 await s.click("page","settings");assert.match(s.html(),/6 services/);
 await s.click("g-start");await s.f.back();await s.click("g-finish");
 assert.match(s.html(),/1400 Nivelles/);await s.click("g-confirm");
 assert.match(s.html(),/Ta fiche est prête/);assert.equal(s.f.calls.length,3);
 await s.click("g-read");assert.match(s.html(),/plaisir de vous revoir/);
 await s.click("g-mode","check");assert.match(s.html(),/En cours de validation/);
 assert.doesNotMatch(s.html(),/g-publish|fb-item-|textarea/);
 await s.click("fb-sync");assert.match(s.html(),/Exemple Facebook/);
 assert.doesNotMatch(s.html(),/En cours de validation/);
 assert.equal(s.f.calls.length,4);assert.equal(s.calls.filter(x=>x.endsWith(":preview")).length,1);
 await s.click("g-read");assert.equal(s.f.calls.length,5);assert.doesNotMatch(s.html(),/Exemple Facebook/);
 s.close();assert.ok(s.closed());
});

test("Direction without flag sees the previous catalogue, employees never load the integration",async t=>{
 const off=await session({enabled:false});t.after(off.close);
 await off.click("page","settings");assert.match(off.html(),/7 services/);
 assert.doesNotMatch(off.html(),/data-act="g-/);assert.equal(off.calls.some(x=>x.startsWith("stopflow-google")),false);
 const employee=await session({admin:false});t.after(employee.close);
 assert.match(employee.html(),/Vue d’ensemble/);assert.doesNotMatch(employee.html(),/data-act="g-|data-v="settings"/);
 assert.deepEqual(employee.calls,[]);
});
