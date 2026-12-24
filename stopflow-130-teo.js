/* Le module n'est téléchargé qu'à l'ouverture de la carte. Session unique du pilote. */
(() => {
 'use strict';
 const target='https://mmrdpyhoawwoplbzqwag.supabase.co';
 function actor() {
  return window.stopflowEnvironment?.environment==='development' && window.stopflowEnvironment?.supabaseUrl===target &&
   typeof session!=='undefined' && session?.authMode==='supabase' && String(session?.role).toLowerCase()==='admin'?session.id:null;
 }
 async function open(){
  const user=actor();
  if(!user||document.getElementById('sfTeo'))return;
  const outer=document.createElement('dialog');
  outer.id='sfTeo';outer.setAttribute('aria-label','Assistant téléphonique');
  outer.style.cssText='position:fixed;inset:0;margin:0;padding:0;border:0;border-radius:0;width:100%;height:100%;max-width:100%;max-height:100%;overflow:hidden;background:#f4f7fc';
  const host=document.createElement('div'),root=host.attachShadow({mode:'open'});
  root.innerHTML='<div style="font:16px system-ui;padding:30px"><button type="button">‹ Accueil</button><p role="status">Ouverture du journal de Téo…</p></div>';
  root.querySelector('button').onclick=()=>outer.close();
  outer.append(host);document.body.append(outer);
  const lifecycle=new AbortController(), {signal}=lifecycle;
  let timer,subscription;
  const leave=()=>{if(outer.open)outer.close();outer.remove();if(signal.aborted)return;lifecycle.abort();clearInterval(timer);subscription?.unsubscribe()};
  outer.addEventListener('close',leave,{once:true});
  window.addEventListener('pagehide',leave,{once:true,signal});
  outer.showModal();
  timer=setInterval(()=>{if(actor()!==user||!outer.isConnected)leave()},1200);
  try{
   subscription=supabaseClient.auth.onAuthStateChange?.((e,s)=>{
    if(e==='SIGNED_OUT'||(s?.user?.id&&s.user.id!==user))leave();
   })?.data?.subscription;
   const call=async data=>{
    const auth=await supabaseClient.auth.getSession(), current=auth.data?.session;
    if(actor()!==user||!current?.access_token||current.user?.id!==user||signal.aborted){leave();throw Error('session')}
    const res=await fetch('/api/teo-journal',{method:'POST',headers:{authorization:'Bearer '+current.access_token,
     'content-type':'application/json'},cache:'no-store',redirect:'error',signal,body:JSON.stringify(data)});
    if(actor()!==user||signal.aborted){leave();throw Error('session')}
    if(!res.ok)throw Object.assign(Error('journal'),{status:res.status});
    return res.json();
   };
   const {mount}=await import('./teo/module.mjs?v=20261224-2');
   if(actor()!==user||signal.aborted)return leave();
   await mount({root,call,signal,leave,user});
  }catch{
   if(signal.aborted)return;
   root.innerHTML='<div style="font:16px system-ui;padding:30px"><button type="button">‹ Accueil</button><p>Le journal ne peut pas s’ouvrir. Actualise StopFlow et réessaie.</p></div>';
   root.querySelector('button').onclick=leave;
  }
 }
 window.stopflowTeo=Object.freeze({open,canOpen:()=>!!actor()});
})();
