/* Service-specific table positions. This layer has no booking or physical editor writes. */
(function(root){
 'use strict';
 function layer(s,room){
  const state=s.serviceState;
  if(state.position_day!==s.day||!['midi','soir'].includes(s.period))return null;
  return state.service_positions?.find(v=>v.room_id===room&&v.period===s.period)||null;
 }
 function positions(zone,record){
  const result=new Map();
  if(!zone.layout||record?.layout_id!==zone.layout.id||record.layout_version!==zone.layout.version)return result;
  const active=new Set(zone.tables.map(t=>t.id));
  for(const p of record.positions||[])if(active.has(p.table_id)&&Number.isFinite(p.x)&&Number.isFinite(p.y))
    result.set(p.table_id,{x:p.x,y:p.y});
  return result;
 }
 function entries(map){
  return Array.from(map,([table_id,p])=>({table_id,x:p.x,y:p.y})).sort((a,b)=>a.table_id.localeCompare(b.table_id));
 }
 function apply(zone,map){
  return zone.elements.map(e=>e.kind==='table'&&map.has(e.table_id)?{...e,...map.get(e.table_id)}:e);
 }
 function bounds(e){
  const w=Number(e.width),h=Number(e.height),a=Number(e.rotation||0)*Math.PI/180;
  const c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
  return {x:Number(e.x)+w/2,y:Number(e.y)+h/2,dx:(w*c+h*s)/2,dy:(w*s+h*c)/2};
 }
 function target(zone,shown,id,x,y,snap){
  const element=zone.elements.find(e=>e.kind==='table'&&e.table_id===id);
  const original=shown.find(e=>e.kind==='table'&&e.table_id===id);
  if(!element||!original||![x,y].every(Number.isFinite))return null;
  const {dx,dy}=bounds(original),w=Number(element.width)/2,h=Number(element.height)/2;
  const other=shown.filter(e=>e.kind==='table'&&e.table_id!==id&&e.x!=null&&e.y!=null).map(bounds);
  function align(n,axis,r){
   let best=n,dist=5;
   if(snap)for(const e of other){
    const gap=r+e['d'+axis]+8;
    for(const k of [e[axis],e[axis]-gap,e[axis]+gap]){
     const d=Math.abs(k-n);if(d<dist){dist=d;best=k}
    }
   }
   return best;
  }
  const clamp=(n,min,max)=>Math.round(Math.max(min,Math.min(max,n))*100)/100;
  const px=clamp(align(x+w,'x',dx)-w,Math.max(0,dx-w),zone.width-w-Math.max(w,dx));
  const py=clamp(align(y+h,'y',dy)-h,Math.max(0,dy-h),zone.height-h-Math.max(h,dy));
  const blocked=other.some(e=>Math.abs(e.x-px-w)<dx+e.dx-3&&Math.abs(e.y-py-h)<dy+e.dy-3);
  return {x:px,y:py,blocked};
 }
 const lockIcon=open=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="'+(open?'M8 10V7a5 5 0 0 1 9.9-1':'M7 10V7a5 5 0 0 1 10 0v3')+'M12 15v2"/></svg>';
 function connect({S,M,rootNode,rpc,render,refresh,ask,current,ropeMarkup,broadcast}){
  let draft=null,listener=null,choosing=false;
  const zone=()=>M.zones(S.data).find(z=>z.room.id===S.plan);
  const scope=()=>JSON.stringify([S.key,S.seq,S.day,S.period,S.plan]);
  const active=()=>!!draft&&draft.scope===scope()&&current(S.key);
  const permitted=()=>!!(S.access.can_manage_layouts&&S.bookingAccess.can_view&&current(S.key)&&S.serviceState.position_day===S.day&&
   !S.loading&&!S.form&&!S.placement&&!S.closureForm&&!S.pending&&!S.editor&&!S.physicalIntent&&S.tab==='service'&&!S.serviceState.hidden_plans.includes(S.plan));
  const changed=()=>active()&&JSON.stringify(entries(draft.map))!==draft.original;
  const name=()=>S.period==='midi'?'Midi':'Soir';
  function unbind(){listener?.abort();listener=null}
  function reset(){unbind();draft=null;choosing=false}
  function decorate(z){
   const map=active()?draft.map:positions(z,layer(S,z.room.id));
   const elements=M.serviceElements(apply(z,map));
   let frame=M.frame(elements);
   if(active())frame=draft.frame;
   return {...z,elements,frame};
  }
  function controls(){
   const z=zone();
   if(!permitted()||!z?.layout||!z.elements.some(e=>e.kind==='table'&&e.x!=null))return '';
   const btn=(act,html,aria,cls='',disabled=false)=>'<button type="button" class="btn sf126-btn '+cls+'" data-service-action="layout-'+act+'" aria-label="'+aria+'" title="'+aria+'" '+(S.busy||disabled?'disabled':'')+'>'+html+'</button>';
   if(active()){
    return '<div class="sf126-controls">'+btn('undo','↶','Annuler le dernier déplacement','sf126-undo',!draft.undo.length)+
     btn('original','Plan initial','Reprendre le plan initial pour ce service','sf126-original',!draft.map.size)+
     btn('cancel','Annuler','Quitter sans enregistrer')+
     btn('lock',lockIcon(true)+'<span>'+(S.busy?'Enregistrement…':'Verrouiller')+'</span>','Verrouiller et enregistrer le plan du '+name().toLowerCase(),'sf126-save')+'</div>';
   }
   if(choosing&&S.period==='tous')return '<div class="sf126-controls">'+btn('midi','Midi','Déverrouiller le plan du midi')+btn('soir','Soir','Déverrouiller le plan du soir')+btn('cancel','×','Fermer le choix du service')+'</div>';
   const label=S.period==='tous'?'Choisir le service à déverrouiller':'Déverrouiller le plan du '+name().toLowerCase();
   return btn('open',lockIcon(false)+'<span>'+(S.period==='tous'?'Déplacer les tables':name())+'</span>',label,'sf126-open');
  }
  function hint(){
   if(active())return name()+' · '+M.belgian(S.day)+' — '+(draft.message||'Glissez les tables, puis verrouillez pour enregistrer.');
   if(choosing&&S.period==='tous')return 'Choisissez le service à aménager pour le '+M.belgian(S.day)+'.';
   const records=S.serviceState.position_day===S.day?S.serviceState.service_positions||[]:[];
   const plan=zone();
   const has=p=>records.some(r=>r.room_id===S.plan&&r.period===p&&plan&&positions(plan,r).size>0);
   if(S.period==='tous'&&(has('midi')||has('soir')))return 'Plan habituel. Sélectionnez '+(has('midi')&&has('soir')?'Midi ou Soir':has('midi')?'Midi':'Soir')+' pour voir la disposition du service.';
   if(has(S.period))return 'Plan du '+name().toLowerCase()+' · '+M.belgian(S.day)+' · Tables verrouillées.';
   return '';
  }
  function open(){
   if(!permitted())return;
   if(S.period==='tous'){choosing=true;render();return}
   const z=zone();if(!z?.layout)return;
   const record=layer(S,S.plan),map=positions(z,record);
   const full=M.frame([{x:0,y:0,width:z.width,height:z.height,rotation:0}]);
   draft={scope:scope(),zone:z,map,original:JSON.stringify(entries(map)),undo:[],frame:full,revision:record?.revision||0,message:''};
   S.selected=[];S.selectedBooking='';S.tableBookings=null;S.dragBooking='';S.detailOpen=false;
   S.notice='';S.error='';S.planZoom=1;choosing=false;render();
  }
  function remember(){
   draft.undo.push(new Map(draft.map));if(draft.undo.length>100)draft.undo.shift();draft.message='';
  }
  async function save(){
   if(!active()||!permitted()||S.busy)return;
   const d=draft;
   if(!changed()){reset();render();return}
   const layout=d.zone.layout,coords=entries(d.map);
   const args={p_est:S.est,p_day:S.day,p_period:S.period,p_room:S.plan,p_layout:layout.id,p_version:layout.version,p_revision:d.revision,p_positions:coords};
   S.busy=true;d.message='Enregistrement en cours…';render();
   try{
    const reply=await rpc('reservations_service_positions_save',args);
    if(!active()||d!==draft)return;
    if(!Number.isSafeInteger(reply?.revision)||reply.revision<=d.revision)throw Error('UNCONFIRMED');
    const keep=(S.serviceState.service_positions||[]).filter(r=>r.room_id!==S.plan||r.period!==S.period);
    S.serviceState.service_positions=[...keep,{room_id:S.plan,period:S.period,layout_id:layout.id,layout_version:layout.version,revision:reply.revision,positions:coords}];
    S.busy=false;reset();S.notice='Plan du '+name().toLowerCase()+' enregistré et verrouillé.';render();
    broadcast?.postMessage({kind:'service-positions',day:S.day,room:S.plan});
   }catch(e){
    if(d!==draft||!active())return;
    S.busy=false;
    const conflict=e.code==='40001';
    d.message=conflict?'Le plan a changé. Annulez puis actualisez pour relire la version enregistrée.':e.code==='42501'?'Accès refusé. Annulez pour recharger vos droits.':'Enregistrement non confirmé. Vos déplacements restent à l’écran. Réessayez de verrouiller.';
    d.conflict=conflict;render();
   }
  }
  async function action(a){
   if(S.busy)return;
   if(a==='layout-open'){open();return}
   if(a==='layout-midi'||a==='layout-soir'){
    if(S.period!=='tous'||!choosing||!permitted())return;
    S.period=a.slice(7);S.planTime=S.period==='midi'?'12:00':'19:00';open();return;
   }
   if(a==='layout-cancel'){
    const d=draft;
    if(changed()&&!await ask('Abandonner les déplacements de ce service ?'))return;
    if(d!==draft||S.busy)return;
    reset();if(d?.conflict){await refresh();return}render();return;
   }
   if(!active())return;
   if(a==='layout-lock'){await save();return}
   if(a==='layout-undo'&&draft.undo.length){draft.map=draft.undo.pop();draft.message='';render();return}
   if(a==='layout-original'&&draft.map.size){remember();draft.map.clear();draft.message='Plan initial rétabli. Verrouillez pour enregistrer.';render()}
  }
  function bind(node){
   unbind();
   if(!active()||S.busy)return;
   const surface=node.querySelector('[data-sf126-surface]'),ropes=surface?.querySelector('[data-sf126-ropes]');
   if(!surface||!ropes)return;
   const d=draft,z=d.zone,overlay=node.querySelector('.sf93-drag-hint');
   listener=new AbortController();
   const opts={signal:listener.signal};
   let drag=null,frame=0;
   const displayed=()=>M.serviceElements(apply(z,d.map));
   const tell=message=>{d.message=message;if(overlay)overlay.textContent=hint()};
   const live=()=>d===draft&&active()&&permitted()&&!S.busy;
   function paint(el,id,point){
    const map=new Map(d.map);if(point)map.set(id,point);
    const elements=M.serviceElements(apply(z,map)),e=elements.find(t=>t.table_id===id);
    el.setAttribute('transform','translate('+e.x+' '+e.y+') rotate('+Number(e.rotation||0)+' '+e.width/2+' '+e.height/2+')');
    el.classList.toggle('sf126-blocked',!!point?.blocked);
    const links=M.servicePlan({...z,elements},S.rows,S.day,S.period).links;
    ropes.innerHTML=ropeMarkup(links);
   }
   function commit(id,pt){
    const base=z.elements.find(t=>t.table_id===id),before=d.map.get(id)||base;
    if(Math.abs(pt.x-Number(before.x))<.01&&Math.abs(pt.y-Number(before.y))<.01)return;
    remember();
    if(pt.x===Number(base.x)&&pt.y===Number(base.y))d.map.delete(id);
    else d.map.set(id,{x:pt.x,y:pt.y});
    node.querySelector('.sf126-undo').disabled=!d.undo.length;
    node.querySelector('.sf126-original').disabled=!d.map.size;
   }
   function at(e){
    const matrix=surface.getScreenCTM();if(!matrix)return null;
    return new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
   }
   function preview(){
    frame=0;if(!drag||!live())return;
    paint(drag.el,drag.id,drag.point);
   }
   function move(e){
    if(!drag||drag.pointer!==e.pointerId||!live())return;
    const p=at(e);if(!p)return;
    if(!drag.moved&&Math.hypot(e.clientX-drag.clientX,e.clientY-drag.clientY)<3)return;
    drag.moved=true;
    drag.point=target(z,drag.shown,drag.id,drag.x+p.x-drag.start.x,drag.y+p.y-drag.start.y,true);
    if(!frame)frame=requestAnimationFrame(preview);
   }
   function end(e,accept){
    if(!drag||e&&drag.pointer!==e.pointerId)return;
    if(accept)move(e);
    const g=drag;drag=null;
    if(frame){cancelAnimationFrame(frame);frame=0}
    g.el.classList.remove('sf126-dragging','sf126-blocked');
    try{surface.releasePointerCapture(g.pointer)}catch{}
    if(!live())return;
    if(accept&&g.point&&!g.point.blocked)commit(g.id,g.point);
    paint(g.el,g.id,null);
    if(!d.conflict)tell(accept&&g.point?.blocked?'Emplacement occupé. La table est revenue à sa place.':'');
   }
   surface.addEventListener('pointerdown',e=>{
    if(drag){end(null,false);return}
    const el=e.target.closest?.('[data-service-table]');
    if(!el||e.button!==0||e.isPrimary===false||!live())return;
    const id=el.dataset.serviceTable,base=d.map.get(id)||z.elements.find(t=>t.table_id===id),start=at(e);
    if(!base||!start)return;
    e.preventDefault();e.stopPropagation();
    try{surface.setPointerCapture(e.pointerId)}catch{return}
    drag={el,id,start,x:Number(base.x),y:Number(base.y),pointer:e.pointerId,clientX:e.clientX,clientY:e.clientY,shown:displayed()};
    el.classList.add('sf126-dragging');surface.appendChild(el);
   },opts);
   surface.addEventListener('pointermove',move,opts);
   surface.addEventListener('pointerup',e=>end(e,true),opts);
   for(const type of ['lostpointercapture','pointercancel'])surface.addEventListener(type,e=>end(e,false),opts);
   surface.addEventListener('touchmove',e=>{if(drag&&e.cancelable)e.preventDefault()},{...opts,passive:false});
   surface.addEventListener('contextmenu',e=>e.preventDefault(),opts);
   surface.addEventListener('keydown',e=>{
    if(e.key==='Escape'){end(null,false);return}
    const el=e.target.closest?.('[data-service-table]'),delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!delta||!el||!live()||drag)return;
    e.preventDefault();
    const id=el.dataset.serviceTable,base=d.map.get(id)||z.elements.find(t=>t.table_id===id),step=e.shiftKey?10:2;
    const pt=target(z,displayed(),id,Number(base.x)+delta[0]*step,Number(base.y)+delta[1]*step,false);
    if(!pt||pt.blocked){tell('Emplacement occupé.');return}
    commit(id,pt);paint(el,id,null);tell('');
   },opts);
   listener.signal.addEventListener('abort',()=>{if(frame)cancelAnimationFrame(frame);drag=null},{once:true});
  }
  return {active,changed,reset,decorate,controls,hint,action,bind,unbind,choosing:()=>choosing};
 }
 const moduleApi={connect,layer,entries,positions,apply,target};
 if(typeof module==='object'&&module.exports)module.exports=moduleApi;else root.stopflowServiceLayout=moduleApi;
})(typeof window==='object'?window:globalThis);
