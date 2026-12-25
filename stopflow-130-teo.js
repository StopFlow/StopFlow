/* Private module. The menu is a hint only. The API and database enforce every permission. */
(() => {
 'use strict';
 const target='https://mmrdpyhoawwoplbzqwag.supabase.co';
 function actor() {
  return window.stopflowEnvironment?.environment==='development' && window.stopflowEnvironment?.supabaseUrl===target &&
   typeof session!=='undefined' && session?.authMode==='supabase'?session.id:null;
 }
 let known=null,pending,stop;
 const usable=r=>r?.journal===true||r?.training===true;
 function forget(){
  known=null;
  stop?.();
  window.stopflow070CardNavigation?.refresh();
 }
 async function request(user,data,signal){
  const auth=await supabaseClient.auth.getSession(), current=auth.data?.session;
  if(actor()!==user||!current?.access_token||current.user?.id!==user||signal?.aborted)throw Object.assign(Error('session'),{status:401});
  const res=await fetch('/api/teo-journal',{method:'POST',headers:{authorization:'Bearer '+current.access_token,
    'content-type':'application/json'},cache:'no-store',redirect:'error',signal,body:JSON.stringify(data)});
  if(!res.ok)throw Object.assign(Error('journal'),{status:res.status});
  const json=await res.json();
  if(actor()!==user||signal?.aborted)throw Object.assign(Error('session'),{status:401});
  return json;
 }
 function sync(){
  const user=actor();
  if(!user){if(known)forget();return Promise.resolve(null)}
  if(pending?.user===user)return pending.task;
  const task=(async()=>{
   let rights=null;
   try{rights=await request(user,{action:'rights'})}catch{}
   if(actor()!==user)return null;
   const changed=known?.user!==user||JSON.stringify(known?.rights)!==JSON.stringify(rights);
   known={user,rights,at:Date.now()};
   if(changed){stop?.();window.stopflow070CardNavigation?.refresh()}
   return rights;
  })().finally(()=>{if(pending?.user===user)pending=null});
  pending={user,task};
  return task;
 }
 function canOpen(){
  const user=actor();
  if(!user)return false;
  if(known?.user!==user||Date.now()-known.at>30000)void sync();
  return known?.user===user&&usable(known.rights);
 }
 async function open(){
  const user=actor();
  if(!user||document.getElementById('sfTeo'))return;
  const rights=await sync();
  if(!usable(rights)||user!==actor()||document.getElementById('sfTeo'))return;
  const outer=document.createElement('dialog');
  outer.id='sfTeo';outer.setAttribute('aria-label','Assistant téléphonique');
  outer.style.cssText='position:fixed;inset:0;margin:0;padding:0;border:0;border-radius:0;width:100%;height:100%;max-width:100%;max-height:100%;overflow:hidden;background:#f4f7fc';
  const host=document.createElement('div'),root=host.attachShadow({mode:'open'});
  root.innerHTML='<div style="font:16px system-ui;padding:30px"><button type="button">‹ Accueil</button><p role="status">Ouverture de Téo…</p></div>';
  root.querySelector('button').onclick=()=>outer.close();
  outer.append(host);document.body.append(outer);
  const lifecycle=new AbortController(), {signal}=lifecycle;
  let timer,subscription;
  const leave=()=>{if(signal.aborted)return;stop=null;lifecycle.abort();clearInterval(timer);subscription?.unsubscribe();root.replaceChildren();if(outer.open)outer.close();outer.remove()};
  stop=leave;
  outer.addEventListener('close',leave,{once:true});
  window.addEventListener('pagehide',leave,{once:true,signal});
  outer.showModal();
  timer=setInterval(()=>{
   if(actor()!==user||!outer.isConnected)return leave();
   if(!document.hidden&&Date.now()-(known?.at||0)>20000)void sync();
  },900);
  try{
   subscription=supabaseClient.auth.onAuthStateChange?.((e,s)=>{
    if(e==='SIGNED_OUT'||(s?.user?.id&&s.user.id!==user)){known=null;leave()}
   })?.data?.subscription;
   const call=async data=>{
    try{return await request(user,data,signal)}
    catch(e){if(!signal.aborted&&(e.status===401||e.status===403))forget();throw e}
   };
   const {mount}=await import('./teo/module.mjs?v=20261225-tools5');
   if(actor()!==user||signal.aborted)return leave();
   await mount({root,call,signal,leave,user,rights:Object.freeze(rights)});
  }catch{
   if(signal.aborted)return;
   root.innerHTML='<div style="font:16px system-ui;padding:30px"><button type="button">‹ Accueil</button><p>Le journal ne peut pas s’ouvrir. Actualise StopFlow et réessaie.</p></div>';
   root.querySelector('button').onclick=leave;
  }
 }
 document.addEventListener('visibilitychange',()=>{
   if(!document.hidden)void sync();
   else if(stop)stop();
 });
 const canReadJournal=()=>!!actor()&&known?.user===actor()&&known.rights?.journal===true;
 async function summary(signal){
  const user=actor();
  if(!canReadJournal())return null;
  try {
   const result=await request(user,{action:'summary',source:'line'},signal);
   return user===actor()&&canReadJournal()?result:null;
  }catch(e){
   if(!signal.aborted&&user===actor()&&[401,403].includes(e.status))forget();
   throw e;
  }
 }
 window.stopflowTeo=Object.freeze({open,canOpen,canReadJournal,summary});
 if(actor())void sync();
})();
