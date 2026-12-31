/* Suivi d'une fiche. Pas de cache persistant, de copie des contacts ou du texte des notes. */
(function(root){
 'use strict';
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const stamp=new Intl.DateTimeFormat('fr-BE',{timeZone:'Europe/Brussels',day:'numeric',month:'long',year:'numeric'});
 const clock=new Intl.DateTimeFormat('fr-BE',{timeZone:'Europe/Brussels',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 function when(value){
  const date=new Date(value);
  return value&&Number.isFinite(date.getTime())?stamp.format(date)+' à '+clock.format(date).replace(':',' h '):'Date inconnue';
 }
 const channel=e=>e.via==='tablet'?(e.declared?'Tablette principale · prénom sélectionné':'Compte partagé'):
  ({personal:'Compte personnel',team:'Compte collectif',zenchef:'Import Zenchef',web:'Réservation en ligne',unknown:'Origine non renseignée'})[e.via]||'';
 const author=e=>e.author||({web:'En ligne',zenchef:'Zenchef',tablet:'Tablette principale'})[e.via]||'Auteur non renseigné';
 function changes(M,data,e){
  const a=e.before,b=e.after,out=[];
  if(!a||!b)return out;
  const change=(title,x,y)=>{if(x!==y)out.push({title,from:x,to:y})};
  const start=o=>M.local(o.starts_at);
  const day=o=>M.belgian(start(o).slice(0,10));
  const hm=t=>t.slice(11).replace(':',' h ');
  const end=o=>o.departure_explicit===false||!o.ends_at?'Non communiqué':
   hm(M.local(o.ends_at))+(M.local(o.ends_at).slice(0,10)===start(o).slice(0,10)?'':' · lendemain');
  const tables=o=>M.ids(o).map(id=>data.tables.find(t=>t.id===id)?.label||'Table archivée').sort((x,y)=>x.localeCompare(y,'fr',{numeric:true})).join(' + ')||'À placer';
  const room=o=>data.rooms.find(r=>r.id===o.room_id)?.name||'Salle archivée';
  const billing=o=>o.invoice_payment?'Sur facture':'Sur place';
  const state=o=>({arrived:'Arrivé',departed:'Parti'})[o.presence_state]||'Attendu';
  change('Couverts',a.covers,b.covers);
  change('Date',day(a),day(b));
  change('Arrivée prévue',hm(start(a)),hm(start(b)));
  change('Départ prévu',end(a),end(b));
  if(a.room_id!==b.room_id)change('Salle',room(a),room(b));
  if([...M.ids(a)].sort().join()!==[...M.ids(b)].sort().join()){
   if(tables(a)===tables(b))out.push({title:'Placement modifié'});
   else change('Tables',tables(a),tables(b));
  }
  change('Présence',state(a),state(b));
  change('Paiement',billing(a),billing(b));
  if(!!a.restomax_client_ready!==!!b.restomax_client_ready)out.push({title:b.restomax_client_ready?'Fiche Restomax indiquée en ordre':'Statut de la fiche Restomax réinitialisé'});
  if(e.note_changed)out.push({title:'Note modifiée'});
  if(e.contact_changed)out.push({title:'Coordonnées modifiées'});
  return out;
 }
 function timeline(M,data,events){
  const result=[];
  for(const e of events){
   const b=e.after;
   if(!b)continue;
   const cancelled=!e.created&&e.before?.status!=='cancelled'&&b.status==='cancelled';
   const diff=changes(M,data,e);
   if(!e.created&&!cancelled&&!diff.length)continue;
   const kind=e.created?'create':cancelled?'cancel':'edit';
   const action=e.created?'a pris cette réservation':cancelled?'a annulé la réservation':
    diff.length===1&&diff[0].title==='Présence'?
     (b.presence_state==='expected'?'a annulé le pointage':b.presence_state==='arrived'?'a enregistré l’arrivée':'a enregistré le départ'):'a modifié la réservation';
   const title=e.author?'<strong>'+esc(e.author)+'</strong> '+action:
     (e.created?'Réservation créée':cancelled?'Réservation annulée':'Réservation modifiée');
   const local=M.local(b.starts_at);
   const detail=e.created?'<p>'+esc(b.covers)+' couvert'+(b.covers===1?'':'s')+' · '+esc(M.belgian(local.slice(0,10)))+' à '+esc(local.slice(11,16).replace(':',' h '))+'</p>':
    diff.map(d=>'<div class="sf135-change"><span>'+esc(d.title)+'</span>'+(d.from==null?'':'<span class="sf135-values"><s>'+esc(d.from)+'</s><span aria-hidden="true">→</span><span class="sf93-sr-only"> devient </span><b>'+esc(d.to)+'</b></span>')+'</div>').join('');
   result.push('<li class="sf135-'+kind+'"><time datetime="'+esc(e.at)+'">'+esc(when(e.at))+
    '</time><div class="sf135-action">'+title+'</div>'+detail+'<small>'+esc(channel(e))+'</small></li>');
  }
  const first=events.find(e=>e.created);
  const origin=first?(first.author?'Prise par '+author(first):author(first)):'Prise initiale non renseignée';
  return '<details class="sf135-log"><summary><span><strong>'+esc(origin)+'</strong>'+
    (first?'<small>'+esc(when(first.at))+'</small>':'')+'</span><span class="sf135-open">Suivi'+(result.length?' · '+result.length:'')+'</span></summary>'+
    (result.length?'<ol aria-label="Suivi de la réservation, du plus récent au plus ancien">'+result.join('')+'</ol>':'<p>Aucun événement enregistré pour cette fiche.</p>')+'</details>';
 }
 function connect({S,M,rpc,ask,current}){
  let active=null,loaded=null,confirming=false;
  const tablet=()=>S.bookingAccess?.attribution?.mode==='tablet';
  const people=()=>S.bookingAccess?.attribution?.people||[];
  const valid=id=>Boolean(id&&people().some(p=>p.id===id));
  const context=()=>rpc('reservations_booking_context',{p_establishment_id:S.est});
  const fresh=a=>a?.can_view&&a?.can_manage&&a?.attribution?.mode==='tablet'&&a.timezone==='Europe/Brussels';
  function picker(target,label){
   if(!tablet())return '';
   const options=people().map(p=>'<option value="'+esc(p.id)+'"'+(p.id===target.operatorId?' selected':'')+'>'+esc(p.name)+'</option>').join('');
   return '<div class="sf135-picker"><label>'+label+' <select name="bookingOperator" class="input" required autocomplete="off" '+(S.busy?'disabled':'')+'>'+
    '<option value="" disabled'+(!valid(target.operatorId)?' selected':'')+'>Choisir mon prénom</option>'+options+'</select></label>'+
    '<small>'+(options?'Compte partagé · Choix obligatoire':'Aucun profil habilité. Vérifie les accès avec la direction.')+'</small></div>';
  }
  const panel=()=>S.bookingAccess?.attribution?'<div class="sf135-history" aria-live="polite">Lecture du suivi…</div>':'';
  function sync(node){
   const host=node.querySelector('.sf135-history'),id=S.selectedBooking;
   const b=host&&S.rows.find(x=>x.id===id);
   if(!b||S.loading)active=null;
   else{
    const key=JSON.stringify([S.key,S.seq,S.readSeq,id,b.version]);
    if(active?.key!==key){
     const request=active={key,host};
     const show=html=>{
      if(active!==request||!current(S.key))return;
      request.html=html;
      request.host.innerHTML=html;
     };
     rpc('reservations_service_history',{p_est:S.est,p_id:id}).then(items=>{
      if(!Array.isArray(items))throw Error();
      show(timeline(M,S.data,items));
     }).catch(()=>show('<button type="button" class="btn" data-service-action="retry-history">Suivi indisponible · Réessayer</button>'));
    }else{
     const expanded=active.host.querySelector('details')?.open;
     active.host=host;
     if(active.html)host.innerHTML=active.html;
     if(expanded&&host.querySelector('details'))host.querySelector('details').open=true;
    }
   }
   const target=S.form||S.placement;
   if(!target||!tablet()){loaded=null;return}
   if(loaded===target)return;
   loaded=target;
   // Refresh on each new form without replacing the form or losing keyboard focus.
   context().then(a=>{
    if(loaded!==target||target!==(S.form||S.placement)||!fresh(a)||S.busy)return;
    const same=JSON.stringify(people())===JSON.stringify(a.attribution.people);
    S.bookingAccess=a;
    if(same)return;
    if(!valid(target.operatorId))delete target.operatorId;
    const old=node.querySelector('.sf135-picker');
    if(old)old.outerHTML=picker(target,target===S.placement?'Placement par':target.id?'Modification par':'Prise par');
   }).catch(()=>{if(loaded===target)loaded=null});
  }
  function choose(el){
   if(el.name!=='bookingOperator')return false;
   const target=S.form||S.placement;
   if(target&&tablet()&&!S.busy)target.operatorId=valid(el.value)?el.value:'';
   return true;
  }
  function operator(target){
   if(!tablet())return undefined;
   if(!valid(target?.operatorId))throw {code:'22023',message:'BOOKING_OPERATOR_REQUIRED'};
   return target.operatorId;
  }
  // Returns false if cancelled, true for a personal account or a staff ID on the tablet.
  async function confirm(b,message,options,label){
   if(confirming)return false;
   confirming=true;
   const key=S.key,seq=S.seq;
   const live=()=>current(key)&&S.seq===seq&&!S.busy&&!S.pending&&S.selectedBooking===b.id&&S.detailOpen&&S.rows.some(x=>x.id===b.id&&x.version===b.version);
   try{
    if(!live())return false;
    if(tablet()){
     const a=await context();
     if(!live())return false;
     if(!fresh(a))throw {code:'42501'};
     S.bookingAccess=a;
     if(!people().length)throw {code:'22023',message:'BOOKING_OPERATOR_EMPTY'};
     options={...options,bookingPeople:people(),bookingLabel:label};
    }
    const value=await ask(message,options);
    if(!live()||!value)return false;
    return tablet()?operator({operatorId:value}):true;
   }finally{confirming=false}
  }
  function invalidate(){active=null;loaded=null}
  return {sync,panel,picker,operator,choose,confirm,invalidate};
 }
 const api={connect,changes,timeline,when};
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.stopflowBookingFollowup=api;
})(typeof window==='object'?window:globalThis);
