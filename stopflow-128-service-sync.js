/* Follow committed service layouts. The only network operation here is the
   existing, authenticated, day-scoped read. Browser messages are just hints. */
(function(host){
 'use strict';
 const interval=4000;
 const key=r=>JSON.stringify([r.room_id,r.period]);
 function changes(S,state){
  if(state?.position_day!==S.day||!Array.isArray(state.service_positions)||!Array.isArray(state.hidden_plans))
   throw Error('INCOMPLETE_SERVICE_STATE');
  const next=new Map(S.serviceState.service_positions.map(r=>[key(r),r])),seen=new Set();
  let changed=false,visible=null,reload=state.hidden_plans.includes(S.plan);
  for(const record of state.service_positions){
   if(!record?.room_id||!['midi','soir'].includes(record.period)||seen.has(key(record))||
      !Number.isSafeInteger(record.revision)||record.revision<1)throw Error('INVALID_SERVICE_REVISION');
   const id=key(record);
   seen.add(id);
   if(record.revision<=(next.get(id)?.revision||0)||state.hidden_plans.includes(record.room_id)||
      S.serviceState.hidden_plans.includes(record.room_id))continue;
   const displayed=record.room_id===S.plan&&(S.period==='tous'||record.period===S.period);
   const base=S.data.layouts.find(l=>l.room_id===record.room_id&&l.status==='active');
   if(!base||base.id!==record.layout_id||base.version!==record.layout_version){
    if(displayed)reload=true;
    continue;
   }
   const ids=new Set();
   if(!Array.isArray(record.positions)||record.positions.length>500)throw Error('INVALID_SERVICE_POSITIONS');
   for(const p of record.positions){
    if(!p?.table_id||ids.has(p.table_id)||!Number.isFinite(p.x)||!Number.isFinite(p.y)||
       !S.data.tables.some(t=>t.active&&t.id===p.table_id&&t.room_id===record.room_id))throw Error('INVALID_TABLE');
    ids.add(p.table_id);
   }
   // Only an explicit newer empty list resets a layout. Missing rows do nothing.
   next.set(id,record);changed=true;
   if(displayed)visible=record;
  }
  return {records:changed?[...next.values()]:null,visible,reload};
 }
 function connect({S,rootNode,rpc,current,layout,redraw,onBlocks,env=host}){
  const doc=env.document,pointers=new Set();
  let timer=null,run=null,events=null,retry=false,failures=0,quietUntil=0;
  function eligible(){
   if(doc.hidden||!S.key||!current(S.key)||!S.bookingAccess.can_view||S.tab!=='service'||!S.plan||
     S.loading||S.busy||S.pending||S.physicalIntent||S.editor||S.form||S.placement||S.closureForm||
     S.serviceState.position_day!==S.day||!Array.isArray(S.serviceState.service_positions)||
     pointers.size||env.Date.now()<quietUntil||doc.querySelector('dialog[open]'))return false;
   const floor=rootNode()?.querySelector('.sf93-floor .sf93-plan');
   return !!floor?.getClientRects().length;
  }
  function schedule(delay){
   env.clearTimeout(timer);timer=null;
   if(events&&!doc.hidden&&S.key)timer=env.setTimeout(check,delay);
  }
  function wake(){
   if(!events)return;
   if(run){retry=true;return}
   schedule(0);
  }
  async function check(){
   timer=null;
   if(!events||run)return;
   if(!eligible()){schedule(interval);return}
   if(env.navigator?.onLine===false){layout.notice('Hors ligne. Le plan peut avoir changé.');schedule(interval);return}
   const {key,seq,readSeq,day,est,serviceState}=S;
   const request=new AbortController();
   run=request;
   const valid=()=>run===request&&key===S.key&&seq===S.seq&&readSeq===S.readSeq&&est===S.est&&
    day===S.day&&serviceState===S.serviceState&&eligible();
   const timeout=env.setTimeout(()=>request.abort(),12000);
   try{
    const reply=await rpc('reservations_service_state',{p_est:est,p_day:day},request.signal);
    if(!valid()||request.signal.aborted)return;
    const {records,visible,reload}=changes(S,reply);
    failures=0;
    layout.notice(reload?'Le plan de salle a changé. Actualisez le service.':'');
    if(records)serviceState.service_positions=records;
    // Keep an active layout draft and any form intact. Recheck on the next poll.
    if(onBlocks&&!layout.active()&&!reload&&Array.isArray(reply.table_blocks)&&Array.isArray(reply.block_services)&&
       (JSON.stringify(reply.table_blocks)!==JSON.stringify(serviceState.table_blocks)||
        JSON.stringify(reply.block_services)!==JSON.stringify(serviceState.block_services))){
     serviceState.table_blocks=reply.table_blocks;
     serviceState.block_services=reply.block_services;
     onBlocks();
    }else if(visible){
     if(layout.active())layout.remote(visible);
     else redraw();
    }
   }catch(e){
    if(!valid())return;
    if(++failures>=2||e?.code==='42501')layout.notice('Synchronisation interrompue. Vérifiez la connexion et actualisez le service.');
   }finally{
    env.clearTimeout(timeout);
    if(run===request){
     run=null;
     schedule(retry?0:interval*2**Math.min(failures,3));
     retry=false;
    }
   }
  }
  function start(){
   if(events||!S.key||!S.bookingAccess.can_view)return;
   events=new AbortController();
   const opts={capture:true,passive:true,signal:events.signal};
   const clear=()=>{pointers.clear();quietUntil=0};
   const floor=e=>e.target?.closest?.('#sf93Service .sf93-floor');
   const pause=()=>{quietUntil=env.Date.now()+350};
   env.addEventListener('pointerdown',e=>{if(floor(e))pointers.add(e.pointerId)},opts);
   for(const n of ['pointerup','pointercancel'])env.addEventListener(n,e=>{if(pointers.delete(e.pointerId))pause()},opts);
   for(const n of ['wheel','gesturechange'])env.addEventListener(n,e=>{if(floor(e))pause()},opts);
   env.addEventListener('blur',clear,{...opts,capture:false});
   for(const n of ['focus','online','offline','pageshow'])env.addEventListener(n,wake,{...opts,capture:false});
   doc.addEventListener('visibilitychange',()=>{
    clear();
    if(doc.hidden){schedule(0);run?.abort()}else wake();
   },opts);
   schedule(interval);
  }
  function stop(){
   events?.abort();events=null;
   run?.abort();run=null;
   pointers.clear();quietUntil=0;failures=0;retry=false;
   schedule(0);
  }
  return {start,stop,wake};
 }
 const api={connect,changes};
 if(typeof module==='object'&&module.exports)module.exports=api;else host.stopflowServiceSync=api;
})(typeof window==='object'?window:globalThis);
