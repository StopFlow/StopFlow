/* Service adapter for existing authenticated StopFlow. No fixture/backend fallback. */
(function(){'use strict';if(window.stopflowService?.active)return;const M=window.stopflowServiceModel;if(!M)return;
 const S={showCancelled:false,key:'',actor:'',est:'',day:'',period:'tous',planTime:'12:00',rows:[],groups:[],access:{},bookingAccess:{},data:{rooms:[],tables:[],layouts:[],elements:[]},loading:false,error:'',notice:'',form:null,choices:[],checked:'',selected:[],selectedBooking:'',revealBooking:'',inlineBooking:false,tableFocus:null,openNote:'',detailOpen:false,search:'',expanded:false,tab:'service',client:null,pending:null,physicalIntent:null,busy:false,seq:0,editor:null,plan:'',planZoom:1,readSeq:0,serviceState:{closures:[],hidden_plans:[],can_close:false},placement:null,tableBookings:null,dragBooking:'',closureForm:null};
 const root=()=>document.getElementById('sf93Service'),context=()=>window.stopflowReservations?.bookingContext?.(),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const key=()=> 'sf93-intent:'+S.key,uid=()=>crypto.randomUUID(),current=k=>k===S.key&&context()?.actor===S.actor&&context()?.establishmentId===S.est;
 const error=e=>blockError(e)||defaultError(e);
 const defaultError=e=>e?.message==='BOOKING_OPERATOR_EMPTY'?'Aucune personne autorisée. Vérifiez les accès avec la direction.':e?.message==='BOOKING_OPERATOR_CONFLICT'?'Cet envoi est déjà attribué à une autre personne. Relisez la réservation.':e?.message==='BOOKING_OPERATOR_REQUIRED'?'Choisissez votre prénom pour enregistrer.':e?.message==='BOOKING_OPERATOR_INVALID'?'Ce prénom n’est plus disponible. Choisissez à nouveau.':e?.code==='23514'&&e?.message?.includes('SERVICE_CLOSED')?'Ce service est fermé. Votre saisie est conservée.':e?.code==='23514'&&e?.message?.includes('MANUAL_RECONFIRM')?'Ce placement partagé doit être confirmé à nouveau après changement du créneau ou des couverts.':e?.code==='23P01'?'Une table de ce choix vient d’être prise. Votre saisie est conservée ; recherchez une autre possibilité.':e?.code==='40001'?'La version a changé : relisez avant de corriger, sans perdre votre saisie.':e?.code==='42501'?'Action non autorisée pour ce compte.':['22023','23514','23505','22P02'].includes(e?.code)?'Vérifiez téléphone, coordonnées, capacité et créneau.':'Résultat non confirmé. Vérifiez le même envoi avant toute nouvelle intention.';
 async function rpc(name,args,signal){const k=S.key,epoch=S.seq;if(!current(k))throw {code:'42501'};const request=supabaseClient.rpc(name,args);const {data,error:e}=await(signal&&request.abortSignal?request.abortSignal(signal):request);if(!current(k)||epoch!==S.seq)throw {code:'42501'};if(e)throw e;return data}
 const broadcast=typeof BroadcastChannel==='function'?new BroadcastChannel('stopflow-service-changes'):null;
 const beginEditor=room=>{const E=window.stopflowPlanEditor;if(!E)throw {code:'EDITOR_UNAVAILABLE'};const fresh=E.create(S.data,S.groups,S.key);fresh.access=S.access;const ref=window.stopflowPlanReference,prepared=ref&&S.data.rooms.find(r=>r.name.toLocaleLowerCase()===ref.name.toLocaleLowerCase()||r.description?.includes('Référence L’Union du 21/11/2026'));if(ref&&S.access.can_manage_rooms&&S.access.can_manage_tables&&!prepared)E.prepareReference(fresh,ref,uid);else if(prepared)E.setRoom(fresh,prepared.id);else if(room)E.setRoom(fresh,room);return E.restore(fresh,sessionStorage);};
 function choosePlan(ids){const room=S.data.tables.find(t=>ids.includes(t.id))?.room_id;if(room&&!S.serviceState.hidden_plans.includes(room)&&room!==S.plan){S.plan=room;S.planZoom=1;}}
 const ask=(message,options)=>window.stopflowDialogs?.confirm(message,options)||Promise.resolve(false);
 const follow=window.stopflowBookingFollowup?.connect({S,M,rpc,ask,current});
 const operator=d=>{
  if(S.bookingAccess?.attribution?.mode==='tablet'&&!follow)throw {code:'42501'};
  return follow?.operator(d);
 };
 const authorize=(b,msg,opts,label)=>follow?follow.confirm(b,msg,opts,label):S.bookingAccess?.attribution?.mode==='tablet'?false:ask(msg,opts);
 const presence=b=>b.presence_state==='departed'?'Parti':b.presence_state==='arrived'?'Arrivé':'Attendu';
 const button=(a,t,id='')=>`<button type="button" class="btn" data-service-action="${a}" data-id="${esc(id)}" ${S.busy?'disabled':''}>${esc(t)}</button>`;
 const layout=window.stopflowServiceLayout?.connect({S,M,rootNode:root,rpc,render,refresh,ask,current,ropeMarkup,broadcast});
 const planSync=layout&&window.stopflowServiceSync?.connect({S,rootNode:root,current,rpc,layout,redraw:redrawPlan,onBlocks:refreshBlocks});
 // Keep search, list scroll, booking selection, zoom controls and service toolbar intact.
 function redrawPlan(){
  const node=root(),svg=node?.querySelector('.sf93-floor svg[data-sf127-camera]');
  if(!svg||layout.active())return;
  if(S.period!=='tous'){
   const content=document.createElement('template');
   content.innerHTML=commonPlan();
   const replacement=content.content.querySelector('svg[data-sf127-camera]');
   const focus=svg.contains(document.activeElement)?document.activeElement.dataset.serviceTable:null;
   camera?.unbind();
   svg.replaceWith(replacement);
   camera?.bind(node);
   if(focus)Array.from(replacement.querySelectorAll('[data-service-table]')).find(el=>el.dataset.serviceTable===focus)?.focus({preventScroll:true});
  }
  const line=node.querySelector('.sf93-drag-hint');
  if(line)line.textContent=layout.hint();
 }
 function dirty(){return Boolean(layout?.changed()||S.placement||S.closureForm||S.pending||S.physicalIntent||S.form?.dirty||S.editor&&(window.stopflowPlanEditor.dirty(S.editor)||S.editor.groupEditing||S.editor.pending||S.editor.busy))}
 async function leave(){const identity=S.key,epoch=S.seq,form=S.form,editor=S.editor;if(S.busy)return false;if(S.pending||S.physicalIntent||S.editor?.pending||S.editor?.busy){S.error='Un envoi est à vérifier avant de quitter.';render();return false}if(dirty()&&!await ask(S.editor?'Quitter l’éditeur en conservant le brouillon local ?':'Abandonner les modifications non enregistrées ?'))return false;if(identity!==S.key||epoch!==S.seq||form!==S.form||editor!==S.editor)return false;layout?.reset();if(S.editor)window.stopflowPlanEditor.persist(S.editor,sessionStorage);S.form=null;S.editor=null;S.placement=null;S.closureForm=null;return true}
 function tableLabel(id){const t=S.data.tables.find(x=>x.id===id),r=S.data.rooms.find(x=>x.id===t?.room_id);return (t?.label||'Table archivée')+' · '+(r?.name||'Zone inconnue')}
 // Reservation gestures are confined to the guest label. Editor and empty-plan gestures stay separate.
 let stopBookingGesture=null,cancelBookingGesture=null,suppressBookingClick=false,suppressTimer=null;
 const camera=window.stopflowPlanCamera?.connect({S,layout,cancelBooking:()=>cancelBookingGesture?.()});
 function bindBookingGesture(node){if(!node.addEventListener||S.editor)return;let g=null;const controller=new AbortController(),opt={signal:controller.signal};
  const hint=()=>node.querySelector('.sf93-drag-hint');
  function cancel(){if(g){clearTimeout(g.timer);try{node.releasePointerCapture(g.pointer);}catch{}g=null;}node.querySelectorAll?.('.sf93-drop-target').forEach(n=>n.classList.remove('sf93-drop-target'));const h=hint();if(h)h.textContent='Touchez un nom pour marquer l’arrivée ou une table libre pour l’utiliser. Appui long sur un nom du plan pour déplacer la réservation.';}
  function suppress(){suppressBookingClick=true;clearTimeout(suppressTimer);suppressTimer=setTimeout(()=>suppressBookingClick=false,500);}
  const valid=()=>g&&current(g.key)&&S.seq===g.epoch&&S.readSeq===g.read&&S.plan===g.room&&!S.busy&&!S.pending&&!S.form&&!S.placement&&!S.closureForm&&S.bookingAccess.can_manage;
  node.addEventListener('pointerdown',e=>{if(g){cancel();return;}const grip=e.target.closest?.('[data-booking-grip]');if(!grip||!S.bookingAccess.can_manage||S.busy||S.pending||S.loading||S.form||S.placement||S.closureForm||S.editor||e.button!==0||e.isPrimary===false)return;const source=grip.dataset.bookingGrip,rows=S.rows.filter(b=>M.inService(b,S.period)&&M.occupies(b)&&M.ids(b).includes(source));if(!rows.length)return;
   g={pointer:e.pointerId,x:e.clientX,y:e.clientY,source,key:S.key,epoch:S.seq,read:S.readSeq,room:S.plan,active:false,target:null};try{node.setPointerCapture(e.pointerId);}catch{}
   g.timer=setTimeout(()=>{if(!valid()){cancel();return;}const chosen=rows.length===1?rows[0]:rows.find(b=>b.id===S.dragBooking&&b.id===S.selectedBooking);if(!chosen){suppress();cancel();S.dragBooking='choose';S.inlineBooking=false;S.tableFocus=null;S.tableBookings=source;S.detailOpen=true;S.expanded=false;render();return;}g.booking=chosen.id;g.version=chosen.version;g.original=[...M.ids(chosen)];g.active=true;suppress();const h=hint();if(h)h.textContent='Déplacement de '+chosen.contact_name+' : glissez vers une table, puis vérifiez toute la sélection avant de confirmer.';},520);
  },opt);
  node.addEventListener('pointermove',e=>{if(!g||e.pointerId!==g.pointer)return;if(!valid()){cancel();return;}if(!g.active){if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>10)cancel();return;}e.preventDefault();const target=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('[data-service-table]'),id=target?.dataset.serviceTable,t=S.data.tables.find(t=>t.id===id&&t.room_id===g.room&&t.active);g.target=t&&id!==g.source?id:null;node.querySelectorAll('.sf93-drop-target').forEach(n=>n.classList.remove('sf93-drop-target'));if(g.target)target.classList.add('sf93-drop-target');const h=hint();if(h)h.textContent=g.target?'Destination : '+tableLabel(g.target)+' — relâchez pour préparer la sélection, sans enregistrement.':'Relâchez hors d’une table pour abandonner.';},{...opt,passive:false});
  node.addEventListener('pointerup',e=>{if(!g||e.pointerId!==g.pointer)return;const v=g,released=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('[data-service-table]')?.dataset.serviceTable,ready=valid()&&v.active&&v.target&&released===v.target&&S.data.tables.some(t=>t.id===released&&t.room_id===v.room&&t.active);const b=S.rows.find(b=>b.id===v.booking&&b.version===v.version&&M.occupies(b));if(v.active){e.preventDefault();suppress();}cancel();if(!ready||!b)return;const ids=M.movedSelection(v.original,v.source,v.target);if(!ids)return;S.placement={id:b.id,version:b.version,original:[...v.original],ids,evidence:null,consent:false};S.selected=[...ids];S.selectedBooking=b.id;S.detailOpen=false;S.expanded=false;S.notice='Déplacement proposé uniquement. Vérifiez la nouvelle sélection complète, puis confirmez le placement.';render();},opt);
  // SVG text does not consistently establish a touch-action region. Block native scrolling
  // only after this reservation's long press has activated, never on the empty plan.
  node.addEventListener('touchmove',e=>{if(g?.active&&valid())e.preventDefault();},{...opt,passive:false});
  node.addEventListener('contextmenu',e=>{if(e.target.closest?.('[data-booking-grip]'))e.preventDefault();},opt);
  node.addEventListener('pointercancel',cancel,opt);node.addEventListener('lostpointercapture',()=>{if(g)cancel();},opt);node.addEventListener('keydown',e=>{if(e.key==='Escape'){suppress();cancel();}},opt);
  cancelBookingGesture=()=>{if(g)cancel()};
  stopBookingGesture=()=>{cancel();controller.abort();stopBookingGesture=null;cancelBookingGesture=null;};
 }
 function ropeMarkup(links){
  const colors=['#7040bb','#ba5311','#006797','#b32867','#0b7365','#635026'];
  const sorted=links.slice().sort((a,b)=>Number(a.booking===S.selectedBooking)-Number(b.booking===S.selectedBooking));
  return sorted.map(link=>{
   const points=link.points.map(p=>p.x.toFixed(2)+','+p.y.toFixed(2)).join(' ');
   const pins=[link.points[0],link.points.at(-1)].map(p=>`<circle cx="${p.x}" cy="${p.y}" r="7"/>`).join('');
   return `<g class="sf93-rope${link.booking===S.selectedBooking?' is-current':''}" aria-hidden="true" pointer-events="none" style="color:${colors[link.tone%colors.length]}" data-from="${esc(link.from)}" data-to="${esc(link.to)}">
    <polyline class="sf93-rope-halo" points="${points}"/>
    <polyline class="sf93-rope-core" points="${points}"/>
    <polyline class="sf93-rope-thread" points="${points}"/>
    ${pins}</g>`;
  }).join('');
 }
 function commonPlan(editing=false){
  const data=editing&&S.editor?{...S.data,elements:S.editor.elements}:S.data,zones=M.zones(data).filter(z=>z.room.id===S.plan).map(z=>{if(!editing&&layout)return layout.decorate(z);const elements=editing?z.elements:M.serviceElements(z.elements);return {...z,elements,frame:M.frame(elements)};});let offset=0;const panelGap=20,head=0,height=Math.max(240,...zones.map(z=>z.frame.height+head));let content='',unplaced=[],hasLinks=false;
  for(const z of zones){const f=z.frame,panelWidth=Math.max(280,f.width);content+=`<g data-service-zone="${esc(z.room.id)}" transform="translate(${offset} 0)"><rect class="sf93-zone-bg" x="0" y="0" width="${panelWidth}" height="${height}" rx="14"/><g ${!editing&&layout?.active()?'data-sf126-surface=""':''} transform="translate(${-f.x+(panelWidth-f.width)/2} ${head-f.y})">`;
   for(const e of z.elements.filter(x=>x.kind!=='table'&&x.x!=null)){content+=`<g data-mark="${esc(e.id)}" transform="translate(${Number(e.x)} ${Number(e.y)}) rotate(${Number(e.rotation)} ${Number(e.width)/2} ${Number(e.height)/2})"><rect width="${Number(e.width)}" height="${Number(e.height)}" class="sf93-mark ${esc(e.kind)}"/>${markContents(e)}</g>`}
   const {assignments,links}=M.servicePlan(z,S.rows,S.day,S.period);
   if(!editing&&!S.loading){hasLinks=links.length>0;content+=layout?.active()?'<g data-sf126-ropes="" pointer-events="none">'+ropeMarkup(links)+'</g>':ropeMarkup(links)}
   for(const t of z.tables){const e=z.elements.find(e=>e.table_id===t.id&&e.kind==='table');if(e?.x==null||e?.y==null){unplaced.push(t);continue}const w=Number(e.width),h=Number(e.height),picked=S.selected.includes(t.id),assigned=assignments.get(t.id),held=editing?[]:blockedPeriods(t.id),reserved=assigned.length>0,label=esc(t.label),seats=Math.min(12,Number(t.capacity));let chairs='';for(let i=0;i<seats;i++){const a=(i+.5)*2*Math.PI/seats,cx=w/2+Math.cos(a)*(w/2+1),cy=h/2+Math.sin(a)*(h/2+1);chairs+=`<circle cx="${cx}" cy="${cy}" r="3" class="sf93-chair"/>`}content+=`<g role="button" tabindex="0" data-service-table="${esc(t.id)}" data-occupied="${reserved}" aria-pressed="${picked}" aria-label="${esc(tableLabel(t.id))}, capacité ${t.capacity} places, ${reserved?'attribuée':held.length?'bloquée':'libre'} pour ${S.period}${held.length?' · blocage '+held.join(' et '):''}${esc(assigned.filter(b=>M.ids(b).length>1).map(b=>' · '+M.local(b.starts_at).slice(11,16)+' · '+M.tableSummary(M.ids(b),data)).join(''))}" class="sf93-table ${held.length?'is-blocked ':''}${reserved?'reserved':'free'} ${picked?'selected':''} ${assigned.some(b=>b.presence_state==='arrived')?'arrived':''}" transform="translate(${Number(e.x)} ${Number(e.y)}) rotate(${Number(e.rotation)} ${w/2} ${h/2})">${chairs}${t.shape==='round'?`<ellipse class="sf93-table-top" cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}"/>`:`<rect class="sf93-table-top" width="${w}" height="${h}" rx="${t.shape==='square'?8:12}"/>`}${tableContents(t,w,h,assigned)}${statusMark(w,assigned,held)}${picked&&(S.placement||Array.isArray(S.form?.manualIds))?`<g class="sf93-selection-check"><circle cx="5" cy="5" r="12"/><text x="5" y="10" text-anchor="middle">✓</text></g>`:''}</g>`}
   content+='</g></g>';offset+=panelWidth+panelGap;
  }
  const clocks=[...M.arrivals];if(!clocks.includes(S.planTime))clocks.push(S.planTime);
  const primary=data.rooms.find(r=>r.name==='Restaurant & Taverne'&&data.layouts.some(l=>l.room_id===r.id&&l.status==='active'));
  const option=r=>`<option value="${esc(r.id)}" ${r.id===S.plan?'selected':''}>${esc(r.name)}${r.active?'':' · archivé'}</option>`;
  return `<section class="sf93-floor-panel${layout?.active()?' sf126-editing':''}"><div class="sf93-floor-heading"><label class="sf93-plan-choice"><span class="sf93-sr-only">Plan sélectionné</span><select class="input" name="servicePlan" aria-label="Plan sélectionné">${primary?option(primary):''}<optgroup label="Autres plans conservés">${data.rooms.filter(r=>r.id!==primary?.id&&!S.serviceState.hidden_plans.includes(r.id)).map(option).join('')}</optgroup></select></label>${!editing?`${layout?.controls()||''}${S.access.can_manage_layouts&&!layout?.active()?`<button class="btn sf93-settings" type="button" data-service-action="editor" aria-label="Ouvrir l’éditeur du plan" title="Éditeur du plan">⚙</button>`:''}`:''}</div><div class="sf93-plan"><svg ${!editing?'data-sf73-common-tap="1" data-sf127-camera="'+Math.max(280,offset-panelGap)+' '+height+'"':''} viewBox="${(Math.max(280,offset-panelGap)-Math.max(280,offset-panelGap)/S.planZoom)/2} ${(height-height/S.planZoom)/2} ${Math.max(280,offset-panelGap)/S.planZoom} ${height/S.planZoom}" aria-label="Plan ${esc(data.rooms.find(r=>r.id===S.plan)?.name||'sélectionné')}" preserveAspectRatio="xMidYMid meet"><defs><pattern id="sf-service-hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(42)"><rect width="10" height="10" fill="#fff6e3"/><path d="M0 0 V10" stroke="#fdd999" stroke-width="4"/></pattern></defs>${content}</svg>${closedMarkup()}</div>${unplaced.length?`<div class="sf93-unplaced">Sans position enregistrée : ${unplaced.map(t=>button('table',tableLabel(t.id),t.id)).join('')}</div>`:''}<p class="sf93-drag-hint" role="status" aria-live="polite">${esc(layout?.hint()||'')||(S.bookingAccess.can_manage?'Touchez un nom pour marquer l’arrivée ou une table libre pour l’utiliser. Appui long sur un nom du plan pour déplacer la réservation.':'Touchez une table pour consulter ses réservations.')}</p><footer class="sf93-plan-footer"><div class="sf93-legend"><span><i class="free"></i>Libre</span><span><i class="reserved"></i>Réservée</span><span><i class="arrived"></i>Arrivé</span><span><i class="held"></i>Bloquée</span><span><i class="picked"></i>Sélection</span>${hasLinks?'<span><i class="rope" aria-hidden="true"></i>Même réservation</span>':''}<span>Badge = plusieurs réservations · Parti = table libérée</span></div>${!editing?button('expand-plan',S.expanded?'Réduire le plan':'Agrandir le plan'):''}<div class="sf93-zoom">${button('plan-zoom-out','−')}${button('plan-zoom-in','＋')}${button('plan-center','⌖')}</div></footer></section>`;
 }
 function rowTableSummary(b){if(!M.ids(b).length)return 'À placer';const room=S.data.rooms.find(r=>r.id===S.plan),summary=M.tableSummary(M.ids(b),S.data);return room?.name==='Restaurant & Taverne'&&M.ids(b).every(id=>S.data.tables.some(t=>t.id===id&&t.room_id===room.id))?summary.replace(' · '+room.name,''):summary;}
 const invoiceIcon='<svg viewBox="0 0 24 28" aria-hidden="true" focusable="false"><path d="M5 2h10l5 5v19H5z M15 2v6h5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><text x="12" y="21" text-anchor="middle" fill="currentColor" font-size="14" font-weight="700">€</text></svg>';
 const noteIcon='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 3h16v13H10l-6 5z M8 7h8 M8 11h6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

 // Service helpers keep floor occupancy separate from client records.
 const periods=['midi','soir'];
 const nowDay=()=>M.today(new Date());
 function refreshBlocks(){
  const node=root(),list=node?.querySelector('.sf93-list');
  const top=list?.scrollTop||0,search=node?.querySelector('[name=search]');
  const active=search&&document.activeElement===search,caret=active?search.selectionStart:null;
  render();
  const after=node?.querySelector('.sf93-list');if(after)after.scrollTop=top;
  if(active){
   const next=node?.querySelector('[name=search]');next?.focus({preventScroll:true});next?.setSelectionRange(caret,caret);
  }
 }
 function busyTable(id,period){
  return S.rows.some(b=>M.occupies(b)&&M.inService(b,period)&&M.ids(b).includes(id));
 }
 function blockFor(id,period){
  if(S.serviceState.position_day!==S.day||S.day!==nowDay()||!S.serviceState.block_services?.includes(period))return null;
  return S.serviceState.table_blocks?.find(x=>x.period===period&&x.table_id===id)||null;
 }
 function blockedPeriods(id){
  if(S.editor||S.serviceState.position_day!==S.day||!S.serviceState.table_blocks?.length)return [];
  return periods.filter(p=>(S.period==='tous'||p===S.period)&&blockFor(id,p)?.blocked);
 }
 function pickedTable(){
  const f=S.tableFocus;
  if(!f||f.day!==S.day||f.plan!==S.plan||S.selected[0]!==f.id||S.selectedBooking||S.detailOpen||
     S.form||S.placement||S.closureForm||S.editor||layout?.active()||S.loading||S.tab!=='service')return null;
  return S.data.tables.find(t=>t.active&&t.id===f.id&&t.room_id===S.plan);
 }
 function canBlock(period){
  return S.day===nowDay()&&S.serviceState.position_day===S.day&&
    S.serviceState.block_services?.includes(period)&&periods.includes(period);
 }
 function tablePanel(){
  const t=pickedTable();
  if(!t)return '';
  const manage=S.bookingAccess.can_manage&&!S.pending&&!S.serviceState.hidden_plans.includes(t.room_id);
  const choices=(S.period==='tous'?periods:[S.period]).map(p=>{
   const block=blockFor(t.id,p),shut=M.serviceClosed(S.serviceState.closures,S.day,p);
   const taken=busyTable(t.id,p),locked=block?.blocked;
   const label=taken?'Réservée':locked?'Bloquée':shut?'Service fermé':'Libre';
   const date=S.day===nowDay()?'Aujourd’hui':S.day===M.shiftDay(nowDay(),1)?'Demain':M.belgian(S.day);
   const available=manage&&!shut&&!taken&&!locked;
   const blockAction=manage&&!taken&&canBlock(p)&&(locked||available);
   return `<div class="sf-table-option ${locked?'is-blocked':''}">
    <div><strong>${date} · ${p==='midi'?'Midi':'Soir'}</strong><span>${label}</span></div>
    ${available?button('reserve-table','Réserver cette table',p):''}
    ${blockAction?button(locked?'release-table':'block-table',locked?'Libérer la table':'Bloquer sans réservation',p):''}
    ${blockAction?`<small>${locked?(p==='midi'?'Libération automatique à 16 h 30.':'Libération automatique à minuit.'):'Pour ce service uniquement, sans téléphone.'}</small>`:''}
   </div>`;
  }).join('');
  return `<section class="sf-table-focus" data-table-card="${esc(t.id)}"><div><h3>Table ${esc(t.label)} · ${t.capacity} places</h3>${button('unpick','Fermer')}</div>${choices}</section>`;
 }
 function quickActions(b){
  const today=M.local(b.starts_at).slice(0,10)===nowDay(),arrived=b.presence_state==='arrived',done=b.presence_state==='departed';
  const actions=S.bookingAccess.can_manage&&!done&&!S.pending;
  return `<div class="sf-quick-actions">
   ${actions&&(today||arrived)?button('presence',arrived?'Marquer parti':'Marquer arrivé',b.id):''}
   ${actions?`<div>${button('place',M.ids(b).length?'Déplacer':'À placer',b.id)}${button('edit','Modifier',b.id)}</div>`:''}
   ${actions&&!arrived?button('cancel','Annuler la réservation',b.id):''}
   ${actions&&arrived&&today?button('undo-arrival','Annuler le pointage',b.id):''}
   ${button('booking-detail','Voir la fiche',b.id)}
   ${follow?.panel()||''}
  </div>`;
 }
 function clearFocus(){
  S.tableFocus=null;S.inlineBooking=false;S.revealBooking='';S.detailOpen=false;S.tableBookings=null;
  S.selectedBooking='';S.selected=[];
 }
 function focusBooking(b){
  clearFocus();S.expanded=false;
  S.selectedBooking=b.id;S.detailOpen=true;
  if(b.status==='cancelled')return;
  S.selected=M.ids(b);choosePlan(S.selected);S.planTime=M.local(b.starts_at).slice(11,16);
  if(!M.searchMatches(b,S.search,S.data))S.search='';
  S.inlineBooking=true;S.revealBooking=b.id;
 }
 async function tableAction(a,period){
  const t=pickedTable();
  if(!t||!S.bookingAccess.can_manage||S.pending||S.busy||!periods.includes(period)||
     (S.period!=='tous'&&S.period!==period)||S.serviceState.hidden_plans.includes(t.room_id))return;
  const day=S.day,revision=blockFor(t.id,period)?.revision||0,locked=blockFor(t.id,period)?.blocked===true;
  const target=S.tableFocus,identity=S.key,epoch=S.seq;
  if(busyTable(t.id,period))throw {message:'TABLE_ALREADY_ASSIGNED',code:'23P01'};
  if(a!=='release-table'&&M.serviceClosed(S.serviceState.closures,day,period))throw {message:'SERVICE_CLOSED',code:'23514'};
  if(a==='reserve-table'){
   if(locked)throw {message:'SERVICE_TABLE_BLOCKED',code:'23P01'};
   return action('new','',null,{id:t.id,period,day,room:S.plan});
  }
  if(!canBlock(period)||locked!==(a==='release-table'))return;
  const blocking=a==='block-table',verb=blocking?'Bloquer':'Libérer';
  const label='Table '+t.label+' · '+(period==='midi'?'Midi':'Soir');
  const valid=()=>current(identity)&&S.seq===epoch&&pickedTable()?.id===t.id&&S.tableFocus===target&&(S.period===period||S.period==='tous')&&
    !S.busy&&!S.pending&&S.day===day&&canBlock(period)&&(blockFor(t.id,period)?.revision||0)===revision;
  let person=null;
  if(S.bookingAccess.attribution?.mode==='tablet'){
   const access=await rpc('reservations_booking_context',{p_establishment_id:S.est});
   if(!valid())return;
   if(!access?.can_manage||access.attribution?.mode!=='tablet')throw {code:'42501'};
   const people=access.attribution.people;
   if(!people?.length)throw {message:'BOOKING_OPERATOR_EMPTY',code:'22023'};
   const who=await ask(label+(blocking?' · Blocage pour ce service uniquement.':' · La table sera disponible.'),{
    title:verb+' la table',accept:verb,bookingPeople:people,bookingLabel:verb+' au nom de'});
   if(!who||!valid())return;
   if(!people.some(x=>x.id===who))throw {code:'22023',message:'BOOKING_OPERATOR_INVALID'};
   person=who;
  }
  if(!valid())return;
  await send({key:S.key,kind:'table-block',args:{p_est:S.est,p_request:uid(),p_day:day,p_period:period,
    p_room:t.room_id,p_table:t.id,p_blocked:blocking,p_revision:revision,p_operator:person}});
 }
 function blockMatches(row,a){
  return row&&row.establishment_id===S.est&&row.room_id===a.p_room&&row.table_id===a.p_table&&
    row.period===a.p_period&&row.day===a.p_day&&row.blocked===a.p_blocked&&row.revision===a.p_revision+1;
 }
 async function blockConfirmed(p){
  const a=p.args,identity=S.key,epoch=S.seq;
  const receipt=await rpc('reservations_service_block',{...a,p_check:true});
  if(!current(identity)||epoch!==S.seq||S.pending!==p)return;
  if(!blockMatches(receipt,a))throw {message:'BLOCK_UNCONFIRMED'};
  sessionStorage.removeItem(key());S.pending=null;
  await refresh();
  if(!current(identity)||epoch!==S.seq)return;
  const saved=blockFor(a.p_table,a.p_period);
  S.notice=saved?.revision===receipt.revision&&saved.blocked===a.p_blocked?
    'Table '+(a.p_blocked?'bloquée pour ce service.':'libérée.'):'Action enregistrée. Vérifie le dernier état du plan.';
  broadcast?.postMessage({changed:true});
 }
 function blockError(e){
  return ({
   SERVICE_TABLE_BLOCKED:'Cette table est bloquée pour ce service. Libère-la avant de la réserver.',
   SERVICE_BLOCK_CHANGED:'Le statut de cette table a changé. Vérifie le plan actualisé.',
   SERVICE_BLOCK_TODAY_ONLY:'Le blocage est limité au service du jour.',
   TABLE_ALREADY_ASSIGNED:'Cette table est déjà attribuée. Choisis une autre table.',
   ARRIVAL_TODAY_ONLY:'Le pointage est réservé aux arrivées du jour.',
   PRESENCE_TRANSITION_INVALID:'La présence a déjà changé. Actualise les réservations.',
   PLAN_NOT_CURRENT:'Ce plan a changé. Actualise les réservations.',
   BLOCK_UNCONFIRMED:'Blocage non confirmé. Relis le résultat ou réessaie le même envoi.'
  })[e?.message];
 }

 function record(b){const active=b.status==='confirmed',picked=S.selectedBooking===b.id,quick=picked&&S.inlineBooking&&S.detailOpen&&active&&!S.placement&&!S.form&&!S.tableBookings,note=typeof b.note==='string'?b.note.trim():'',invoice=M.invoiceState(b),invoiceLabel=invoice==='ready'?'Paiement sur facture · fiche client Restomax en ordre, facture éventuellement encore à payer':'Paiement sur facture · client à encoder dans Restomax',signals=invoice!=='onsite'||note;return `<article class="sf93-booking ${quick?"is-quick ":""}${picked?'selected':''} ${active?'':'cancelled'} ${note?'has-note':''} ${signals?'has-signals':''}" data-service-booking="${esc(b.id)}" ${active?'':'style="opacity:1!important"'}><button type="button" class="sf93-booking-main" data-service-action="select" data-id="${esc(b.id)}" aria-pressed="${picked}" aria-label="${active?'':'Annulée · '}${esc(displayInterval(b)+' · '+b.contact_name+' · '+M.tableSummary(M.ids(b),S.data))}"><span class="sf93-booking-left"><span class="sf93-booking-time">${esc(M.local(b.starts_at).slice(11,16))}</span><span class="sf93-status-badge ${active?'confirmed':''}" ${active?'':'style="color:white!important;background:#a11329!important"'}>${active?'Confirmée':'Annulée'}</span>${active?`<span class="sf93-presence ${esc(b.presence_state||'expected')}">${presence(b)}</span>`:''}</span><span class="sf93-booking-name" ${active?'':'style="color:#96162c!important;text-decoration:line-through"'}>${esc(b.contact_name)}</span><span class="sf93-booking-tables">${esc(rowTableSummary(b))} · ${b.covers} couverts</span><span class="sf93-booking-meta">${b.source==='web'?'<span class="sf93-channel">En ligne</span>':''}</span></button>${signals?`<div class="sf93-row-signals">${invoice!=='onsite'?`<button type="button" class="sf93-invoice ${invoice}" data-service-action="invoice-info" data-id="${esc(b.id)}" data-sf73-common-tap="1" aria-label="${esc(invoiceLabel)}" title="${esc(invoiceLabel)}">${invoiceIcon}</button>`:''}${note?`<button type="button" class="sf93-note" data-service-action="note" data-id="${esc(b.id)}" data-sf73-common-tap="1" aria-label="Lire la note de ${esc(b.contact_name)}" title="Lire la note">${noteIcon}</button>`:''}</div>`:''}${quick?quickActions(b):!M.ids(b).length&&active&&b.presence_state!=='departed'&&S.bookingAccess.can_manage?button('place','⚠ À placer',b.id):''}</article>`}
 let noteDialog=null;
 function dismissNote(restore=true){if(!noteDialog)return;const d=noteDialog;noteDialog=null;d.restore=restore;d.element.close();}
 function showBookingNote(b,type='note'){
  if(noteDialog)return;const list=root()?.querySelector('.sf93-list'),origin=root()?.querySelector(`[data-service-action="${type}"][data-id="${b.id}"]`),scroll=list?.scrollTop||0,windowTop=window.scrollY,identity=S.key,dialog=document.createElement('dialog');
  const invoice=M.invoiceState(b),message=type==='note'?b.note:invoice==='ready'?'La fiche client Restomax est en ordre, selon le renseignement de l’équipe. Cela ne signifie pas que la facture est payée.':'Le client paie sur facture. Sa fiche reste à encoder dans Restomax.';
  dialog.className='sf93-note-dialog';dialog.setAttribute('aria-labelledby','sf93NoteTitle');dialog.innerHTML=`<button type="button" class="sf93-note-close" aria-label="Fermer la fenêtre">×</button><h2 id="sf93NoteTitle">${esc(b.contact_name)}</h2><p class="sf93-note-summary">${esc(M.local(b.starts_at).slice(11,16))} · ${b.covers} couverts</p><p class="sf93-note-full">${esc(message||'')}</p>`;
  const state={element:dialog,restore:true};noteDialog=state;S.openNote=b.id;document.body.append(dialog);
  dialog.querySelector('button').onclick=e=>{e.preventDefault();e.stopPropagation();dismissNote();};dialog.addEventListener('cancel',e=>{e.preventDefault();dismissNote();});
  dialog.addEventListener('close',()=>{if(noteDialog===state)noteDialog=null;S.openNote='';dialog.remove();if(!state.restore||S.key!==identity)return;requestAnimationFrame(()=>{const target=origin?.isConnected?origin:root()?.querySelector(`[data-service-action="${type}"][data-id="${b.id}"]`);target?.focus({preventScroll:true});const currentList=root()?.querySelector('.sf93-list');if(currentList)currentList.scrollTop=scroll;window.scrollTo({top:windowTop,behavior:'instant'});});},{once:true});dialog.showModal();
 }
 function reservationList(rows){return ['midi','soir'].map(period=>{const list=rows.filter(b=>M.period(M.local(b.starts_at))===period).slice().sort(M.byArrival);return list.length?`<section class="sf93-bucket"><h4>${period==='midi'?'Midi':'Soir'}<span>${list.filter(b=>b.status==='confirmed').length} réservations · ${list.filter(b=>b.status==='confirmed').reduce((n,b)=>n+b.covers,0)} couverts</span></h4>${list.map(record).join('')}</section>`:''}).join('')}
 function detail(){if(S.tableBookings)return tableDetails();const b=S.rows.find(b=>b.id===S.selectedBooking);if(!b)return `<section class="sf93-detail"><p>Réservation absente de cette journée.</p>${button('close-detail','Retour à la liste')}</section>`;const note=typeof b.note==='string'?b.note.trim():'';return `<section class="sf93-detail" aria-label="Détail de la réservation"><div class="sf93-detail-heading">${button('close-detail','‹ Liste des réservations')}<span class="sf93-status-badge ${b.status==='confirmed'?'confirmed':''}" ${b.status==='cancelled'?'style="background:#a11329!important;color:white!important"':''}>${b.status==='confirmed'?'Confirmée':'Annulée'}</span></div><h3>${esc(b.contact_name)}</h3><p class="sf93-detail-slot">${esc(M.belgian(M.local(b.starts_at).slice(0,10)))} · ${esc(displayInterval(b))}</p><p class="sf93-presence">${presence(b)}${b.presence_state==='departed'?' · attribution conservée dans l’historique':''}</p><p class="sf93-detail-tables">${esc(M.tableSummary(M.ids(b),S.data))}</p><p>${b.covers} couverts${b.source==='web'?' · En ligne':''}</p>${b.phone?`<p>Téléphone : ${esc(b.phone)}</p>`:''}${b.email?`<p>E-mail : ${esc(b.email)}</p>`:''}${note?`<section class="sf93-note-content"><strong>Note pour l’équipe</strong><p>${esc(note)}</p></section>`:''}${follow?.panel()||''}${S.bookingAccess.can_manage&&b.status==='confirmed'?`<div class="sf93-detail-actions">${button('edit','Modifier',b.id)}${b.presence_state!=='departed'?button('place',M.ids(b).length?'Modifier le placement':'⚠ À placer',b.id):''}${b.presence_state!=='departed'&&(b.presence_state==='arrived'||M.local(b.starts_at).slice(0,10)===nowDay())?button('presence',b.presence_state==='arrived'?'Marquer parti':'Marquer arrivé',b.id):''}${M.local(b.starts_at).slice(0,10)===nowDay()?(b.presence_state==='arrived'?button('undo-arrival','Annuler le pointage',b.id):b.presence_state!=='departed'?button('depart','Marquer parti',b.id):''):''}${button('cancel','Annuler la réservation',b.id)}</div>`:''}</section>`}
 const required=label=>`<span class="sf93-field-label">${label}<span class="sf93-required" aria-hidden="true">*</span></span>`;
 function displayInterval(b){return b.departure_explicit===false?M.local(b.starts_at).slice(11,16)+' · départ non communiqué':M.interval(b)}
 function statusMark(w,assigned,held){
  const occupied=assigned.length,arrived=assigned.some(b=>b.presence_state==='arrived');
  if(!occupied&&!held.length)return '';
  const symbol=held.length?'<path d="M-4 -1v-3a4 4 0 0 1 8 0v3M-6 -1H6V7H-6Z"/>':
    arrived?'<path d="M-6 0l4 4 8-8"/>':'<circle r="7"/><path d="M0 -4v4l3 2"/>';
  return `<g class="sf-table-symbol" transform="translate(${occupied>1?4:w-4} 4)" pointer-events="none">
   <circle r="12" stroke="white" stroke-width="2" fill="${held.length?'#a95b06':arrived?'#087f61':'#2051ca'}"/>
   <g stroke="white" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${symbol}</g>
   ${held.length?`<title>Bloquée · ${held.join(' et ')}</title>`:''}</g>`;
 }
 function tableContents(t,w,h,assigned){const b=assigned.find(b=>b.id===S.selectedBooking)||assigned[0],cx=w/2,compact=h<76||w<74,base=compact?h/2+(b?-1:7):(h-80)/2+21,limit=Math.max(8,Math.floor((w-8)/6)),name=b?String(b.contact_name):'',short=name.length>limit?name.slice(0,limit-1)+'…':name;return `<text class="sf93-table-number" x="${cx}" y="${base}" text-anchor="middle">${esc(t.label)}</text><text class="sf93-table-capacity" x="${cx}" y="${base+20}" text-anchor="middle">${compact?'':t.capacity+' places'}</text>${b?`<g class="sf93-booking-grip" data-booking-grip="${esc(t.id)}" aria-label="Appui prolongé pour proposer un déplacement"><rect class="sf93-grip-hit" x="0" y="${compact?h/2:base+23}" width="${w}" height="${compact?h/2:h-base-23}" fill="transparent"/><text class="sf93-table-guest" x="${cx}" y="${compact?base+17:base+37}" text-anchor="middle" textLength="${Math.min(w-8,short.length*6)}" lengthAdjust="spacingAndGlyphs">${esc(short)}</text><text class="sf93-table-party" x="${cx}" y="${base+54}" text-anchor="middle">${compact?'':b.covers+(M.ids(b).length>1?' c. du groupe':' couverts')}</text></g>${assigned.length>1?`<g class="sf93-multi"><circle cx="${w-5}" cy="5" r="12"/><text x="${w-5}" y="9" text-anchor="middle">${assigned.length}</text></g>`:''}<title>${assigned.map(x=>esc(displayInterval(x)+' · '+x.contact_name+' · '+x.covers+' couverts · '+presence(x))).join(' / ')} · capacité physique ${t.capacity}</title>`:''}`}
 function markContents(e){const value=e.properties?.label||({wall:'Mur',door:'Porte',plant:'Fleurs',bar:'Bar'})[e.kind]||e.kind,parts=String(value).replace(/\s*·\s*/g,' ').split(/\s+/),lines=[];let line='';const n=Math.max(5,Math.floor(Number(e.width)/5));for(const word of parts){if(line&&(line+' '+word).length>n){lines.push(line);line=word}else line+=(line?' ':'')+word;}if(line)lines.push(line);return `<text x="${Number(e.width)/2}" y="${Math.max(9,Number(e.height)/2-(lines.length-1)*5)}" text-anchor="middle" class="sf93-mark-label">${lines.map((v,i)=>`<tspan x="${Number(e.width)/2}" dy="${i?10:0}" textLength="${Math.min(Number(e.width)-6,v.length*4.5)}" lengthAdjust="spacingAndGlyphs">${esc(v)}</tspan>`).join('')}</text>`}
 function closedMarkup(){const names=['midi','soir'].filter(p=>M.serviceClosed(S.serviceState.closures,S.day,p));if(!names.length||(S.period!=='tous'&&!names.includes(S.period)))return '';const partial=S.period==='tous'&&names.length===1,label=names.map(p=>p==='midi'?'Midi':'Soir').join(' et ');return `<div class="sf93-closed-watermark" aria-hidden="true">${partial?esc(label.toUpperCase())+' ':''}FERMÉ</div><p class="sf93-closed-label">${esc(label)} fermé${names.length>1?'s':''}. ${partial?'L’autre service reste ouvert. ':''}Les réservations existantes restent consultables.</p>`;}
 function serviceButtons(){return ['tous','midi','soir'].map(p=>{if(p==='tous')return `<button type="button" class="btn sf93-all-services" data-sf73-common-tap="1" data-service-action="period" data-id="tous" aria-pressed="${p===S.period}">Tous</button>`;const shut=M.serviceClosed(S.serviceState.closures,S.day,p),label=p==='midi'?'Midi':'Soir';return `<div class="sf93-service-control ${shut?'is-closed':'is-open'} ${p===S.period?'is-selected':''}" data-service-state="${p}"><button type="button" class="btn sf93-service-select" data-sf73-common-tap="1" data-service-action="period" data-id="${p}" aria-pressed="${p===S.period}" aria-label="${label}, ${shut?'fermé':'ouvert'}${p===S.period?', sélectionné':''}"><strong>${label}</strong><span>${shut?'Fermé':'Ouvert'}</span></button>${S.serviceState.can_close?`<button type="button" class="btn sf93-service-toggle" data-service-action="toggle-service" data-id="${p}" aria-label="${shut?'Rouvrir':'Fermer'} ${label} le ${esc(M.belgian(S.day))}" title="${shut?'Rouvrir':'Fermer'} ce service" ${S.busy||S.pending||S.loading?'disabled':''}>${shut?'↺':'×'}</button>`:''}</div>`;}).join('');}
 function newButton(){if(!S.bookingAccess.can_manage)return '';const closed=M.serviceClosed(S.serviceState.closures,S.day,S.period);return `<button type="button" class="btn sf93-primary ${closed?'sf93-closed-action':''}" data-service-action="new" ${closed||S.busy||S.pending||S.loading?'disabled':''}>＋ Nouvelle réservation${closed?' · FERMÉ':''}</button>`;}

 function tableDetails(){const rows=S.rows.filter(b=>M.inService(b,S.period)&&M.ids(b).includes(S.tableBookings)&&(S.dragBooking!=='choose'||M.occupies(b)));return `<section class="sf93-detail">${button('close-detail','‹ Retour')}${S.dragBooking==='choose'?'<p>Plusieurs réservations : choisissez celle à déplacer, puis faites un appui prolongé sur son nom dans la table.</p>':''}<h3>${esc(tableLabel(S.tableBookings))}</h3><p>Capacité physique : ${S.data.tables.find(t=>t.id===S.tableBookings)?.capacity} places</p>${rows.map(b=>`<button type="button" class="btn sf93-table-booking" data-service-action="${S.dragBooking==='choose'?'drag-choose':'select'}" data-id="${esc(b.id)}">${esc(displayInterval(b))} · ${esc(b.contact_name)} · ${b.covers} couverts${M.ids(b).length>1?' du groupe':''}</button>`).join('')}</section>`}
 function formClosures(d){return d.date===S.day?S.serviceState.closures:d.calendar?.day===d.date?d.calendar.closures:null;}
 async function readFormCalendar(d){if(!d||S.form!==d||d.calendarLoading&&d.calendarLoadingDay===d.date)return;const day=d.date,identity=S.key,epoch=S.seq,round=(d.calendarSeq||0)+1;d.calendarSeq=round;d.calendarLoadingDay=day;d.calendarLoading=true;d.calendar=null;d.calendarError=false;render();try{const data=await rpc('reservations_service_state',{p_est:S.est,p_day:day});if(current(identity)&&epoch===S.seq&&S.form===d&&d.date===day&&d.calendarSeq===round)d.calendar={day,closures:data.closures};}catch{if(current(identity)&&S.form===d&&d.date===day&&d.calendarSeq===round)d.calendarError=true;}finally{if(current(identity)&&epoch===S.seq&&S.form===d&&d.calendarSeq===round){d.calendarLoading=false;render();}}}
 function form(){const d=S.form;if(!d)return '';const calendar=formClosures(d),original=d.originalStart?.split('T')[1],hours=M.arrivals.filter(h=>(d.service==='tous'||M.period(d.date+'T'+h)===d.service)&&(d.id||!M.serviceClosed(calendar||[],d.date,M.period(d.date+'T'+h)))),departures=Array.from({length:48},(_,i)=>String(Math.floor(i/2)).padStart(2,'0')+':'+(i%2?'30':'00'));if(original&&!hours.includes(original))hours.push(original);if(d.arrival&&!hours.includes(d.arrival))hours.push(d.arrival);if(d.departure&&!departures.includes(d.departure))departures.push(d.departure);const changed=!d.id||M.slot(d).start!==d.originalStart,blocked=changed&&(!calendar||d.calendarLoading||d.arrival&&M.serviceClosed(calendar,d.date,M.period(d.date+'T'+d.arrival)));
 return `<form id="sf93BookingForm" class="sf93-form"><h3>${d.id?'Modifier':'Nouvelle réservation'}</h3>${!d.id&&d.manualIds?.length?`<section class="sf-table-preset"><strong>${esc(M.tableSummary(d.manualIds,S.data))}</strong><span>${esc(M.belgian(d.date))} · ${d.service==='midi'?'Midi':d.service==='soir'?'Soir':'Tous les services'}</span></section>`:''}<label>${required('Téléphone')}<input class="input" name="phone" type="tel" autocomplete="tel" required value="${esc(d.phone)}"></label>${button('lookup','Retrouver le client')}${directory&&d.contact&&S.bookingAccess.can_manage&&M.phone(d.phone)===d.contact.phone?button('correct-contact','Corriger la fiche'):''}<label>${required('Nom')}<input class="input" name="name" required maxlength="120" value="${esc(d.name)}"></label><label>E-mail<input class="input" name="email" type="email" value="${esc(d.email)}"></label><label>${required('Date')}<input class="input" name="date" type="date" required value="${esc(d.date)}"></label><label>${required('Arrivée')}<select class="input" name="arrival" required><option value="">Choisir</option>${hours.map(h=>`<option value="${esc(h)}" ${d.arrival===h?'selected':''} ${!d.id&&M.serviceClosed(calendar||[],d.date,M.period(d.date+'T'+h))?'disabled':''}>${esc(h.replace(':',' h '))}</option>`).join('')}</select></label><label>Départ<select class="input" name="departure"><option value="">Non communiqué</option>${departures.map(h=>`<option value="${h}" ${d.departure===h?'selected':''}>${h.replace(':',' h ')}${d.arrival&&h<d.arrival?' · lendemain':''}</option>`).join('')}</select></label><p class="sf93-technical-slot">${d.originalStart&&!d.timeChanged?'Les horaires historiques restent conservés. ':''}Le départ reste inconnu s’il n’est pas communiqué. La table reste occupée pour ce service jusqu’à « Parti ». Un départ prévu ne libère pas automatiquement la table.</p><label>${required('Couverts')}<input class="input" name="covers" type="number" inputmode="numeric" min="1" max="1000" required value="${esc(d.covers)}"></label><fieldset class="sf93-billing-fields"><label class="sf93-billing-check"><input type="checkbox" name="invoice_payment" ${d.invoice_payment?'checked':''}><span>Paiement sur facture</span></label>${d.invoice_payment?`<label class="sf93-billing-check sf93-restomax-check"><input type="checkbox" name="restomax_client_ready" ${d.restomax_client_ready?'checked':''}><span>Client déjà encodé dans Restomax</span></label><small>La case indique que la fiche client est en ordre ; elle ne confirme pas le paiement.</small>`:''}</fieldset><label>Note<textarea class="input" name="note" rows="3" maxlength="2000">${esc(d.note)}</textarea></label>${!d.id?`<section class="sf93-form-placement"><strong>Tables à la confirmation</strong><p>${Array.isArray(d.manualIds)?'Sélection manuelle : touchez les tables du plan pour les ajouter ou les retirer.':'Automatique : table ou jumelage autorisé adapté ; sinon « À placer ».'}</p>${Array.isArray(d.manualIds)?`${selectionChips(d.manualIds)}${button('form-auto','Revenir à l’attribution automatique')}`:button('form-placement','Choisir les tables sur le plan')}</section>`:''}${d.calendarLoading?'<p role="status">Vérification des services pour cette date…</p>':!calendar?`<p role="alert">État des services non confirmé pour cette date.</p>${button('retry-form-calendar','Vérifier cette date')}`:blocked?'<p role="alert">Ce service est fermé. Votre saisie est conservée ; choisissez un service ouvert.</p>':''}${follow?.picker(d,d.id?'Modification par':'Prise par')||''}<button type="submit" class="btn primary" ${S.busy||S.pending||blocked?'disabled':''}>Confirmer la réservation</button>${button('close','Annuler le formulaire')}</form>`;
 }
 function selectionChips(ids){return `<div class="sf93-selection-chips" aria-live="polite">${ids.length?ids.map(id=>`<span>✓ Table ${esc(S.data.tables.find(t=>t.id===id)?.label||'archivée')}</span>`).join(''):'Aucune table sélectionnée'}</div>`}
 function placement(){const p=S.placement,b=S.rows.find(b=>b.id===p?.id);if(!p||!b)return '';const labels=ids=>ids.map(id=>S.data.tables.find(t=>t.id===id)?.label||'Archivée').sort((a,b)=>a.localeCompare(b,'fr',{numeric:true})).join(' + ')||'Aucune';return `<section class="sf93-placement"><h3>Modifier le placement</h3><p>${esc(b.contact_name)} · ${b.covers} couverts</p><p><strong>Tables actuelles : ${esc(labels(p.original))}</strong></p><p class="sf93-new-selection"><strong>Nouvelle sélection : ${esc(labels(p.ids))}</strong></p>${selectionChips(p.ids)}<p>Touchez une table pour l’ajouter ou la retirer. Les contrôles sont effectués à la confirmation.</p>${follow?.picker(p,'Placement par')||''}<div class="sf93-placement-actions">${button('placement-confirm','✓ Confirmer le placement')}${button('placement-refresh','Relire en conservant la sélection')}${button('placement-close','Annuler le placement')}</div></section>`}
 function closures(){const d=S.closureForm;if(!d)return '';return `<section class="sf93-closure-panel"><h3>Fermetures de l’agenda</h3><form id="sf93ClosureForm"><label class="sf93-closure-date">Du<input class="input" type="date" name="first" required value="${esc(d.first)}"></label><label class="sf93-closure-date">Au<input class="input" type="date" name="last" required value="${esc(d.last)}"></label><label>Service<select class="input" name="service"><option value="tous" ${d.service==='tous'?'selected':''}>Journée entière</option><option value="midi" ${d.service==='midi'?'selected':''}>Midi</option><option value="soir" ${d.service==='soir'?'selected':''}>Soir</option></select></label><button class="btn" type="submit">Fermer ce créneau</button></form><p>Aucune réservation existante n’est annulée. Pour rouvrir uniquement une date et un service, utilisez ↺ dans Midi ou Soir en haut de l’agenda.</p>${S.serviceState.closures.filter(c=>c.active).map(c=>`<p>${esc(c.first_day)}–${esc(c.last_day)} · ${esc(c.service)} </p>`).join('')}${button('closures-close','Fermer ce panneau')}</section>`}
 const signature=()=>S.form?JSON.stringify([M.slot(S.form),S.form.covers,S.form.id]):'';
 function editor(){return S.editor?window.stopflowPlanEditor.html(S.editor,S.access):'';}
 function editorIO(e){return {storage:sessionStorage,uuid:uid,error:e=>e?.code==='GROUP_DRAFT_UNSTAGED'?'Ajoutez le jumelage au brouillon avant de changer de plan, ou abandonnez le brouillon.':e?.code==='40001'?'Le plan a changé sur le serveur. Votre brouillon est conservé ; aucun écrasement automatique.':e?.code==='23505'?'Ce numéro ou ce nom existe déjà dans cette salle. Corrigez le brouillon.':e?.code==='42501'?'Vos droits ne permettent pas cette modification. Le brouillon est conservé.':['22023','23514'].includes(e?.code)?'Vérifiez les dimensions, la position dans la salle, la capacité et les tables du jumelage. Les réservations existantes restent protégées.':'Résultat non confirmé. Votre brouillon et le reçu sont conservés.',render:()=>{if(S.editor===e)render()},rpc,read:()=>rpc('reservations_read',{p_establishment_id:S.est}),groups:()=>rpc('reservations_service_groups',{p_est:S.est}),changed:(data,groups)=>{if(S.editor===e&&current(e.identity)){S.data=data;S.groups=groups}}};}

 const directory=window.stopflowDirectory;
 function oldClientForm(embedded=false){return `<section class="card sf93-subpage">${embedded?'':`<div class="sf93-subpage-heading"><h3>Fiches clients</h3>${button('service','Retour Service')}</div>`}<form id="sf93ClientSearch"><label>Téléphone<input class="input" type="tel" name="searchPhone" required></label><button class="btn">Rechercher</button></form>${S.client?.client?`<h4>${esc(S.client.client.name)}</h4><p>${esc(S.client.client.phone)} · ${esc(S.client.client.email||'')}</p><ul>${S.client.history.map(b=>`<li>${esc(M.local(b.starts_at).slice(0,10))} · ${esc(M.interval(b))} · ${b.covers} couverts · ${esc(b.status)} · ${M.ids(b).map(id=>esc(tableLabel(id))).join(' + ')}</li>`).join('')}</ul>`:S.client?'<p>Aucune fiche trouvée pour ce téléphone.</p>':''}</section>`;}
 function clientScreen(){
   if(!directory)return oldClientForm();
   return `<section class="sf123-view"><div class="sf123-line sf123-head">${button('service','‹ Service')}<h2>Fiches clients</h2>${newButton()}</div><div id="sf123Directory"></div></section>`;
 }
 function clientIO(){
   const identity=S.key,epoch=S.seq;
   const valid=()=>current(identity)&&S.seq===epoch&&S.bookingAccess.can_view===true;
   return {
     est:S.est,rpc,current:valid,manage:()=>valid()&&S.bookingAccess.can_manage===true,
     interval:displayInterval,tables:b=>M.ids(b).map(tableLabel).join(' + '),
     reserve:c=>{if(valid()&&S.bookingAccess.can_manage&&S.tab==='clients')void action('new','',c)},
     legacy:host=>{if(valid()&&!host.querySelector('#sf93ClientSearch'))host.innerHTML='<p class="sf123-message">Recherche disponible par numéro exact.</p>'+oldClientForm(true)}
   };
 }
 function editContact(){
   const form=S.form,contact=form?.contact;
   if(!directory||!contact||M.phone(form.phone)!==contact.phone||!S.bookingAccess.can_manage)return;
   directory.edit(root(),contact,clientIO(),saved=>{
     if(S.form!==form||M.phone(form.phone)!==saved.phone)return;
     form.contact=saved;form.name=saved.name;form.email=saved.email||'';form.dirty=true;
     S.notice='Fiche client mise à jour.';S.error='';render();
   });
 }
 function render(){camera?.unbind();layout?.unbind();stopBookingGesture?.();document.querySelectorAll?.('[data-pilot-action=service-closures]').forEach(b=>{if(S.serviceState.can_close)b.style.removeProperty('display');else b.style.setProperty('display','none','important');});const node=root();if(!node)return;node.classList?.toggle('sf94-editing',Boolean(S.editor));const mapping=[];if(S.inlineBooking&&!S.loading&&!S.rows.some(b=>b.id===S.selectedBooking&&M.inService(b,S.period)))clearFocus();const matchingRows=S.rows.filter(b=>(S.period==='tous'||M.period(M.local(b.starts_at))===S.period)&&M.searchMatches(b,S.search,S.data));
  const visible=matchingRows.filter(b=>b.status==='confirmed');
  const cancelledCount=matchingRows.filter(b=>b.status==='cancelled').length;
  const rows=S.showCancelled?matchingRows:matchingRows.filter(b=>b.status!=='cancelled');
  const toggleCancelled=cancelledCount||S.showCancelled?`<button type="button" class="btn" data-service-action="toggle-cancelled" aria-pressed="${S.showCancelled}" style="color:#92192b;background:#fff3f4;min-height:40px;width:100%;white-space:normal">${S.showCancelled?'Masquer':'Afficher'} les annulations (${cancelledCount})</button>`:'';
  const title=S.day?new Intl.DateTimeFormat('fr-BE',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long'}).format(new Date(S.day+'T12:00:00Z')):'Service';
  node.innerHTML=`${S.tab==='clients'&&directory?'':`<header class="sf93-toolbar"><div class="sf93-date-nav"><button type="button" class="btn sf93-day-arrow" data-service-action="previous-day" aria-label="Jour précédent">‹</button><div class="sf93-date-field"><input type="text" class="input sf93-date-display-input" inputmode="numeric" name="dayDisplay" aria-label="Date du service, jour/mois/année" placeholder="jj/mm/aaaa" value="${esc(M.belgian(S.day))}"><label class="sf93-calendar-button"><span aria-hidden="true">▦</span><input type="date" name="day" class="sf93-native-calendar" aria-label="Ouvrir le calendrier" value="${esc(S.day)}"></label></div><button type="button" class="btn sf93-today" data-service-action="today" aria-label="Aujourd’hui, tous les services">Aujourd’hui</button><button type="button" class="btn sf93-day-arrow" data-service-action="next-day" aria-label="Jour suivant">${S.day===nowDay()?`<span class="sf-next-label">Demain</span><span class="sf-next-arrow">›</span>`:"›"}</button></div><div class="sf93-periods" role="group" aria-label="Service à afficher">${serviceButtons()}</div><div class="sf93-toolbar-actions">${newButton()}</div></header><div class="sf93-page-heading"><div><span class="sf93-kicker">Service</span><h2>${esc(title)}</h2></div><span>${visible.length} réservations · ${visible.reduce((n,b)=>n+b.covers,0)} couverts</span></div>`}<div class="sf93-status ${S.error?'error':''}" role="${S.error?'alert':'status'}" aria-live="polite">${esc(S.error||S.notice)}</div>${mapping.length?`<p class="sf93-mapping">Correspondance des zones réelles à confirmer : ${mapping.map(esc).join(', ')}. Identifiants et positions conservés.</p>`:''}${S.physicalIntent?`<div class="card">Réglage à vérifier. ${button('physical-reconcile','Relire les réglages')}</div>`:''}${S.pending?`<div class="card">Envoi à vérifier. ${button('reconcile','Relire le résultat')}${button('retry','Reprendre le même envoi')}</div>`:''}${S.loading?'<p role="status">Chargement du service…</p>':''}${S.tab==='clients'?clientScreen():S.editor?`<div class="sf93-subpage"><div class="sf93-subpage-heading"><h2>Éditeur du plan</h2>${button('close-editor','Retour Service')}</div>${editor()}</div>`:`<div class="sf93-layout ${S.expanded?'sf94-expanded':''}"><aside class="sf93-reservations"><div class="sf93-list-heading"><div><h3>Réservations <span class="sf93-count">${visible.length}</span></h3><span class="sf93-total-covers">${visible.reduce((n,b)=>n+b.covers,0)} couverts</span></div><button type="button" class="btn sf93-refresh" data-service-action="refresh" aria-label="Actualiser les réservations">↻</button></div>${form()}${placement()}${closures()}${!S.form&&!S.detailOpen?`<label class="sf93-search"><span class="sf93-sr-only">Nom ou table</span><input type="search" class="input" name="search" aria-label="Nom ou table" placeholder="Nom ou table" autocomplete="off" value="${esc(S.search)}"></label>`:''}${S.detailOpen&&(!S.inlineBooking||S.tableBookings)&&!S.form&&!S.placement&&!S.closureForm?detail():`<div class="sf93-list">${tablePanel()}${S.loading?'':toggleCancelled}${!S.loading&&!S.error&&!rows.length&&!cancelledCount?(S.search?`<div class="sf93-empty"><strong>Aucun résultat</strong><p>Essayez un autre nom ou numéro de table.</p>${button('clear-search','Effacer la recherche')}</div>`:'<div class="sf93-empty"><strong>Agenda vide</strong><p>Aucune réservation pour cette date et ce service.</p></div>'):''}${reservationList(S.loading?[]:rows)}</div>`}</aside><section class="sf93-floor" aria-label="Plan sélectionné">${commonPlan()}</section></div>`}`;
  follow?.sync(node);
  const host=node.querySelector('#sf123Directory');
  if(host&&directory&&current(S.key)&&S.bookingAccess.can_view&&!S.loading)directory.start(host,clientIO());
  // Let the native click open the discard confirmation after touchend, once.
  node.querySelector('#sf93BookingForm [data-service-action=close]')?.setAttribute('data-sf73-common-tap','1');
  node.onclick=e=>{if(suppressBookingClick&&e.target.closest?.('[data-service-table]')){e.preventDefault();return}const table=e.target.closest?.('[data-service-table]');if(table){void action('table',table.dataset.serviceTable);return}const mark=e.target.closest?.('[data-mark]');if(mark&&S.editor){void action('mark',mark.dataset.mark);return}const b=e.target.closest?.('[data-service-action]');if(b){e.preventDefault();if(['note','invoice-info'].includes(b.dataset.serviceAction))e.stopPropagation();void action(b.dataset.serviceAction,b.dataset.id)}};
  node.onkeydown=e=>{if(e.target.name==='dayDisplay'&&e.key==='Enter'){e.preventDefault();node.onchange({target:e.target});return}if(['Enter',' '].includes(e.key)&&e.target.dataset.serviceTable){e.preventDefault();void action('table',e.target.dataset.serviceTable)}};
  node.oninput=e=>{if(follow?.choose(e.target))return;if(e.target.name==='search'){S.search=e.target.value;const cursor=e.target.selectionStart;render();const input=root()?.querySelector('[name=search]');input?.focus?.();if(typeof cursor==='number')input?.setSelectionRange?.(cursor,cursor);return}if(S.editor&&e.target.form?.id==='sf93Group'){const editor=S.editor;editor.group||={id:'',version:null,name:'',table_ids:[],active:true};if(e.target.name==='groupName')editor.group.name=e.target.value;if(e.target.name==='groupActive')editor.group.active=e.target.checked;if(e.target.name==='member'){editor.group.table_ids=editor.group.table_ids.filter(id=>id!==e.target.value);if(e.target.checked)editor.group.table_ids.push(e.target.value)}editor.groupDirty=true;return}if(S.placement&&e.target.name==='sharedConsent'){S.placement.consent=e.target.checked;return}if(S.closureForm&&e.target.form?.id==='sf93ClosureForm'){S.closureForm[e.target.name]=e.target.value;return}const d=S.form;if(!d||!['phone','email','name','date','arrival','departure','covers','note'].includes(e.target.name))return;d[e.target.name]=e.target.value;d.dirty=true;
    if(e.target.name==='phone'&&d.contact&&M.phone(d.phone)!==d.contact.phone){
      if(d.name===d.contact.name)d.name='';
      if(d.email===(d.contact.email||''))d.email='';
      d.contact=null;
      const name=node.querySelector('#sf93BookingForm [name=name]'),mail=node.querySelector('#sf93BookingForm [name=email]');
      if(name)name.value=d.name;if(mail)mail.value=d.email;
      node.querySelector('[data-service-action=correct-contact]')?.remove();
    }if(['date','arrival','departure'].includes(e.target.name))d.timeChanged=true;};
  node.onchange=async e=>{if(follow?.choose(e.target))return;if(S.form&&['invoice_payment','restomax_client_ready'].includes(e.target.name)){const d=S.form;d[e.target.name]=e.target.checked;d.dirty=true;if(!d.invoice_payment)d.restomax_client_ready=false;const scroll=e.target.form.scrollTop;render();const f=root()?.querySelector('#sf93BookingForm');if(f)f.scrollTop=scroll;return;}if(e.target.name==='search'){node.oninput(e);return}if(e.target.name==='dayDisplay'){const day=M.parseBelgian(e.target.value);if(!day){S.error='Date invalide : utilisez jj/mm/aaaa.';render();return}if(await leave()){S.showCancelled=false;clearFocus();S.day=day;void refresh()}else e.target.value=M.belgian(S.day);return}if(e.target.name==='servicePlan'){if((layout?.active()||S.form||S.placement||S.closureForm)&&!await leave()){render();return}S.plan=e.target.value;S.planZoom=1;clearFocus();render();return}if(e.target.name==='planTime'){S.planTime=e.target.value;render();return}if(['date','arrival','departure','covers','sharedConsent'].includes(e.target.name)){node.oninput(e);if(S.form&&e.target.name==='date'&&S.form.date!==S.day){void readFormCalendar(S.form);}else if(S.form&&['date','arrival','departure'].includes(e.target.name))render();return}if(e.target.name==='day'){if(!/^\d{4}-\d\d-\d\d$/.test(e.target.value)){e.target.value=S.day;return}if(await leave()){S.showCancelled=false;clearFocus();S.day=e.target.value;void refresh()}else e.target.value=S.day}if(e.target.name==='editorItem'){S.editor.selected=e.target.value;render()}if(e.target.name==='editorRoom'){if(!(S.editor.dirty||S.editor.groupDirty)||await ask('Abandonner le brouillon de cette zone ?')){S.editor=beginEditor(e.target.value);render()}}};
  planSync?.start();
  if(!S.editor){
   if(layout?.active()){
    camera?.freeze(node);
    layout.bind(node);
   }else{
    bindBookingGesture(node);
    camera?.bind(node);
   }
  }
  if(typeof window.requestAnimationFrame==='function')window.requestAnimationFrame(resizeWorkspace);
  if(S.editor){const e=S.editor;window.stopflowPlanEditor.bind(node,e,{...editorIO(e),save:()=>window.stopflowPlanEditor.save(e,editorIO(e)),reconcile:async()=>{try{await window.stopflowPlanEditor.reconcile(e,editorIO(e));e.error=false;e.message='Dernier envoi relu. Cliquez sur Enregistrer pour poursuivre les changements restants.';}catch(err){e.error=true;e.message='Résultat toujours non confirmé. Le brouillon et le reçu sont conservés.';}render();},confirm:message=>ask(message),prompt:(message,value)=>prompt(message,value),exit:async()=>{if(e.busy||e.pending)return;if((window.stopflowPlanEditor.dirty(e)||e.groupEditing)&&!await ask('Quitter en conservant le brouillon local ? Aucun changement non enregistré ne sera envoyé.'))return;window.stopflowPlanEditor.persist(e,sessionStorage);if(S.data.rooms.some(r=>r.id===e.room))S.plan=e.room;S.editor=null;void refresh();}});if(typeof window.requestAnimationFrame==='function')window.requestAnimationFrame(()=>{const w=node.querySelector('.sf94-workspace');if(w)node.style.setProperty('--sf94-height',Math.max(280,window.innerHeight-w.getBoundingClientRect().top-18)+'px');});}
  if(S.revealBooking&&!S.loading&&!S.form&&(!S.detailOpen||S.inlineBooking)&&typeof window.requestAnimationFrame==='function')window.requestAnimationFrame(()=>{const list=node.querySelector('.sf93-list'),row=node.querySelector('[data-service-booking="'+S.revealBooking+'"]');if(list&&row){const a=list.getBoundingClientRect(),b=row.getBoundingClientRect();list.scrollTop+=b.height>=a.height?b.top-a.top:Math.max(0,b.bottom-a.bottom)+Math.min(0,b.top-a.top);S.revealBooking='';}});
  node.onsubmit=e=>{e.preventDefault();if(e.target.reportValidity&&!e.target.reportValidity())return;void submit(e.target)};
 }
 async function refresh(){const k=S.key,epoch=S.seq,readToken=++S.readSeq;if(S.form){S.checked='';S.choices=[]}S.loading=true;S.error='';render();try{const [read,rows,groups,state]=await Promise.all([rpc('reservations_read',{p_establishment_id:S.est}),rpc('reservations_service_day',{p_est:S.est,p_day:S.day}),rpc('reservations_service_groups',{p_est:S.est}),rpc('reservations_service_state',{p_est:S.est,p_day:S.day})]);if(!current(k)||epoch!==S.seq||readToken!==S.readSeq)return;S.data=read;S.rows=rows.filter(b=>M.local(b.starts_at).slice(0,10)===S.day);S.groups=groups;S.serviceState=state;if(!read.rooms.some(r=>r.id===S.plan)||state.hidden_plans.includes(S.plan)){S.plan=read.rooms.find(r=>r.active&&r.name==='Restaurant & Taverne'&&read.layouts.some(l=>l.room_id===r.id&&l.status==='active'))?.id||read.rooms.find(r=>r.active)?.id||'';S.planZoom=1;}}catch(e){if(current(k)&&epoch===S.seq&&readToken===S.readSeq){S.rows=[];clearFocus();S.serviceState.table_blocks=[];S.serviceState.block_services=[];S.error=error(e)}}finally{if(current(k)&&epoch===S.seq&&readToken===S.readSeq){S.loading=false;render()}}}
 // The shell can render several times while the first access check is in flight.
 let opening;
 function mount(){
  const before=S.seq,task=mountService();
  if(before!==S.seq)opening=task;
  return task;
 }
 async function mountService(){if(!root())return;const c=context(),k=c?.actor&&c.establishmentId?JSON.stringify([c.actor,c.establishmentId]):'';if(k===S.key){render();planSync?.wake();return}planSync?.stop();layout?.reset();dismissNote(false);S.seq++;Object.assign(S,{key:k,actor:c?.actor||'',est:c?.establishmentId||'',day:M.local(new Date().toISOString()).slice(0,10),period:'tous',planTime:'12:00',rows:[],groups:[],selected:[],selectedBooking:'',revealBooking:'',inlineBooking:false,tableFocus:null,openNote:'',detailOpen:false,search:'',form:null,editor:null,choices:[],checked:'',pending:null,physicalIntent:null,tab:'service',client:null,busy:false,plan:'',planZoom:1,serviceState:{closures:[],hidden_plans:[],can_close:false},placement:null,tableBookings:null,dragBooking:'',closureForm:null,notice:'',error:'',access:{},bookingAccess:{},data:{rooms:[],tables:[],layouts:[],elements:[]}});if(!k){render();return}try{const raw=sessionStorage.getItem(key());if(raw){S.pending=JSON.parse(raw);if(S.pending.key!==k)throw Error()}const physical=sessionStorage.getItem(key()+':physical');if(physical){S.physicalIntent=JSON.parse(physical);if(S.physicalIntent.key!==k)throw Error()}}catch{S.pending={invalid:true};S.error='Reçu local illisible : aucune nouvelle écriture.'}try{const [a,b]=await Promise.all([rpc('reservations_context',{}),rpc('reservations_booking_context',{p_establishment_id:S.est})]);if(!current(k))return;S.access=a.establishments.find(e=>e.id===S.est)||{};S.bookingAccess=b;if(!b.can_view||b.timezone!=='Europe/Brussels')throw {code:'42501'};await refresh()}catch(e){if(current(k)){S.error=error(e);render()}}}
 function matching(row,p){if(p.kind==='table-block')return blockMatches(row,p.args);if(p.kind==='closure-day'){const a=p.args.p_payload;return row?.day===a.day&&row?.service===a.service&&row?.closed===a.active;}if(p.kind==='operation'){const a=p.args.p_payload;return Boolean(row&&row.id===a.id&&row.establishment_id===S.est&&row.status==='confirmed'&&row.version===(a.version===null?1:a.version+1)&&row.contact_name===a.name&&row.contact_phone===M.phone(a.phone)&&Number(row.covers)===a.covers&&row.note===a.note&&(!Object.hasOwn(a,'invoice_payment')||row.invoice_payment===a.invoice_payment)&&(!Object.hasOwn(a,'restomax_client_ready')||row.restomax_client_ready===a.restomax_client_ready)&&row.departure_explicit===a.departure_explicit&&M.local(row.starts_at)===a.start&&(!a.departure_explicit||M.local(row.ends_at)===a.end)&&(a.mode!=='manual'||JSON.stringify([...M.ids(row)].sort())===JSON.stringify([...a.ids].sort())))}if(p.kind==='presence')return row?.id===p.args.p_id&&row.establishment_id===S.est&&row.status==='confirmed'&&row.version===p.args.p_version+1&&row.presence_state===p.args.p_state&&(p.args.p_state==='expected'?!row.arrived_at&&!row.departed_at:Boolean(row[p.args.p_state==='arrived'?'arrived_at':'departed_at']));if(p.kind==='closure')return row?.id===p.args.p_payload.id;if(p.kind==='visibility')return true;if(!row||row.id!==p.args.p_id||row.establishment_id!==S.est)return false;if(p.kind==='cancel')return row.status==='cancelled'&&row.version===p.args.p_expected_version+1;const a=p.args,c=S.groups.find(g=>g.id===a.p_resource),ids=a.p_members||(a.p_kind==='group'?c?.table_ids:[a.p_resource]);return row.status==='confirmed'&&row.contact_name===a.p_name&&row.contact_phone===M.phone(a.p_phone)&&Number(row.covers)===a.p_covers&&M.local(row.starts_at)===a.p_start&&M.local(row.ends_at)===a.p_end&&JSON.stringify([...M.ids(row)].sort())===JSON.stringify([...(ids||[])].sort())&&row.version===(a.p_version===null?1:a.p_version+1)}
 async function confirmed(p){if(p.kind==='table-block')return blockConfirmed(p);if(p.kind==='closure-day'){const a=p.args.p_payload,state=await rpc('reservations_service_state',{p_est:S.est,p_day:a.day});if(M.serviceClosed(state.closures,a.day,a.service)!==a.active)throw Error();sessionStorage.removeItem(key());S.pending=null;S.notice=(a.active?'Fermeture':'Réouverture')+' du '+M.belgian(a.day)+' · '+(a.service==='midi'?'Midi':'Soir')+' confirmée et relue. Les autres dates et services sont conservés.';await refresh();broadcast?.postMessage({changed:true});return;}if(p.kind==='closure'||p.kind==='visibility'){const state=await rpc('reservations_service_state',{p_est:S.est,p_day:p.kind==='closure'?p.args.p_payload.first:S.day});if(p.kind==='closure'){const a=p.args.p_payload,c=state.closures.find(c=>c.id===a.id);if(!c||c.active!==a.active||c.version!==(a.version===null?1:a.version+1))throw Error();}else if(state.hidden_plans.includes(p.args.p_room)!==p.args.p_hidden)throw Error();sessionStorage.removeItem(key());S.pending=null;S.closureForm=null;const notice=p.kind==='closure'?'Fermeture mise à jour et relue.':'Choix de plans mis à jour et relus.';S.notice='';await refresh();S.notice=notice;render();return}const row=await rpc('reservations_booking_one',{p_establishment_id:S.est,p_id:p.kind==='operation'?p.args.p_payload.id:p.args.p_id});if(!matching(row,p))throw Error();const recent=p.formSnapshot&&S.form&&p.formSnapshot!==JSON.stringify(S.form)?S.form:null;const recentSlot=recent&&M.slot(recent);sessionStorage.removeItem(key());S.pending=null;S.form=recent;if(recent){delete recent.operatorId;recent.id=row.id;recent.intent=row.id;recent.version=row.version;recent.originalStart=M.local(row.starts_at);recent.originalEnd=M.local(row.ends_at)||null;recent.originalCovers=row.covers;recent.originalDepartureExplicit=row.departure_explicit!==false;recent.timeChanged=recentSlot.start!==recent.originalStart||recentSlot.end!==recent.originalEnd;recent.dirty=true;}S.placement=null;const inline=S.inlineBooking;clearFocus();S.detailOpen=p.kind==='presence'&&row.presence_state!=='departed';S.inlineBooking=S.detailOpen&&inline;S.search='';S.selectedBooking=S.revealBooking=p.kind==='cancel'?'':row.id;S.selected=p.kind==='cancel'?[]:M.ids(row);if(p.kind!=='cancel')choosePlan(S.selected);S.showCancelled=false;S.day=M.local(row.starts_at).slice(0,10);if(!M.inService(row,S.period)&&p.kind!=='cancel')S.period='tous';if(row.presence_state==='departed')clearFocus();S.notice=p.kind==='presence'?({arrived:'Arrivée enregistrée.',expected:'Pointage annulé. La réservation est de nouveau en attente.',departed:'Départ enregistré. Les tables de cette réservation sont libérées.'})[row.presence_state]:p.kind==='cancel'?'Annulation confirmée ; toutes les tables sont libérées.':row.placement_state==='unplaced'?'Réservation enregistrée et relue : À placer.':'Réservation enregistrée et relue.';if(recent)S.notice+=' Saisie plus récente conservée : confirmez-la séparément.';await refresh();broadcast?.postMessage({changed:true})}
 async function send(p,previous=false){if(S.busy||p.invalid||(S.pending&&p!==S.pending))return;const k=S.key,epoch=S.seq;S.busy=true;S.notice='';let requested=false,ack=false;render();try{sessionStorage.setItem(key(),JSON.stringify(p));S.pending=p;requested=true;const row=p.operatorId?await rpc('reservations_tablet_action',{p_est:S.est,p_action:p.kind,p_operator:p.operatorId,p_args:p.args}):await rpc(p.kind==='table-block'?'reservations_service_block':p.kind==='operation'?'reservations_service_confirm':(p.kind==='closure'||p.kind==='closure-day')?'reservations_service_close':p.kind==='visibility'?'reservations_service_plan_visibility':p.kind==='presence'?'reservations_service_presence':p.kind==='cancel'?'reservations_cancel_booking':'reservations_service_save',p.args);ack=true;if(!matching(row,p))throw Error();await confirmed(p)}catch(e){if(!current(k)||epoch!==S.seq)return;if(requested&&!previous&&!ack&&['23P01','40001','42501','22023','23514','23505','22P02'].includes(e?.code)){sessionStorage.removeItem(key());S.pending=null;S.checked='';S.choices=[];if(S.placement&&e?.code==='40001'){S.placement.evidence=null;S.placement.consent=false;}}if(!previous&&['BOOKING_OPERATOR_REQUIRED','BOOKING_OPERATOR_INVALID'].includes(e?.message)){
   // The tablet may already have the page open when attribution is enabled.
   follow?.invalidate();
   if(S.form)delete S.form.operatorId;
   if(S.placement)delete S.placement.operatorId;
   if(S.bookingAccess?.attribution?.mode!=='tablet'){
    try{const ctx=await rpc('reservations_booking_context',{p_establishment_id:S.est});if(ctx.can_view)S.bookingAccess=ctx}
    catch{/* Never retry a write automatically. */}
    if(!current(k)||epoch!==S.seq)return;
   }
  }
  if(!S.pending&&(p.kind==='table-block'||e?.message==='SERVICE_TABLE_BLOCKED'))await refresh();
  if(!current(k)||epoch!==S.seq)return;
  S.error=requested?error(e):'Reçu non enregistrable : aucun envoi effectué.'}finally{if(current(k)&&epoch===S.seq){S.busy=false;render()}}}
 async function action(a,id,selectedClient=null,preset=null){if(S.busy)return;try{
  if(a.startsWith('layout-')){await layout?.action(a);return}
  if(layout?.active()){
   if(['table','mark','plan-zoom-in','plan-zoom-out','plan-center','expand-plan'].includes(a))return;
   if(!await leave())return;
   render();
  }
  if(a==='unpick'){clearFocus();S.notice='';S.error='';render();return}
  if(a==='booking-detail'){if(S.selectedBooking===id){S.inlineBooking=false;render()}return}
  if(['reserve-table','block-table','release-table'].includes(a)){await tableAction(a,id);return}
  if(a==='retry-history'){follow?.invalidate();render();return}
  if(a==='correct-contact'){editContact();return;}
  if(a==='retry-form-calendar'){await readFormCalendar(S.form);return;}if(a==='today'){if(!await leave())return;S.showCancelled=false;S.day=nowDay();S.period='tous';clearFocus();S.dragBooking='';await refresh();return;}
  if(a==='toggle-service'){if(!S.serviceState.can_close||S.pending||S.loading||!['midi','soir'].includes(id))return;const identity=S.key,epoch=S.seq,day=S.day,closed=M.serviceClosed(S.serviceState.closures,day,id);if(!await leave())return;const expected=M.closed(S.serviceState.closures,day,id).map(c=>({id:c.id,version:c.version}));if(!await ask((closed?'Rouvrir':'Fermer')+' le '+(id==='midi'?'Midi':'Soir')+' du '+M.belgian(day)+' uniquement ? Les réservations existantes et les autres dates sont conservées.',{title:closed?'Réouverture du service':'Fermeture du service',accept:closed?'Rouvrir ce service':'Fermer ce service'}))return;if(!current(identity)||epoch!==S.seq||S.day!==day)return;await send({key:S.key,kind:'closure-day',args:{p_est:S.est,p_request:uid(),p_payload:{mode:'day',day,service:id,active:!closed,expected}}});return;}
  if(a==='new'&&(S.loading||M.serviceClosed(S.serviceState.closures,S.day,S.period))){S.error='Ce service est fermé. Sélectionnez un service ouvert.';render();return;}

  if(a==='plan-zoom-in'||a==='plan-zoom-out'||a==='plan-center'){if(camera&&!S.editor){if(a==='plan-center'){camera.reset();layout?.fit();render()}else camera.zoom(a);return}S.planZoom=a==='plan-center'?1:Math.max(.6,Math.min(3,S.planZoom*(a==='plan-zoom-in'?1.2:1/1.2)));render();return;}if(a==='expand-plan'){S.expanded=!S.expanded;render();return;}if(a==='previous-day'||a==='next-day'){if(await leave()){S.showCancelled=false;S.day=M.shiftDay(S.day,a==='previous-day'?-1:1);clearFocus();await refresh()}return}if(a==='close-detail'){if(S.dragBooking==='choose')S.dragBooking='';clearFocus();render();return}if(a==='toggle-cancelled'){
    S.showCancelled=!S.showCancelled;
    if(!S.showCancelled&&S.rows.some(b=>b.id===S.selectedBooking&&b.status==='cancelled')){S.selectedBooking='';S.selected=[];}
    render();root()?.querySelector('[data-service-action="toggle-cancelled"]')?.focus();return;
  }if(a==='clear-search'){S.search='';render();return}if(a==='note'||a==='invoice-info'){const b=S.rows.find(b=>b.id===id);if(b&&(a!=='note'||b.note?.trim()))showBookingNote(b,a);return}if(a==='period'){if((layout?.active()||S.form||S.placement||S.closureForm)&&!await leave())return;clearFocus();S.showCancelled=false;S.period=id;if(id==='midi')S.planTime='12:00';if(id==='soir')S.planTime='19:00';render();return}if(a==='form-placement'){if(!S.form||S.form.id||S.pending)return;S.form.manualIds||=[];S.form.dirty=true;S.selected=[...S.form.manualIds];render();return}if(a==='form-auto'){if(!S.form||S.pending)return;S.form.manualIds=null;S.form.dirty=true;S.selected=[];render();return}if(a==='table'&&S.form){if(!Array.isArray(S.form.manualIds))return;const d=S.form,period=d.arrival?M.period(d.date+'T'+d.arrival):d.service;
   if(!d.manualIds.includes(id)&&d.date===S.day&&blockFor(id,period)?.blocked)throw {message:'SERVICE_TABLE_BLOCKED'};
   S.error='';d.manualIds=d.manualIds.includes(id)?d.manualIds.filter(x=>x!==id):[...d.manualIds,id];d.dirty=true;S.selected=[...d.manualIds];render();return}if(a==='table'&&S.placement){const p=S.placement,b=S.rows.find(x=>x.id===p.id);
   if(b&&!p.ids.includes(id)&&blockFor(id,M.period(M.local(b.starts_at)))?.blocked)throw {message:'SERVICE_TABLE_BLOCKED'};
   S.error='';p.ids=p.ids.includes(id)?p.ids.filter(x=>x!==id):[...p.ids,id];p.evidence=null;p.consent=false;S.selected=p.ids;render();return}
  if(a==='table'){
   if(!S.editor){
    if(S.loading||S.pending||S.closureForm)return;
    clearFocus();S.dragBooking='';S.expanded=false;S.selected=[id];S.notice='';
    const matches=S.rows.filter(b=>M.occupies(b)&&M.inService(b,S.period)&&M.ids(b).includes(id));
    if(matches.length===1)focusBooking(matches[0]);
    else if(matches.length>1){S.tableBookings=id;S.detailOpen=true;}
    else S.tableFocus={day:S.day,plan:S.plan,id};
   }else S.selected=[id];
   if(S.editor){const t=S.data.tables.find(t=>t.id===id);if(t.room_id!==S.editor.room){if((S.editor.dirty||S.editor.groupDirty)&&!await ask('Abandonner le brouillon de cette zone ?'))return;S.editor=beginEditor(t.room_id)}S.editor.selected=S.editor.elements.find(e=>e.table_id===id)?.id||''}render();return}if(a==='mark'&&S.editor){const e=S.editor.elements.find(e=>e.id===id);if(e.room_id!==S.editor.room){if((S.editor.dirty||S.editor.groupDirty)&&!await ask('Abandonner le brouillon de cette zone ?'))return;S.editor=beginEditor(e.room_id)}S.editor.selected=id;render();return}
  if(a==='select'){
   if((S.form||S.placement||S.closureForm)&&!await leave())return;
   const b=S.rows.find(b=>b.id===id);if(!b)return;
   if(S.inlineBooking&&S.detailOpen&&S.selectedBooking===id)clearFocus();
   else focusBooking(b);
   render();return
  }
  if(a==='closures'){if(!S.serviceState.can_close||!await leave())return;S.tab='service';S.closureForm={first:S.day,last:S.day,service:S.period};S.expanded=false;render();return}if(a==='closures-close'){S.closureForm=null;render();return}if(a==='reopen'){const c=S.serviceState.closures.find(c=>c.id===id);if(!c)return;await send({key:S.key,kind:'closure',args:{p_est:S.est,p_request:uid(),p_payload:{id:c.id,version:c.version,first:c.first_day,last:c.last_day,service:c.service,active:false}}});return}if(a==='show-plan'||a==='hide-plan'){await send({key:S.key,kind:'visibility',args:{p_est:S.est,p_room:id,p_hidden:a==='hide-plan'}});return}
  if(a==='placement-refresh'){await refresh();const p=S.placement,b=S.rows.find(b=>b.id===p?.id);if(p&&b){p.version=b.version;p.original=[...M.ids(b)];p.evidence=null;p.consent=false;S.notice='Attribution actuelle relue. Votre nouvelle sélection est conservée : vérifiez-la avant confirmation.';render();}return}if(a==='drag-choose'){const b=S.rows.find(b=>b.id===id&&M.occupies(b));if(!b)return;S.dragBooking=id;S.tableBookings=null;S.detailOpen=false;S.notice='Appui prolongé sur '+b.contact_name+' dans sa table, puis glissez vers la destination. Aucun déplacement sans confirmation.';S.selectedBooking=id;S.selected=M.ids(b);render();return}if(a==='place'){if(!S.bookingAccess.can_manage||!await leave())return;const b=S.rows.find(x=>x.id===id&&x.status==='confirmed');if(!b)return;if(b.presence_state==='departed')return;S.placement={id,version:b.version,original:[...M.ids(b)],ids:[...M.ids(b)],evidence:null,consent:false};S.detailOpen=false;S.expanded=false;S.selected=[...S.placement.ids];render();return}if(a==='placement-close'){S.placement=null;S.selected=[];render();return}
  if(a==='placement-preview'||a==='placement-confirm'){const p=S.placement,b=S.rows.find(b=>b.id===p?.id);if(!p||!b||!p.ids.length)throw {code:'22023'};const operatorId=operator(p),payload={id:b.id,version:p.version,room:S.plan,mode:'manual',ids:[...p.ids],name:b.contact_name,phone:b.phone||b.contact_phone,email:b.email||b.contact_email||'',start:M.local(b.starts_at),end:M.local(b.ends_at),covers:b.covers,note:b.note||'',departure_explicit:b.departure_explicit!==false};if(!await prepareManual(payload,()=>S.placement===p&&p.operatorId===operatorId))return;await send({key:S.key,kind:'operation',operatorId,args:{p_est:S.est,p_request:uid(),p_payload:payload}});return}
  if(a==='physical-reconcile'){await physicalConfirm();render();return}if(a==='reconcile'){if(S.pending&&!S.pending.invalid)await confirmed(S.pending);return}if(a==='retry'){if(S.pending&&!S.pending.invalid)await send(S.pending,true);return}
  if(a==='close'){if(await leave())render();return}if(a==='close-editor'){if(await leave())render();return}
  if(['new','edit','clients','service','editor','refresh'].includes(a)&&!await leave())return;
  if(a==='refresh'){await refresh();return}if(a==='clients'){S.tab='clients';S.client=null;S.error='';S.notice='';render();return}if(a==='service'){S.tab='service';S.client=null;S.error='';S.notice='';render();return}
  if(a==='editor'){if(!S.access.can_manage_layouts)throw {code:'42501'};S.tab='service';S.editor=beginEditor(S.plan||S.data.rooms.find(r=>r.active)?.id);if(!window.stopflowPlanEditor.dirty(S.editor)&&!S.editor.pending&&S.plan)window.stopflowPlanEditor.setRoom(S.editor,S.plan);render();return}
  if(a==='lookup'){if(!S.form)return;const form=S.form,phone=form.phone;const result=await rpc('reservations_service_clients',{p_est:S.est,p_phone:phone});if(S.form!==form||form.phone!==phone)return;form.contact=result.client||null;if(result.client){S.form.name=result.client.name;S.form.email=result.client.email||'';S.form.dirty=true;S.notice='Fiche retrouvée.'}else S.notice='Nouveau client : complétez le nom.';render();return}
  if(a==='available'){const d=S.form;if(!d)return;const v=M.slot(d);if(!d.date||!d.arrival||(d.departure&&(!v.end||v.end<=v.start))||(!M.arrivals.includes(d.arrival)&&v.start!==d.originalStart)||!Number.isInteger(Number(d.covers))||Number(d.covers)<1)throw {code:'22023'};const sig=signature(),k=S.key,form=d;const data=await rpc('reservations_service_available',{p_est:S.est,p_start:v.start,p_end:v.end,p_covers:Number(d.covers),p_exclude:d.id||null});if(!current(k)||S.form!==form||sig!==signature())return;S.choices=data;S.checked=sig;if(!data.some(c=>c.kind+':'+c.id===d.resource))d.resource='';S.notice=data.length?'Choisissez une table ou un jumelage.':'Aucune disponibilité pour ce créneau et ces couverts.';S.error='';render();return}
  if(!S.bookingAccess.can_manage||S.pending)throw {code:'42501'};
  if(a==='new'){
   if(preset&&(pickedTable()?.id!==preset.id||preset.day!==S.day||preset.room!==S.plan||blockFor(preset.id,preset.period)?.blocked||busyTable(preset.id,preset.period)||M.serviceClosed(S.serviceState.closures,S.day,preset.period)))return;
   if(S.serviceState.hidden_plans.includes(S.plan))throw {code:'22023'};S.expanded=false;S.detailOpen=false;S.tab='service';S.form={id:'',intent:uid(),version:null,name:'',phone:'',email:'',date:S.day,arrival:'',departure:'',service:S.period,note:'',invoice_payment:false,restomax_client_ready:false,covers:'',resource:'',manualIds:null,dirty:false};
    if(preset){
    Object.assign(S.form,{service:preset.period,manualIds:[preset.id],dirty:true});
    S.period=preset.period;
   }
   if(selectedClient)Object.assign(S.form,{contact:selectedClient,name:selectedClient.name,phone:selectedClient.phone,email:selectedClient.email||'',dirty:true});
    S.client=null;S.error='';S.notice='';S.checked='';S.choices=[];clearFocus();S.selected=preset?[preset.id]:[];S.dragBooking='';render();return}
  const b=S.rows.find(b=>b.id===id);if(!b||b.status!=='confirmed')return;
  if(a==='edit'){S.expanded=false;S.detailOpen=false;const start=M.local(b.starts_at),end=M.local(b.ends_at),members=M.ids(b),g=S.groups.find(g=>JSON.stringify([...g.table_ids].sort())===JSON.stringify([...members].sort()));S.form={id:b.id,intent:b.id,version:b.version,name:b.contact_name,phone:b.phone||'',email:b.email||'',date:start.slice(0,10),arrival:start.slice(11),departure:b.departure_explicit===false?'':end.slice(11),service:M.period(start),note:b.note||'',invoice_payment:b.invoice_payment===true,restomax_client_ready:b.invoice_payment===true&&b.restomax_client_ready===true,originalStart:start,originalEnd:end||null,originalDepartureExplicit:b.departure_explicit!==false,originalCovers:b.covers,timeChanged:false,covers:String(b.covers),resource:'booking:'+b.id,dirty:false};S.checked='';S.choices=[];render();return}
  if(a==='presence'||a==='depart'||a==='undo-arrival'){
   const undo=a==='undo-arrival',depart=a==='depart'||b.presence_state==='arrived';
   if((undo&&b.presence_state!=='arrived')||b.presence_state==='departed')return;
   const next=undo?'expected':depart?'departed':'arrived';
   if(next!=='departed'&&M.local(b.starts_at).slice(0,10)!==nowDay())throw {message:'ARRIVAL_TODAY_ONLY'};
   const who=undo?await authorize(b,'Repasser cette réservation en attente et conserver ses tables ?',
    {title:'Annuler le pointage',accept:'Repasser en attente'},'Pointage annulé par'):
    await authorize(b,depart?'Marquer le départ et libérer les tables de cette réservation ?':'Marquer l’arrivée de '+b.contact_name+' ?',
     {title:depart?'Départ du client':'Arrivée du client',accept:depart?'Marquer parti':'Marquer arrivé'},depart?'Départ enregistré par':'Arrivée enregistrée par');
   if(!who)return;await send({key:S.key,kind:'presence',operatorId:who===true?undefined:who,args:{p_est:S.est,p_request:uid(),p_id:b.id,p_version:b.version,p_state:next}});return;}
  if(a==='cancel'&&await leave()){const who=await authorize(b,'Annuler et libérer toutes les tables de cette réservation ?',{title:'Annuler la réservation',accept:'Annuler la réservation',cancel:'Conserver',destructive:true},'Annulation par');if(who)await send({key:S.key,kind:'cancel',operatorId:who===true?undefined:who,args:{p_establishment_id:S.est,p_id:b.id,p_expected_version:b.version}});}
 }catch(e){S.error=error(e);render()}}

 const norm=x=>JSON.stringify(x,(_,v)=>typeof v==='number'?Number(v):v);
 async function physicalConfirm(){const p=S.physicalIntent;if(!p||p.key!==S.key||p.invalid)throw Error();const a=p.args;if(p.kind==='group'){const groups=await rpc('reservations_service_groups',{p_est:S.est}),g=groups.find(g=>g.id===a.p_id);if(!g||g.name!==a.p_name.trim()||g.active!==a.p_active||g.room_id!==a.p_room||norm([...g.table_ids].sort())!==norm([...a.p_tables].sort()))throw Error();S.groups=groups;if(S.editor){S.editor.group=null;S.editor.groupDirty=false}}else{const data=await rpc('reservations_read',{p_establishment_id:S.est}),l=data.layouts.find(l=>l.id===a.p_layout);if(!l||l.version!==a.p_version+1)throw Error();for(const x of a.p_tables){const e=data.elements.find(e=>e.id===x.element_id);if(!e||e.table_id!==x.table_id||['x','y','width','height','rotation'].some(k=>Number(e[k])!==Number(x[k])))throw Error()}const marks=data.elements.filter(e=>e.layout_id===a.p_layout&&e.kind!=='table');if(marks.length!==a.p_marks.length||a.p_marks.some(x=>!marks.some(e=>e.id===x.id&&e.kind===x.kind&&['x','y','width','height','rotation'].every(k=>Number(e[k])===Number(x[k]))&&['label','fill','stroke'].every(k=>e.properties?.[k]===x.properties?.[k]))))throw Error();S.data=data;S.editor=null;}sessionStorage.removeItem(key()+':physical');S.physicalIntent=null;S.notice='Réglage enregistré et relu.';S.error='';}
 async function physicalWrite(kind,name,args){if(S.busy||S.physicalIntent||!S.access.can_manage_layouts)throw {code:'42501'};S.busy=true;const identity=S.key,epoch=S.seq;let requested=false,ack=false;try{const p={key:S.key,kind,args};sessionStorage.setItem(key()+':physical',JSON.stringify(p));S.physicalIntent=p;requested=true;await rpc(name,args);ack=true;await physicalConfirm();}catch(e){if(current(identity)&&epoch===S.seq&&requested&&!ack&&['23P01','40001','22023','23514','23505','42501','22P02'].includes(e?.code)){sessionStorage.removeItem(key()+':physical');S.physicalIntent=null;}throw e;}finally{if(current(identity)&&epoch===S.seq){S.busy=false;render()}}}
 async function savePlan(){const e=S.editor;if(!e||!S.access.can_manage_layouts||S.pending)throw {code:'42501'};const l=S.data.layouts.find(l=>l.room_id===e.room&&l.status==='active');const tables=S.data.tables.filter(t=>t.active&&t.room_id===e.room).map(t=>{const x=e.elements.find(e=>e.layout_id===l.id&&e.table_id===t.id);if(!x||x.x==null||x.y==null)throw {code:'22023'};return {element_id:x.id,table_id:t.id,x:x.x,y:x.y,width:x.width,height:x.height,rotation:x.rotation}});const marks=e.elements.filter(x=>x.layout_id===l.id&&x.kind!=='table');await physicalWrite('plan','reservations_service_plan_save',{p_est:S.est,p_room:e.room,p_layout:l.id,p_version:e.version,p_tables:tables,p_marks:marks})}
 function bookingPayload(d,mode){const v=M.slot(d);return {id:d.id||d.intent,version:d.version,room:d.id&&S.serviceState.hidden_plans.includes(S.rows.find(b=>b.id===d.id)?.room_id)?S.rows.find(b=>b.id===d.id).room_id:S.plan,mode:mode||(d.id&&v.start===d.originalStart&&Number(d.covers)===d.originalCovers?'keep':'auto'),name:d.name.trim(),phone:d.phone,email:d.email,start:v.start,end:v.end,covers:Number(d.covers),note:d.note||'',invoice_payment:d.invoice_payment===true,restomax_client_ready:d.invoice_payment===true&&d.restomax_client_ready===true,departure_explicit:d.originalStart&&!d.timeChanged?d.originalDepartureExplicit:Boolean(d.departure)}}

 async function prepareManual(payload,valid){const identity=S.key,epoch=S.seq;let evidence;S.busy=true;render();try{evidence=await rpc('reservations_service_preview',{p_est:S.est,p_payload:payload});if(!current(identity)||epoch!==S.seq||!valid())return false;if(evidence.reservations.length||evidence.capacity<evidence.covers){const detail=evidence.reservations.map(x=>x.name+' · '+displayInterval({starts_at:x.start,ends_at:x.end,departure_explicit:!!x.end})+' · '+x.covers+' couverts — '+(x.overlap===true?'chevauchement horaire':x.overlap===false?'horaires successifs':'départ non communiqué')).join('\n');const consent=await ask('Capacité physique : '+evidence.capacity+' places pour '+evidence.covers+' couverts.\n'+detail+'\nConfirmer explicitement ce partage ou cette capacité ?',{title:'Placement à confirmer',accept:'Confirmer le partage'});if(!consent||!current(identity)||epoch!==S.seq||!valid())return false;payload.shared_confirmed=true;}else payload.shared_confirmed=false;payload.confirmation=evidence.token;return true;}finally{if(current(identity)&&epoch===S.seq){S.busy=false;render();}}}
 async function submit(form){if(S.busy||S.pending)return;try{if(form.id==='sf93BookingForm'){const d=S.form,v=M.slot(d);if(!d||d.calendarLoading)return;let calendar=formClosures(d);if((!d.id||v.start!==d.originalStart)&&!calendar){const fingerprint=JSON.stringify(bookingPayload(d));await readFormCalendar(d);if(S.form!==d||S.pending||S.busy||fingerprint!==JSON.stringify(bookingPayload(d)))return;calendar=formClosures(d);if(!calendar)return;}if((!d.id||v.start!==d.originalStart)&&M.serviceClosed(calendar||[],d.date,M.period(v.start)))throw {code:'23514',message:'SERVICE_CLOSED'};if(!d||!M.phone(d.phone)||!d.name.trim()||!d.arrival||(d.departure&&(!v.end||v.end<=v.start))||!Number.isInteger(Number(d.covers))||Number(d.covers)<1)throw {code:'22023'};const operatorId=operator(d),payload=bookingPayload(d,Array.isArray(d.manualIds)?'manual':undefined),snapshot=JSON.stringify(d);if(Array.isArray(d.manualIds)){payload.ids=[...d.manualIds];if(!payload.ids.length)throw {code:'22023'};if(!await prepareManual(payload,()=>S.form===d&&JSON.stringify(d)===snapshot))return;}await send({key:S.key,kind:'operation',operatorId,args:{p_est:S.est,p_request:uid(),p_payload:payload},formSnapshot:snapshot})}
 else if(form.id==='sf93ClosureForm'){const d=S.closureForm;if(!d.first||!d.last||d.last<d.first)throw {code:'22023'};await send({key:S.key,kind:'closure',args:{p_est:S.est,p_request:uid(),p_payload:{id:uid(),version:null,first:d.first,last:d.last,service:d.service,active:true}}})}
 else if(form.id==='sf93ClientSearch'){S.client=await rpc('reservations_service_clients',{p_est:S.est,p_phone:new FormData(form).get('searchPhone')});render()}
 }catch(e){S.error=error(e);render()}}
 function resizeWorkspace(){const node=root(),layout=node?.querySelector('.sf93-layout');if(layout?.getBoundingClientRect&&node.style)node.style.setProperty('--sf93-workspace-height',Math.max(180,(window.visualViewport?.height||window.innerHeight)-layout.getBoundingClientRect().top)+'px')}
 window.addEventListener('resize',resizeWorkspace);window.visualViewport?.addEventListener('resize',resizeWorkspace);
 if(broadcast)broadcast.onmessage=ev=>{if(planSync&&ev.data?.kind==='service-positions'){if(ev.data.day===S.day)planSync.wake();return}if(root()&&S.key&&!S.busy&&!layout?.active()&&!S.editor&&!root().querySelector?.('.sf123-pop[open]'))void refresh()};
 // A shortcut reuses the authenticated service, its closure checks and its form.
 // Never write, place a guest or discard an unresolved operation on navigation.
 async function openFromHome({actor,est,day,period,target,booking,relation}){
  const active=()=>context()?.actor===actor && context()?.establishmentId===est;
  const fromRequest=target==='new' && relation?.day===day && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    day>=M.today() && M.period(day+'T'+relation.time)===period && Number.isInteger(relation.covers) && relation.covers>0 && relation.covers<=300;
  if(!active() || !actor || !est || dirty() || S.busy || (!fromRequest && day!==M.today()) ||
     !['midi','soir'].includes(period) || !['new','plan','list','booking'].includes(target))return;
  const before=S.seq;
  await window.stopflowReservations.open();
  await opening;
  const k=S.key,seq=S.seq;
  const ready=()=>active() && current(k) && S.seq===seq && !S.busy && !S.loading && !dirty() &&
    root()?.closest('#sf91Reservations:not(.hidden)') && !document.getElementById('app')?.classList.contains('hidden');
  if(!ready())return;
  try{
   const access=await rpc('reservations_booking_context',{p_establishment_id:est});
   if(!ready())return;
   if(!access?.can_view || access.timezone!=='Europe/Brussels')throw {code:'42501'};
   S.bookingAccess=access;
   const mustRead=before===seq||S.day!==day||Boolean(S.error);
   Object.assign(S,{tab:'service',day,period,planTime:period==='midi'?'12:00':'19:00',
    search:'',expanded:false,selected:[],selectedBooking:'',tableFocus:null,inlineBooking:false,showCancelled:false,
    detailOpen:false,tableBookings:null,dragBooking:'',notice:'',form:null,client:null});
   if(mustRead)await refresh();
   if(!ready() || S.day!==day || S.period!==period || S.error || S.form || S.editor)return;
   render();
   if(target==='new'){
    if(!access.can_manage)throw {code:'42501'};
    if(M.serviceClosed(S.serviceState.closures,day,period)){
     S.notice='Ce service vient de fermer. Choisissez un autre service.';render();return;
    }
    await action('new');
    // Keep availability checks, placement and final confirmation in the existing editor.
    if(fromRequest&&ready()&&S.form&&!S.form.id){
     Object.assign(S.form,{name:String(relation.name||'').slice(0,100),phone:String(relation.phone||'').slice(0,40),
      covers:String(relation.covers),arrival:M.arrivals.includes(relation.time)?relation.time:'',
      note:String(relation.note||'').slice(0,700),dirty:true});
     S.notice='Demande Relation client · vérifier les doublons, le service et les disponibilités avant confirmation.';
     render();
    }
    root()?.querySelector('#sf93BookingForm input[name=phone]')?.focus();
   }else if(target==='booking'){
    if(S.rows.some(b=>b.id===booking&&M.inService(b,period)))await action('select',booking);
    else {S.notice='Cette réservation a changé. Vérifiez le carnet.';render()}
   }else if(target==='plan'){
    if(!S.expanded)await action('expand-plan');
   }
  }catch(e){
   if(!ready())return;
   S.rows=[];S.bookingAccess={};S.error=error(e);render();
  }
 }
 window.stopflowService={active:true,mount,openFromHome,canManageClosures:()=>Boolean(current(S.key)&&S.serviceState.can_close),openClosures:()=>action('closures'),async openEditor(room){if(layout?.active()&&!await leave())return;await mount();const a=await rpc('reservations_context',{});S.access=a.establishments.find(x=>x.id===S.est)||{};await refresh();await action('editor');if(S.editor&&room){window.stopflowPlanEditor.setRoom(S.editor,room);render();}},confirmLeave:leave,dirty,openClients:()=>action('clients'),refresh:()=>action('refresh'),reset(){follow?.invalidate();S.bookingAccess={};planSync?.stop();camera?.unbind();layout?.reset();dismissNote(false);stopBookingGesture?.();S.seq++;S.showCancelled=false;S.key='';S.actor='';S.est='';S.form=null;S.editor=null;S.pending=null;S.physicalIntent=null;S.rows=[];S.client=null;if(S.tab==='clients')root()?.replaceChildren?.();S.tab='service'}};
 window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
})();
