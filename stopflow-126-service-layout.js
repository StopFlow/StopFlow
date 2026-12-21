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
 function target(zone,shown,id,x,y,snap,view){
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
  // Coordinates stored by the RPC refer to the physical size. Hit testing uses
  // the enlarged, rotated table actually seen on the service plan.
  function axis(n,key,half,r,size,lo,hi){
   const value=align(n+half,key,r)-half;
   if(!view)return clamp(value,Math.max(0,r-half),size-half-Math.max(half,r));
   // At high magnification a table may start partly outside the view. Never
   // force a jump on the other axis, even if the table exceeds the viewport.
   const was=bounds(original)[key]-half;
   const lower=Math.min(was,lo+r-half),upper=Math.max(was,hi-r-half);
   return clamp(value,Math.max(-size,lower),Math.min(2*size-2*half,upper));
  }
  const px=axis(x,'x',w,dx,zone.width,view?.left,view?.right);
  const py=axis(y,'y',h,dy,zone.height,view?.top,view?.bottom);
  const overlaps=(e,gap)=>Math.abs(e.x-px-w)<dx+e.dx+gap&&Math.abs(e.y-py-h)<dy+e.dy+gap;
  const blocked=other.some(e=>overlaps(e,-3))||shown.some(e=>e.kind==='label'&&e.x!=null&&e.y!=null&&
   /emporter/i.test(e.properties?.label||'')&&overlaps(bounds(e),1));
  return {x:px,y:py,blocked};
 }
 const lockIcon=open=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="'+(open?'M8 10V7a5 5 0 0 1 9.9-1':'M7 10V7a5 5 0 0 1 10 0v3')+'M12 15v2"/></svg>';
 function connect({S,M,rootNode,rpc,render,refresh,ask,current,ropeMarkup,broadcast}){
  let draft=null,listener=null,cancelDrag=null,retained=null;
  // A local save can change the outermost table. Keep the current frame until
  // an explicit fit, a different service, or a newer revision from another device.
  const frameKey=(z,record)=>JSON.stringify([scope(),z.layout?.id,z.layout?.version,record?.revision||0]);
  const zone=()=>M.zones(S.data).find(z=>z.room.id===S.plan);
  const scope=()=>JSON.stringify([S.key,S.seq,S.day,S.period,S.plan]);
  const active=()=>!!draft&&draft.scope===scope()&&current(S.key);
  const permitted=()=>!!(S.access.can_manage_layouts&&S.bookingAccess.can_view&&current(S.key)&&S.serviceState.position_day===S.day&&
   !S.loading&&!S.form&&!S.placement&&!S.closureForm&&!S.pending&&!S.editor&&!S.physicalIntent&&S.tab==='service'&&!S.serviceState.hidden_plans.includes(S.plan));
  const changed=()=>active()&&JSON.stringify(entries(draft.map))!==draft.original;
  const name=()=>S.period==='midi'?'Midi':'Soir';
  function unbind(){listener?.abort();listener=null;cancelDrag=null}
  function reset(){unbind();draft=null}
  function decorate(z){
   const record=layer(S,z.room.id);
   if(retained&&retained.key!==frameKey(z,record))retained=null;
   const map=active()?draft.map:positions(z,record);
   const elements=M.serviceElements(apply(z,map));
   const frame=active()?draft.frame:retained?.frame||M.frame(elements);
   return {...z,elements,frame};
  }
  function controls(){
   const z=zone();
   if(!permitted()||!z?.layout||!z.elements.some(e=>e.kind==='table'&&e.x!=null))return '';
   // Use one native click. A synthetic pointer-up click can hit the control
   // just rendered under the finger a second time on compact screens.
   const btn=(act,html,aria,cls='',disabled=false)=>'<button type="button" data-sf73-common-tap="1" class="btn sf126-btn '+cls+'" data-service-action="layout-'+act+'" aria-label="'+aria+'" title="'+aria+'" '+(S.busy||disabled?'disabled':'')+'>'+html+'</button>';
   if(active()){
    return '<div class="sf126-controls">'+btn('undo','↶','Annuler le dernier déplacement','sf126-undo',!draft.undo.length)+
     btn('original','Plan initial','Reprendre le plan initial pour ce service','sf126-original',!draft.map.size)+
     btn('cancel','Annuler','Quitter sans enregistrer')+
     btn('lock',lockIcon(true)+'<span>'+(S.busy?'Enregistrement…':'Verrouiller')+'</span>','Verrouiller et enregistrer le plan du '+name().toLowerCase(),'sf126-save',!!draft.conflict)+'</div>';
   }
   const all=S.period==='tous';
   const label=all?'Plan verrouillé. Sélectionnez Midi ou Soir pour déplacer les tables.':'Déverrouiller le plan du '+name().toLowerCase();
   return btn('open',lockIcon(false)+'<span>'+(all?'Plan verrouillé':name())+'</span>',label,'sf126-open'+(all?' sf126-all':''));
  }
  function explainService(){
   const node=rootNode?.();
   if(!node||node.querySelector('.sf126-info'))return;
   const info=document.createElement('dialog');
   info.className='sf97-dialog sf126-info';
   info.setAttribute('aria-labelledby','sf126-info-title');
   info.setAttribute('aria-describedby','sf126-info-text');
   info.innerHTML='<h2 id="sf126-info-title">'+lockIcon(false)+' Plan verrouillé en vue « Tous »</h2>'+
    '<p id="sf126-info-text">Pour déplacer les tables, sélectionnez d’abord <strong>Midi</strong> ou <strong>Soir</strong> en haut de l’écran, puis cliquez à nouveau sur le cadenas.</p>'+
    '<div class="sf97-actions"><button type="button" data-sf73-common-tap="1" class="btn primary" autofocus>Compris</button></div>';
   const dismiss=()=>info.close();
   info.querySelector('button').onclick=dismiss;
   info.addEventListener('close',()=>info.remove(),{once:true});
   const onBackdrop=e=>{
    if(e.target!==info)return false;
    const r=info.getBoundingClientRect();
    return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;
   };
   let outside=false;
   info.addEventListener('pointerdown',e=>{outside=onBackdrop(e)});
   info.addEventListener('click',e=>{if(outside&&onBackdrop(e))dismiss();outside=false});
   node.appendChild(info);
   try{info.showModal()}catch{info.remove();root.alert(info.querySelector('p').textContent)}
  }
  let status='',statusScope='';
  function updateHint(){
   const line=rootNode?.()?.querySelector('.sf93-drag-hint');
   if(line)line.textContent=hint();
  }
  function notice(message){
   const id=scope();
   if(message===status&&id===statusScope)return;
   const update=!!message||!!status;
   status=message;statusScope=id;
   if(update)updateHint();
  }
  function remote(record){
   if(!active()||record.room_id!==S.plan||record.period!==S.period||record.revision<=draft.revision)return;
   // An identical committed snapshot can also be the acknowledgement of a lost response.
   draft.conflict=JSON.stringify(entries(positions(draft.zone,record)))!==JSON.stringify(entries(draft.map));
   if(!draft.conflict){
    // Identical coordinates: future edits now start from this exact server version.
    draft.revision=record.revision;
    draft.original=JSON.stringify(entries(draft.map));
    draft.message='Cette disposition est enregistrée. Verrouillez pour terminer.';
   }
   const lock=rootNode?.()?.querySelector('.sf126-save');
   if(lock)lock.disabled=draft.conflict;
   updateHint();
  }
  const conflictHint='Le plan a changé ailleurs. Vos déplacements restent ici. Cliquez sur Annuler pour recharger.';
  function hint(){
   if(active()&&draft.conflict)return conflictHint;
   if(status&&statusScope===scope()&&(!active()||!draft.message))return status;
   if(active())return name()+' · '+M.belgian(S.day)+' — '+(draft.message||'Déplacez les tables. Verrouillez pour enregistrer.');
   const records=S.serviceState.position_day===S.day?S.serviceState.service_positions||[]:[];
   const plan=zone();
   if(retained?.saved&&plan&&retained.key===frameKey(plan,layer(S,S.plan)))return 'Plan du '+name().toLowerCase()+' · '+M.belgian(S.day)+' · Enregistré et verrouillé.';
   const has=p=>records.some(r=>r.room_id===S.plan&&r.period===p&&plan&&positions(plan,r).size>0);
   if(S.period==='tous'&&(has('midi')||has('soir')))return 'Plan habituel. Sélectionnez '+(has('midi')&&has('soir')?'Midi ou Soir':has('midi')?'Midi':'Soir')+' pour voir la disposition du service.';
   if(has(S.period))return 'Plan du '+name().toLowerCase()+' · '+M.belgian(S.day)+' · Tables verrouillées.';
   return S.bookingAccess.can_manage?'Pincez pour zoomer, glissez le fond pour naviguer. Appui long sur un nom pour déplacer une réservation.':'Touchez une table pour consulter ses réservations.';
  }
  function fit(){if(!active())retained=null}
  function open(){
   if(active()||!permitted())return;
   if(S.period==='tous'){explainService();return}
   if(!['midi','soir'].includes(S.period))return;
   const z=zone();if(!z?.layout)return;
   const record=layer(S,S.plan),map=positions(z,record);
   const full=decorate(z).frame;
   if(retained)retained.saved=false;
   draft={scope:scope(),zone:z,map,original:JSON.stringify(entries(map)),undo:[],frame:full,revision:record?.revision||0,message:''};
   S.selected=[];S.selectedBooking='';S.tableBookings=null;S.dragBooking='';S.detailOpen=false;
   render();
  }
  function remember(){
   draft.undo.push(new Map(draft.map));if(draft.undo.length>100)draft.undo.shift();draft.message='';
  }
  async function save(){
   if(!active()||!permitted()||S.busy)return;
   const d=draft;
   if(d.conflict)return;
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
    retained={key:frameKey(d.zone,reply),frame:d.frame,saved:true};
    S.busy=false;reset();render();
    broadcast?.postMessage({kind:'service-positions',day:S.day,room:S.plan});
   }catch(e){
    if(d!==draft||!active())return;
    S.busy=false;
    const conflict=e.code==='40001';
    d.message=conflict?conflictHint:e.code==='42501'?'Accès refusé. Annulez pour recharger vos droits.':'Enregistrement non confirmé. Vos déplacements restent à l’écran. Réessayez de verrouiller.';
    d.conflict=conflict;render();
   }
  }
  async function action(a){
   if(S.busy)return;
   if(a==='layout-open'){open();return}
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
   const tracking={...opts,capture:true,passive:false};
   const panel=surface.closest('.sf93-plan');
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
   function viewport(id){
    const svg=surface.ownerSVGElement,ctm=surface.getScreenCTM();
    if(!svg||!ctm)return;
    const rect=svg.getBoundingClientRect(),inv=ctm.inverse();
    // Invert the rendered viewport, including the extra space left by xMidYMid meet.
    const a=new DOMPoint(rect.left,rect.top).matrixTransform(inv);
    const b=new DOMPoint(rect.right,rect.bottom).matrixTransform(inv);
    if(![a.x,a.y,b.x,b.y].every(Number.isFinite)||a.x>=b.x||a.y>=b.y)return;
    const linked=S.rows.some(row=>M.inService(row,S.period)&&M.occupies(row)&&M.ids(row).length>1&&M.ids(row).includes(id));
    const pad=linked?25:9; // allow for the cord around adjacent tables or just the chairs
    return {left:a.x+pad,top:a.y+pad,right:b.x-pad,bottom:b.y-pad};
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
    drag.point=target(z,drag.shown,drag.id,drag.x+p.x-drag.start.x,drag.y+p.y-drag.start.y,true,drag.view);
    if(!frame)frame=requestAnimationFrame(preview);
   }
   function end(e,accept){
    if(!drag||e&&drag.pointer!==e.pointerId)return;
    if(accept)move(e);
    const g=drag;drag=null;
    if(frame){cancelAnimationFrame(frame);frame=0}
    g.el.classList.remove('sf126-dragging','sf126-blocked');
    try{panel?.releasePointerCapture(g.pointer)}catch{}
    if(!live())return;
    if(accept&&g.point&&!g.point.blocked)commit(g.id,g.point);
    paint(g.el,g.id,null);
    if(!d.conflict)tell(accept&&g.point?.blocked?'Emplacement occupé. La table est revenue à sa place.':'');
   }
   cancelDrag=()=>end(null,false);
   surface.addEventListener('pointerdown',e=>{
    if(drag){end(null,false);return}
    const el=e.target.closest?.('[data-service-table]');
    if(!el||e.button!==0||e.isPrimary===false||!live())return;
    const id=el.dataset.serviceTable,base=d.map.get(id)||z.elements.find(t=>t.table_id===id),start=at(e);
    if(!base||!start)return;
    e.preventDefault();e.stopPropagation();
    // Capture on the stable HTML panel. Continue tracking on window if the
    // browser declines capture or changes the SVG hit target during a drag.
    try{panel?.setPointerCapture(e.pointerId)}catch{}
    drag={el,id,start,x:Number(base.x),y:Number(base.y),pointer:e.pointerId,clientX:e.clientX,clientY:e.clientY,shown:displayed(),view:viewport(id)};
    el.classList.add('sf126-dragging');surface.appendChild(el);
   },opts);
   window.addEventListener('pointermove',e=>{
    if(!drag||drag.pointer!==e.pointerId)return;
    if(e.pointerType==='mouse'&&e.buttons===0){end(e,false);return}
    if(e.cancelable)e.preventDefault();
    move(e);
   },tracking);
   window.addEventListener('pointerup',e=>end(e,true),tracking);
   window.addEventListener('pointercancel',e=>end(e,false),tracking);
   window.addEventListener('blur',cancelDrag,opts);
   document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelDrag()},opts);
   surface.addEventListener('touchmove',e=>{if(drag&&e.cancelable)e.preventDefault()},{...opts,passive:false});
   surface.addEventListener('contextmenu',e=>e.preventDefault(),opts);
   surface.addEventListener('keydown',e=>{
    if(e.key==='Escape'){end(null,false);return}
    const el=e.target.closest?.('[data-service-table]'),delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!delta||!el||!live()||drag)return;
    e.preventDefault();
    const id=el.dataset.serviceTable,base=d.map.get(id)||z.elements.find(t=>t.table_id===id),step=e.shiftKey?10:2;
    const pt=target(z,displayed(),id,Number(base.x)+delta[0]*step,Number(base.y)+delta[1]*step,false,viewport(id));
    if(!pt||pt.blocked){tell('Emplacement occupé.');return}
    commit(id,pt);paint(el,id,null);tell('');
   },opts);
   listener.signal.addEventListener('abort',()=>{if(frame)cancelAnimationFrame(frame);drag=null},{once:true});
  }
  return {active,changed,reset,decorate,controls,hint,notice,remote,action,bind,unbind,fit,cancelDrag:()=>cancelDrag?.()};
 }
 const moduleApi={connect,layer,entries,positions,apply,target};
 if(typeof module==='object'&&module.exports)module.exports=moduleApi;else root.stopflowServiceLayout=moduleApi;
})(typeof window==='object'?window:globalThis);
