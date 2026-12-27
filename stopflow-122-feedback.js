/* One feedback surface. No screenshot, form values, client details, URLs or console collection. */
(function(){
 'use strict';const M=window.stopflowFeedbackModel,Intent=window.stopflowOperationsModel?.Intent;if(!M||!Intent)return;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const S={actor:'',tab:'history',view:'team',rows:[],admin:false,canIdea:false,type:'',module:'',status:'',more:false,loading:false,error:'',detail:null,dialog:null,bug:null,busy:false,last:null,version:'',edition:'20261207-feedback1',pageSignature:'',seq:0};
 const actor=()=>{try{return stopflowEnvironment?.environment==='development'&&stopflowEnvironment?.supabaseUrl==='https://mmrdpyhoawwoplbzqwag.supabase.co'&&session?.authMode==='supabase'?session.id:'';}catch{return '';}};
 const enabled=()=>!!actor()&&!!document.getElementById('app')?.getClientRects().length;
 const pageNode=()=>[...document.querySelectorAll('#app main.main>.page')].find(n=>n.getClientRects().length&&!n.classList.contains('hidden'));
 const key=kind=>'stopflow-feedback:'+actor()+':'+kind;
 const button=(a,t,primary=false,attrs='')=>`<button class="btn ${primary?'primary':'ghost'}" type="button" data-fb="${a}" ${attrs}>${t}</button>`;
 function route(){const p=pageNode(),id=p?.id||'',zone=window.stopflow070CardNavigation?.runtime.currentZone;let module=['cuisine','salle','nettoyage','general','reservations'].includes(zone)?zone:'',screen='';
 const map={sf70Home:['accueil','home'],sf102Receipts:[window.stopflowReceipts?.state.dep||'','receipt'],sf121Inventory:[window.stopflowInventory?.state.dep||'','inventory'],sf70TemperatureV3:['cuisine','temperatures'],sf54Temperatures:['cuisine','temperatures'],sf54Lunchs:['cuisine','lunch'],sf54CuisineSuggestions:['cuisine','monthly'],suggestions:['general','feedback'],users:['general','team'],settings:['general','settings'],installation:['general','installation'],checklists:[module,'checklists'],history:[module,'history']};
 if(map[id])[module,screen]=map[id];if(id==='sf100Operations'){module=window.stopflowOperations?.state.dep||'';screen=({articles:'articles',suppliers:'suppliers',documents:'orders',count:'inventory',offers:'inventory'})[window.stopflowOperations?.state.tab]||'';}if(id==='sf91Reservations'){module='reservations';screen=p?.querySelector('.sf94-editor')?'editor':p?.querySelector('.sf93-clients')?'clients':'service';}return {module:Object.hasOwn(M.modules,module)?module:'',screen};}
 function windowCode(){const ds=[...document.querySelectorAll('dialog[open],.modal.show,.modal.active,[role=dialog]')].filter(n=>n.getClientRects().length&&!n.closest('#sf122Bug'));const n=ds.at(-1);if(!n)return '';if(n.matches('.sf97-dialog'))return 'confirmation';if(n.matches('#sf121Dialog'))return 'inventory';if(n.querySelector('[data-key]'))return 'temperature';if(n.querySelector('[data-guide-options]')||n.matches('.sf110-options'))return 'document';if(n.matches('[data-original-viewer]'))return 'original';if(n.querySelector('[data-booking]'))return 'reservation';return '';}
 function syncActor(){if(S.actor===actor())return;const old=S.actor;S.actor=actor();S.seq++;S.tab='history';S.view='team';S.type=S.module=S.status='';S.more=false;
 document.querySelectorAll('[data-fb-filter]').forEach(n=>{n.value=S[n.dataset.fbFilter];});document.querySelector('[data-fb-detail-dialog]')?.close();document.querySelector('#suggestionList')?.replaceChildren();S.rows=[];S.detail=null;S.pageSignature='';S.last=null;S.loading=false;S.admin=false;S.canIdea=false;S.error='';if(S.dialog){S.dialog.close();S.dialog.remove();S.dialog=null;}S.bug=null;if(old)document.querySelector('#suggestionForm')?.reset();}
 function snapshot(){syncActor();const r=route(),last=S.last?.actor===actor()&&S.last.module===r.module&&S.last.screen===r.screen?S.last.action:'';let error='';for(const n of pageNode()?.querySelectorAll('[role=alert],.error,[data-guide-status],[data-control-status],[data-receipt-status],[data-op-status],[data-inv-status],.sf110-feedback,[data-service-status]')||[]){if(n.getClientRects().length){error=M.errorCode(n.textContent);if(error)break;}}
 return {module:r.module,screen:r.screen,window:windowCode(),action:last||'',error,captured_at:new Date().toISOString(),version:S.version,edition:S.edition};}
 function place(){const p=pageNode(),who=actor(),id=p?.id,focus=document.activeElement;const selectors=['.sf110-sheet','.sf121-count-list','.sf93-reservations','.sf94-properties'];const nodes=[document.scrollingElement,...(p?.querySelectorAll('*')||[]),...document.querySelectorAll('dialog[open],dialog[open] *,#modal:not(.hidden) *')].filter(n=>n&&n.scrollHeight>n.clientHeight+1);const positions=nodes.map(n=>({n,y:n.scrollTop,x:n.scrollLeft,root:n===document.scrollingElement,selector:selectors.find(s=>n.matches?.(s))}));const sheet=p?.querySelector('.sf110-sheet'),bounds=sheet?.getBoundingClientRect();const anchor=sheet&&[...sheet.querySelectorAll('[data-guide-line]')].find(n=>{const r=n.getBoundingClientRect();return r.top>=bounds.top&&r.bottom<=bounds.bottom;});const anchored=anchor?{index:anchor.dataset.guideLine,y:anchor.getBoundingClientRect().top}:null;
 return ()=>{if(who!==actor()||id!==pageNode()?.id)return;if(focus?.isConnected)focus.focus?.({preventScroll:true});const restore=()=>{positions.forEach(v=>{const n=v.root?document.scrollingElement:v.n.isConnected?v.n:v.selector?pageNode()?.querySelector(v.selector):null;if(n){n.scrollTop=v.y;n.scrollLeft=v.x;}});if(anchored){const n=pageNode()?.querySelector('[data-guide-line="'+CSS.escape(anchored.index)+'"]'),scroller=n?.closest('.sf110-sheet');if(n&&scroller)scroller.scrollTop+=n.getBoundingClientRect().top-anchored.y;}};restore();requestAnimationFrame(restore);};}

 async function rpc(action,payload={},request=null){if(!actor())throw {code:'42501'};let timer;const r=await Promise.race([supabaseClient.rpc('pilot_feedback',{p_action:action,p_request:request,p_payload:payload}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('FEEDBACK_TIMEOUT')),15000);})]).finally(()=>clearTimeout(timer));if(r.error)throw r.error;return r.data;}
 function safeError(e){return e?.code==='40001'?'Ce retour a changé. Relisez-le avant de le classer à nouveau.':e?.code==='42501'?'Votre accès ne permet plus cet envoi. Votre note est conservée.':e?.code==='22023'?'Vérifiez votre note avant de réessayer.':'Envoi non confirmé. Votre note est conservée.';}
 async function submit(action,payload,kind){const who=actor(),receipt=new Intent(localStorage,key(kind));let i;try{i=receipt.begin(action,payload,crypto.randomUUID());const out=await rpc(action,i.payload,i.id);if(!out?.id)throw Error('NOT_CONFIRMED');receipt.current.uncertain=true;receipt.save();const read=await rpc('read',{id:out.id});if(read.id!==out.id)throw Error('READ_NOT_CONFIRMED');if(who!==actor())return null;receipt.clear();return read;}catch(e){if(i){if(action==='status'&&e?.code==='40001')receipt.clear();else receipt.fail(e);}throw e;}}
 function toast(t){let n=document.getElementById('sf122Toast');if(!n){n=document.createElement('p');n.id='sf122Toast';n.setAttribute('role','status');document.body.append(n);}n.textContent=t;setTimeout(()=>{if(n.textContent===t)n.remove();},4500);}
 function bugButton(){const b=document.createElement('button');b.type='button';b.className='btn ghost sf122-bug';b.dataset.fbBug='';b.title=b.ariaLabel='Signaler un bug';b.innerHTML='<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"><path d="M8 5 6 3m10 2 2-2M7 9H3m14 0h4M7 14H3m14 0h4M8 18l-3 3m11-3 3 3M8 8V7a4 4 0 0 1 8 0v1M7 8h10v7a5 5 0 0 1-10 0Zm5 1v10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';b.onpointerdown=()=>{b._context=snapshot();b._restore=place();};b.onclick=e=>{e.preventDefault();e.stopPropagation();openBug(b._context||snapshot(),b._restore);b._context=null;b._restore=null;};return b;}
 function launchers(){loadVersion();syncActor();const bar=document.querySelector('#sfPilotToolbar [data-pilot-tools]');if(!enabled()){document.querySelectorAll('[data-fb-bug]').forEach(n=>n.remove());return;}if(bar&&!bar.querySelector('[data-fb-bug]'))bar.append(bugButton());const native=[...document.querySelectorAll('dialog[open],[role=dialog][aria-modal=true],.sf94-editor,#modal:not(.hidden)')].filter(n=>n.id!=='sf122Bug'&&n.getClientRects().length);for(const d of native){if(!d.querySelector('[data-fb-bug]')){const b=bugButton();b.classList.add('sf122-over-dialog');d.append(b);}const b=d.querySelector('[data-fb-bug]');
   // Téo et Relation client ont leur propre bandeau défilant. Le bouton passe dans son emplacement dédié.
   if(['sfTeo','sfRelation'].includes(d.id) && d.firstElementChild?.shadowRoot){
    const host=d.firstElementChild;
    if(b.parentElement!==host){b.slot='feedback';host.append(b);}
    continue;
   }
   if(d.matches('dialog.sfPilotDialog,#sf73MobileActionSheet'))continue;
   const anchor=bar?.querySelector('[data-fb-bug]')?.getBoundingClientRect();if(anchor?.width){b.style.left=anchor.left+'px';b.style.top=anchor.top+'px';b.style.right='auto';const actual=b.getBoundingClientRect();if(Math.abs(actual.left-anchor.left)>1)b.style.left=(anchor.left*2-actual.left)+'px';if(Math.abs(actual.top-anchor.top)>1)b.style.top=(anchor.top*2-actual.top)+'px';}}}
 function saveBug(){if(!S.bug||!actor())return;localStorage.setItem(key('bug-draft'),JSON.stringify({...S.bug,note:M.cleanNote(S.bug.note)}));}
 function openBug(context,restoreWork){if(!enabled()||S.dialog)return;syncActor();const restore=restoreWork||place();try{S.bug=JSON.parse(localStorage.getItem(key('bug-draft'))||'null');}catch{S.bug=null;}const pending=new Intent(localStorage,key('bug-intent')).current;if(pending)S.bug={context:pending.payload.context,note:pending.payload.description};else S.bug={context,note:S.bug?.note||''};const d=document.createElement('dialog');d.id='sf122Bug';d.className='sf122-dialog';d.innerHTML=`<h2>Qu’est-ce qui n’a pas fonctionné ?</h2><form><label class="sf122-sr" for="sf122Note">Qu’est-ce qui n’a pas fonctionné ?</label><textarea id="sf122Note" rows="4" maxlength="4000" required placeholder="Une phrase suffit.">${esc(S.bug.note)}</textarea><small>Ce texte sera visible par toute l’équipe. Évite les noms, les coordonnées et les mots de passe. Aucune photo n’est jointe.</small><p data-fb-send-status role="status"></p><footer>${button('bug-cancel','Annuler')}<button class="btn primary" type="submit" data-fb-bug-send>Envoyer</button></footer></form>`;S.dialog=d;document.body.append(d);d.showModal();if(pending){d.querySelector('textarea').readOnly=true;d.querySelector('[data-fb-send-status]').textContent='Un envoi reste à vérifier. Réessayer reprend le même signalement.';d.querySelector('[data-fb-bug-send]').textContent='Réessayer';}const close=()=>{if(S.busy)return;saveBug();d.close();};d.querySelector('[data-fb=bug-cancel]').onclick=close;d.oncancel=e=>{e.preventDefault();close();};d.onclose=()=>{S.dialog=null;d.remove();restore();};d.querySelector('textarea').oninput=e=>{S.bug.note=e.target.value;saveBug();};d.querySelector('form').onsubmit=async e=>{e.preventDefault();if(S.busy)return;const note=M.cleanNote(S.bug.note);if(!note)return;S.busy=true;const who=actor(),b=d.querySelector('[data-fb-bug-send]'),status=d.querySelector('[data-fb-send-status]');b.disabled=true;d.querySelector('textarea').disabled=true;d.querySelector('[data-fb=bug-cancel]').disabled=true;status.textContent='Envoi en cours…';try{const out=await submit('create',{type:'bug',description:note,module:S.bug.context.module,context:S.bug.context},'bug-intent');if(!out||who!==actor())return;localStorage.removeItem(key('bug-draft'));S.bug=null;S.busy=false;d.close();toast('Bug signalé, merci');window.dispatchEvent(new CustomEvent('stopflow-feedback-saved'));}catch(err){if(who===actor()){status.textContent=safeError(err);b.textContent='Réessayer';const uncertain=JSON.parse(localStorage.getItem(key('bug-intent'))||'null');if(uncertain)d.querySelector('textarea').readOnly=true;}}finally{S.busy=false;b.disabled=false;d.querySelector('textarea').disabled=false;const cancel=d.querySelector('[data-fb=bug-cancel]');if(cancel)cancel.disabled=false;}};d.querySelector('textarea').focus({preventScroll:true});}
 const options=(value,all=false)=>`${all?'<option value="">Tous les modules</option>':''}${Object.entries(M.modules).filter(([id])=>id).map(([id,t])=>`<option value="${id}" ${value===id?'selected':''}>${t}</option>`).join('')}`;
 function pageSetup(){const p=document.getElementById('suggestions'),form=document.getElementById('suggestionForm');if(!p||!form)return false;if(!p.dataset.feedback){p.dataset.feedback='1';p.querySelector('h1').textContent='Bugs & idées';const intro=p.querySelector(':scope>p');intro.textContent='Toute l’équipe peut consulter les bugs, les idées et leur suivi. Évite les noms et les coordonnées dans les textes partagés.';const history=p.querySelector('[data-idea-tab=history]');history.textContent='Retours de l’équipe';history.parentElement.prepend(history);const field=document.createElement('label');field.textContent='Module';field.innerHTML+=' <select id="sf122IdeaModule" class="input">'+options('application')+'</select>';form.querySelector('[type=submit]').before(field);const h=document.getElementById('sf101IdeaHistory');h.innerHTML='<div class="sf122-filters"><label>Afficher<select data-fb-filter="view"><option value="team">Toute l’équipe</option><option value="mine">Mes retours</option></select></label><label>Type<select data-fb-filter="type"><option value="">Bugs et idées</option><option value="bug">Bug</option><option value="idea">Idée</option></select></label><label>Module<select data-fb-filter="module">'+options('',true)+'</select></label><label>Statut<select data-fb-filter="status"><option value="">Tous les statuts</option><option>Nouveau</option><option>À traiter</option><option value="Traité">Traité ou résolu</option></select></label></div><div class="sf122-list-bar"><p role="status" data-fb-list-status></p><button class="btn ghost" type="button" data-fb="refresh">Actualiser</button></div><div id="suggestionList"></div><div data-fb-more></div>';h.querySelector('[data-fb=refresh]').onclick=()=>void load(false);h.querySelectorAll('[data-fb-filter]').forEach(n=>n.onchange=()=>{S[n.dataset.fbFilter]=n.value;void load(false);});p.querySelectorAll('[data-idea-tab]').forEach(b=>b.onclick=()=>{S.tab=b.dataset.ideaTab;syncPage();});p.querySelector('[data-sf101-general]').onclick=()=>stopflow070CardNavigation.openZone('general');}
 return true;}
 function syncPage(force=false){syncActor();if(!pageSetup())return;const p=document.getElementById('suggestions');if(p.classList.contains('hidden')){S.pageSignature='';return;}const canIdea=window.stopflow070CardNavigation?.hasPermission('ideas.share','global');if(!canIdea)S.tab='history';p.querySelector('[data-idea-tab=new]').hidden=!canIdea;const sig=S.actor+':'+S.tab;if(S.pageSignature!==sig||force){S.pageSignature=sig;document.getElementById('suggestionForm').hidden=S.tab!=='new';document.getElementById('sf101IdeaHistory').hidden=S.tab!=='history';p.querySelectorAll('[data-idea-tab]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.ideaTab===S.tab));b.classList.toggle('primary',b.dataset.ideaTab===S.tab);b.classList.toggle('ghost',b.dataset.ideaTab!==S.tab);});if(S.tab==='history')void load(false);}}
 function listHtml(){const n=document.getElementById('suggestionList');if(!n)return;const position=document.scrollingElement.scrollTop;n.innerHTML=S.rows.map(r=>`<article class="sf122-item"><button type="button" class="sf122-open" data-fb-detail="${r.id}"><span class="sf122-type">${r.feedback_type==='bug'?'Bug':'Idée'}</span><time>${new Date(r.created_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels',dateStyle:'short',timeStyle:'short'})}</time><b>${esc(M.modules[r.module||''])}</b><span class="sf122-state" data-done="${r.status==='Traité'}">${esc(r.feedback_type==='bug'&&r.status==='Traité'?'Résolu':r.status||'Nouveau')}</span><strong>${esc(r.title==='Bug'?'':r.title)}</strong><p>${esc(r.description)}</p>${r.reply_count>0?'<span class="sf122-answered">'+(r.reply_count===1?'1 réponse':Number(r.reply_count)+' réponses')+'</span>':''}</button></article>`).join('')||'<p>Aucun retour pour ce filtre.</p>';n.querySelectorAll('[data-fb-detail]').forEach(b=>b.onclick=()=>detail(S.rows.find(r=>r.id===b.dataset.fbDetail)));const more=document.querySelector('[data-fb-more]');more.innerHTML=S.more?button('more','Afficher la suite'):'';more.querySelector('button')?.addEventListener('click',()=>void load(true));document.scrollingElement.scrollTop=position;}
 async function load(append=false){
  if(!actor())return;
  if(S.loading){S.reload=true;return;}
  S.loading=true;
  const filters=()=>JSON.stringify([S.view,S.type,S.module,S.status]);
  const seen=filters(),who=actor(),seq=++S.seq,last=append?S.rows.at(-1):null;
  const status=document.querySelector('[data-fb-list-status]');
  if(status)status.textContent='Chargement des retours…';
  if(!append){
   S.rows=[];S.more=false;
   document.getElementById('suggestionList')?.replaceChildren();
   document.querySelector('[data-fb-more]')?.replaceChildren();
  }
  try{
   const r=await rpc('list',{view:S.view,type:S.type,module:S.module,status:S.status,...(last?{before_time:last.created_at,before_id:last.id}:{})});
   if(who!==actor()||seq!==S.seq)return;
   if(seen!==filters()){S.reload=true;return;}
   S.admin=r.admin;S.canIdea=r.can_idea;S.rows=append?S.rows.concat(r.items):r.items;S.more=r.has_more;
   if(status)status.textContent=(S.view==='mine'?'Mes retours':'Retours de l’équipe')+' · '+S.rows.length+(S.more?' ou plus':'');
   listHtml();
  }catch(e){
   if(who===actor()&&seq===S.seq&&status){
    S.rows=[];S.admin=false;S.more=false;
    document.getElementById('suggestionList')?.replaceChildren();
    document.querySelector('[data-fb-more]')?.replaceChildren();
    status.textContent='Lecture indisponible. ';
    const b=document.createElement('button');b.type='button';b.className='btn ghost';b.textContent='Réessayer';b.onclick=()=>void load(false);status.append(b);
   }
  }finally{if(seq===S.seq){S.loading=false;if(S.reload){S.reload=false;void load(false);}}}
 }
 function historyHtml(r){
  const date=t=>new Date(t).toLocaleString('fr-BE',{timeZone:'Europe/Brussels',dateStyle:'short',timeStyle:'short'});
  const changes=(r.updates||[]).map(u=>`<li><strong>${esc(u.status)}</strong> · <time>${esc(date(u.created_at))}</time>${u.reply?`<p><b>${u.team_reply?'Réponse à l’équipe':'Réponse individuelle'}</b>\n${esc(u.reply)}</p>`:''}</li>`).join('');
  return `<h3>Suivi · ${esc(r.status)}</h3><ol class="sf122-updates">${changes}<li>Envoyé le ${esc(date(r.created_at))}</li></ol>`;
 }
 async function detail(row){
  if(!row||!actor()||document.querySelector('[data-fb-detail-dialog][open]'))return;
  const who=actor(),d=document.createElement('dialog');
  d.className='sf122-dialog';d.dataset.fbDetailDialog='';d.setAttribute('aria-label','Détail du retour');
  d.innerHTML=`<section data-fb-content><p role="status">Lecture du suivi…</p></section><footer>${button('detail-close','Fermer')}</footer>`;
  document.body.append(d);d.showModal();d.onclose=()=>d.remove();
  d.querySelector('[data-fb=detail-close]').onclick=()=>d.close();
  const content=d.querySelector('[data-fb-content]'),kind='status-intent:'+row.id;
  const active=()=>who===actor()&&d.open;
  let r;
  try{r=await rpc('read',{id:row.id,view:S.view});if(!active())return;if(r?.id!==row.id)throw Error('READ_NOT_CONFIRMED');}
  catch{if(active())content.textContent='Lecture du suivi indisponible. Fermez puis actualisez la liste.';return;}
  const c=r.context||{};
  content.innerHTML=`<h2>${r.feedback_type==='bug'?'Bug':'Idée'} · ${esc(M.modules[r.module||''])}</h2><p>${esc(r.description)}</p>${r.title!=='Bug'?`<strong>${esc(r.title)}</strong>`:''}<dl class="sf122-context">${[['Écran',M.screens[c.screen]],['Fenêtre',M.windows[c.window]],['Dernière action',M.actions[c.action]],['Erreur',M.errors[c.error]],['Signalé le',c.captured_at?new Date(c.captured_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'}):''],['Version',c.version?c.version.slice(0,7):c.edition]].filter(([,v])=>v).map(([t,v])=>`<dt>${t}</dt><dd>${esc(v)}</dd>`).join('')}</dl><div data-fb-history>${historyHtml(r)}</div>
   ${S.admin?`<label>Classement<select data-fb-status>${['Nouveau','À traiter','Traité'].map(s=>`<option ${r.status===s?'selected':''}>${s}</option>`).join('')}</select></label>
   <label class="sf122-response">Destinataires de la réponse<select data-fb-audience><option value="team">Toute l’équipe</option><option value="author">Auteur et direction uniquement</option></select></label>
   <label class="sf122-response">Réponse de la direction (facultatif)<textarea rows="3" maxlength="2000" data-fb-reply placeholder="Expliquez la suite ou la solution apportée."></textarea></label>
   <small data-fb-info></small>
   <p data-fb-status-result role="status"></p>${button('classify','Enregistrer le classement',true)}`:''}`;
  d.scrollTop=0;
  const save=d.querySelector('[data-fb=classify]');if(!save)return;
  const status=d.querySelector('[data-fb-status]'),answer=d.querySelector('[data-fb-reply]'),note=d.querySelector('[data-fb-status-result]');
  const pending=()=>new Intent(localStorage,key(kind)).current?.payload;
  const audience=d.querySelector('[data-fb-audience]'),info=d.querySelector('[data-fb-info]');
  function caption(){
   const team=audience.value==='team';
   info.textContent=team?'Le statut et la réponse seront visibles par toute l’équipe dans Bugs & idées.':'Le statut reste visible par tous. Seuls l’auteur et la direction verront cette réponse.';
   save.textContent=answer.value.trim()?(team?'Partager la réponse avec l’équipe':'Répondre à l’auteur'):'Enregistrer le classement';
  }
  audience.onchange=caption;
  answer.oninput=caption;
  function recover(){
   const p=pending();
   status.disabled=answer.disabled=audience.disabled=!!p;
   if(p){status.value=p.status;answer.value=p.reply||'';audience.value=p.audience||'author';caption();save.textContent='Vérifier et réessayer';note.textContent='Envoi non confirmé. Réessayez pour vérifier le même envoi sans le dupliquer.';}
   else caption();
  }
  recover();
  save.onclick=async()=>{
   if(!active()||S.busy)return;
   const reply=M.cleanNote(answer.value),prior=pending();
   if(prior&&(prior.status!==status.value||(prior.reply||'')!==reply)){note.textContent='Un autre envoi est en attente. Fermez et rouvrez ce retour.';return;}
   if(!prior&&!reply&&status.value===r.status){note.textContent='Modifiez le classement ou ajoutez une réponse.';return;}
   const payload=prior||{id:r.id,revision:r.revision,status:status.value,...(reply?{reply,audience:audience.value}:{})};
   S.busy=save.disabled=status.disabled=answer.disabled=audience.disabled=true;note.textContent='Enregistrement en cours…';
   try{
    const out=await submit('status',payload,kind);if(!out||who!==actor())return;
    if(active()){
     r=out;status.value=r.status;answer.value='';
     d.querySelector('[data-fb-history]').innerHTML=historyHtml(r);
     note.textContent=reply?'✓ Réponse enregistrée dans le suivi':'✓ Classement enregistré';
    }
    await load(false);
   }catch(e){
    if(!active())return;
    note.textContent=safeError(e);
    if(e?.code==='40001'){note.textContent+=' Fermez et rouvrez le retour pour voir le dernier suivi.';await load(false);}
   }finally{
    S.busy=false;
    if(active()){save.disabled=false;recover();}
   }
  };
 }
 async function submitIdea(e){e.preventDefault();e.stopImmediatePropagation();if(S.busy)return;const form=e.target;if(!form.reportValidity())return;const who=actor(),status=()=>{let n=form.querySelector('[data-pilot-idea-status]');if(!n){n=document.createElement('p');n.dataset.pilotIdeaStatus='';n.setAttribute('role','status');form.append(n);}return n;};S.busy=true;const b=form.querySelector('[type=submit]');b.disabled=true;status().textContent='Envoi en cours…';try{const payload={type:'idea',title:M.cleanNote(form.querySelector('#sugTitle').value),description:M.cleanNote(form.querySelector('#sugDesc').value),category:form.querySelector('#sugCategory').value,priority:form.querySelector('#sugPriority').value,module:form.querySelector('#sf122IdeaModule').value,context:{}};const r=await submit('create',payload,'idea-intent');if(r&&who===actor()){form.reset();status().textContent='Idée partagée et relue sur le serveur du pilote.';window.dispatchEvent(new CustomEvent('stopflow-idea-saved'));}}catch(err){if(who===actor())status().textContent=safeError(err);}finally{S.busy=false;b.disabled=false;}}
 document.addEventListener('click',e=>{if(!enabled()||e.target.closest('[data-fb],[data-fb-bug],#sf122Bug,[data-idea-tab]'))return;const n=e.target.closest('button,input,summary,[role=button]');if(!n)return;const a=['receipt','inv','op','serviceAction','action','line'].map(k=>n.dataset[k]).find(v=>Object.hasOwn(M.actions,v));if(a)S.last={actor:actor(),...route(),action:a};},true);
 let scheduled=false;const update=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;launchers();if(document.getElementById('suggestions')?.getClientRects().length)syncPage();});};new MutationObserver(update).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','open','hidden']});
 window.addEventListener('stopflow-feedback-saved',()=>{if(S.tab==='history'&&document.getElementById('suggestions')?.getClientRects().length)void load(false);});window.stopflowFeedback={active:true,state:S,snapshot,openBug,syncPage,submitIdea,load,open(){page('suggestions');S.tab='history';syncPage(true);},canRead:()=>enabled()};
 if(typeof renderSuggestions==='function'){const old=renderSuggestions;renderSuggestions=function(){if(enabled())return syncPage(true);return old(...arguments);};}
 function loadVersion(){if(S.versionRequested||typeof window.fetch!=='function')return;S.versionRequested=true;Promise.resolve().then(()=>window.fetch('pilot-release.json',{cache:'no-store'})).then(r=>r.ok?r.json():null).then(r=>{if(r?.project_ref==='mmrdpyhoawwoplbzqwag'&&/^[a-f0-9]{40}$/.test(r.pilot_commit||'')){S.version=r.pilot_commit;S.edition=r.edition||S.edition;}}).catch(()=>{});}loadVersion();update();
})();
