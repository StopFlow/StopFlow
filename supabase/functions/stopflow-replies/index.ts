import {identify} from '../_shared/rc-google-session.mjs';
import {origin} from '../_shared/rc-google.mjs';
import {runtime} from '../_shared/rc-google-runtime.ts';
import {channelServices} from '../_shared/rc-delivery-runtime.ts';
import {schedule} from '../_shared/rc-outbox.mjs';
const headers={'cache-control':'private, no-store','access-control-allow-origin':origin,'vary':'Origin',
 'access-control-allow-headers':'authorization, apikey, content-type, x-client-info','access-control-allow-methods':'POST, OPTIONS'};
const json=(obj:unknown,status=200)=>Response.json(obj,{headers,status});
Deno.serve(async req=>{
 if(req.headers.get('origin')!==origin)return json({error:'denied'},403);
 if(req.method==='OPTIONS')return new Response(null,{headers,status:204});
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'invalid'},405);
 try{
  const raw=await req.text();if(raw.length>64000)throw Error('invalid');
  const input=JSON.parse(raw);
  const who=await identify(req,runtime);
  if(!who?.canPublish)return json({error:'denied'},403);
  const service=channelServices(who);
  if(input.action==='sample'&&input.consent===true&&typeof input.requestId==='string'&&/^[a-f0-9-]{36}$/i.test(input.requestId)){
    const proof=req.headers.get('x-stopflow-ledger')||'';
    if(!/^[\w-]{64}$/.test(proof))throw Error('denied');
    return json(await service.sample(proof,input.requestId));
  }
  if(['schedule','resume','preflight'].includes(input.action)){
    await service.server(req.headers.get('x-stopflow-ledger')||'');
    await service.active();
    if(input.action==='preflight')return json({stage:'ready'});
  }
  if(input.action==='schedule'){
    await service.active();
    return json(await schedule(input,(x:unknown)=>service.prepare(who,x),service.save));
  }
  if(input.action==='list'||(input.confirmed===true&&['pause','resume','cancel'].includes(input.action)))
    return json(await service.manage(input.action,input.id));
  throw Error('invalid');
 }catch(e){
  const m=e instanceof Error?e.message:'error';
  const allowed=['denied','ai_limit','ai_used','sensitive','duplicate','similar','changed','full','paused','busy_reply','stale','already_answered','invalid','unavailable','engagement','quota','slow'];
  return json({error:allowed.includes(m)?m:'check'},m==='denied'?403:200);
 }
});
