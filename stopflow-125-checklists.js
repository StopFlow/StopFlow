(function serviceChecklists(){
'use strict';
const labels={salle:'Salle',cuisine:'Cuisine',nettoyage:'Entretien & hygiène'};
const esc=s=>String(s??'').replace(/[<>"'&]/g,k=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[k]));
const button=(act,html,attr='',cls='')=>`<button type="button" class="sc-action ${cls}" data-sc="${act}" ${attr}>${html}</button>`;
const can=(key,dep)=>!!window.stopflow070CardNavigation?.hasPermission?.('checklists.'+key,dep);
const manage=dep=>can('templates.manage',dep);
const actor=()=>typeof session!=='undefined'&&session?.id;
const query=async req=>{const {data,error}=await req;if(error)throw error;return data};
const svg=(kind)=>kind==='do'?'<img alt="" src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNjQgMTc0IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPgo8ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImNhcmQiIHgxPSIwIiB4Mj0iLjg1IiB5MT0iMCIgeTI9IjEiPjxzdG9wIHN0b3AtY29sb3I9IiNmZmYiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiNlMmVkZmYiLz48L2xpbmVhckdyYWRpZW50PjxsaW5lYXJHcmFkaWVudCBpZD0iYWNjZW50IiB4MT0iLjIiIHkxPSIwIiB4Mj0iLjk1IiB5Mj0iMSI+PHN0b3Agc3RvcC1jb2xvcj0iIzU2OGJmZiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzE0NDdiYyIvPjwvbGluZWFyR3JhZGllbnQ+PC9kZWZzPgo8ZWxsaXBzZSBjeD0iMTMyIiBjeT0iMTU4IiByeD0iNzIiIHJ5PSI2IiBmaWxsPSIjZGNlOGZjIi8+CjxwYXRoIGQ9Ik01NiA5NmMtNi00NCAyNy02NiA2MS02MSAxNiAzIDMzLTEwIDUzLTcgNTQgNyA2MiA3NSAyOSAxMDMtMjkgMjUtNzEgMTUtOTAgMTQtMjQtMS00OS0yMC01My00OVoiIGZpbGw9IiNFNkVGRkYiLz4KPHBhdGggZD0iTTU2IDU2aDE0TTYzIDQ5djE0TTE5MCAzM2gxMG0tNS01djEwIiBzdHJva2U9IiM2MTk5ZjgiIHN0cm9rZS13aWR0aD0iMyIvPjxjaXJjbGUgY3g9IjQ5IiBjeT0iMTA2IiByPSIzLjIiIGZpbGw9IiM5NGI4ZjUiLz48Y2lyY2xlIGN4PSIyMTkiIGN5PSI4MCIgcj0iMyIgZmlsbD0iIzJlNjZkYyIvPgo8ZyB0cmFuc2Zvcm09InJvdGF0ZSgtOCAxMjUgODkpIj4KPHJlY3QgeD0iODMiIHk9IjI2IiB3aWR0aD0iOTMiIGhlaWdodD0iMTIyIiByeD0iMTQiIGZpbGw9IiMxNDQ0QjMiLz4KPHJlY3QgeD0iODAiIHk9IjIzIiB3aWR0aD0iOTMiIGhlaWdodD0iMTIyIiByeD0iMTQiIGZpbGw9InVybCgjYWNjZW50KSIvPgo8cmVjdCB4PSI4NyIgeT0iMzEiIHdpZHRoPSI3OSIgaGVpZ2h0PSIxMDYiIHJ4PSI4IiBmaWxsPSJ1cmwoI2NhcmQpIi8+CjxwYXRoIGQ9Ik0xMDYgMjdjMC0zIDItNSA1LTVoNmE5IDkgMCAwIDEgMTggMGg2YzMgMCA1IDIgNSA1djhjMCAzLTIgNS01IDVoLTMwYy0zIDAtNS0yLTUtNVoiIGZpbGw9IiMxNDJlNjgiLz48Y2lyY2xlIGN4PSIxMjYiIGN5PSIyMiIgcj0iMyIgZmlsbD0iIzhiYjRmZiIvPgo8ZyBzdHJva2Utd2lkdGg9IjQiIHN0cm9rZT0iIzI4NjJkNyI+PHBhdGggZD0iTTk3IDU5bDQgNCA4LTlNOTcgODJsNCA0IDgtOSIvPjwvZz48cmVjdCB4PSI5NyIgeT0iMTAxIiB3aWR0aD0iMTIiIGhlaWdodD0iMTIiIHJ4PSIzLjUiIHN0cm9rZT0iI2IzYzllZSIgc3Ryb2tlLXdpZHRoPSIzIi8+CjxwYXRoIGQ9Ik0xMTkgNTloMzNtLTMzIDIzaDI5bS0yOSAyNWgyMyIgc3Ryb2tlPSIjYWVjOWY2IiBzdHJva2Utd2lkdGg9IjUiLz48L2c+CjxjaXJjbGUgY3g9IjE3NyIgY3k9IjEyNCIgcj0iMzEiIGZpbGw9IiNmZmYiLz48Y2lyY2xlIGN4PSIxNzciIGN5PSIxMjQiIHI9IjI3IiBmaWxsPSJ1cmwoI2FjY2VudCkiLz48cGF0aCBkPSJNMTY1IDEyNGw4IDggMTYtMTciIHN0cm9rZT0id2hpdGUiIHN0cm9rZS13aWR0aD0iNS42Ii8+PC9zdmc+">':'<img alt="" src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNjQgMTc0IiBmaWxsPSJub25lIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPgo8ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImNhcmQiIHgxPSIwIiB4Mj0iLjg1IiB5MT0iMCIgeTI9IjEiPjxzdG9wIHN0b3AtY29sb3I9IiNmZmYiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiNlNGY4ZjYiLz48L2xpbmVhckdyYWRpZW50PjxsaW5lYXJHcmFkaWVudCBpZD0iYWNjZW50IiB4MT0iLjIiIHkxPSIwIiB4Mj0iLjk1IiB5Mj0iMSI+PHN0b3Agc3RvcC1jb2xvcj0iIzEyOWQ4NyIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzAwNmE2NyIvPjwvbGluZWFyR3JhZGllbnQ+PC9kZWZzPgo8ZWxsaXBzZSBjeD0iMTMyIiBjeT0iMTU4IiByeD0iNzIiIHJ5PSI2IiBmaWxsPSIjZDhmMWVjIi8+CjxwYXRoIGQ9Ik01NiA5NmMtNi00NCAyNy02NiA2MS02MSAxNiAzIDMzLTEwIDUzLTcgNTQgNyA2MiA3NSAyOSAxMDMtMjkgMjUtNzEgMTUtOTAgMTQtMjQtMS00OS0yMC01My00OVoiIGZpbGw9IiNFMkY4RjMiLz4KPHBhdGggZD0iTTU2IDU2aDE0TTYzIDQ5djE0TTE5MCAzM2gxMG0tNS01djEwIiBzdHJva2U9IiM0MGJjYWEiIHN0cm9rZS13aWR0aD0iMyIvPjxjaXJjbGUgY3g9IjQ5IiBjeT0iMTA2IiByPSIzLjIiIGZpbGw9IiM4ZmQ5YzkiLz48Y2lyY2xlIGN4PSIyMTkiIGN5PSI4MCIgcj0iMyIgZmlsbD0iIzE4OTc4MSIvPgo8ZyB0cmFuc2Zvcm09InJvdGF0ZSg4IDEyNiA4NikiPjxyZWN0IHg9Ijg1IiB5PSIyOSIgd2lkdGg9IjkxIiBoZWlnaHQ9IjExNiIgcng9IjEyIiBmaWxsPSIjNjhjN2I3Ii8+PHJlY3QgeD0iODEiIHk9IjI1IiB3aWR0aD0iOTEiIGhlaWdodD0iMTE2IiByeD0iMTIiIGZpbGw9InVybCgjYWNjZW50KSIvPjxyZWN0IHg9Ijc0IiB5PSIxOSIgd2lkdGg9IjkxIiBoZWlnaHQ9IjExNiIgcng9IjEyIiBmaWxsPSJ1cmwoI2NhcmQpIiBzdHJva2U9IiM1N2IyYTUiIHN0cm9rZS13aWR0aD0iMi42Ii8+CjxwYXRoIGQ9Ik05MCA0MmgzMiIgc3Ryb2tlPSIjMDg3ZTc0IiBzdHJva2Utd2lkdGg9IjYiLz48cGF0aCBkPSJNOTAgNjBoNTdNOTAgNzZoNDZNOTAgOTJoMzQiIHN0cm9rZT0iIzliZGNkMCIgc3Ryb2tlLXdpZHRoPSI0LjUiLz4KPHBhdGggZD0iTTEwOSAxMTVoMTciIHN0cm9rZT0iIzYwYWE5YyIgc3Ryb2tlLXdpZHRoPSIzIi8+PC9nPgo8ZyB0cmFuc2Zvcm09InJvdGF0ZSgzNiAxNzQgODkpIj48cmVjdCB4PSIxNjMiIHk9IjMxIiB3aWR0aD0iMjIiIGhlaWdodD0iODgiIHJ4PSI2IiBmaWxsPSIjMTMzZjU2Ii8+PHBhdGggZD0iTTE2MyA0OWgyMnY2OWgtMjJ6IiBmaWxsPSIjZjNhYjQzIi8+PHBhdGggZD0iTTE2MyA0OWgxMnY2OWgtMTJ6IiBmaWxsPSIjZmZkMzZjIi8+PHBhdGggZD0iTTE2MyA0NGgyMnY5aC0yMnoiIGZpbGw9IiNmZmYiLz48cGF0aCBkPSJNMTYzIDExOGgyMmwtMTEgMjFaIiBmaWxsPSIjZjBiZThmIi8+PHBhdGggZD0iTTE2OSAxMzBoMTBsLTUgOVoiIGZpbGw9IiMxNDNjNTQiLz48L2c+CjxjaXJjbGUgY3g9Ijg3IiBjeT0iMTI1IiByPSIzMCIgZmlsbD0iI2ZmZiIvPjxjaXJjbGUgY3g9Ijg3IiBjeT0iMTI1IiByPSIyNiIgZmlsbD0idXJsKCNhY2NlbnQpIi8+PHBhdGggZD0iTTc2IDEyNWgyMm0tMTEtMTF2MjIiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI1Ii8+PC9zdmc+">';
let generation=0;
function mount(pageNode,legacy,route){
 const who=actor(), token=++generation;
 let root=pageNode.querySelector('#sf125Checks');
 if(!root){root=document.createElement('div');root.id='sf125Checks';pageNode.prepend(root)}
 const active=()=>generation===token&&who===actor()&&!pageNode.classList.contains('hidden');
 const scope=window.SF54?.state?.checklists;
 const deps=Object.keys(labels).filter(d=>!labels[scope]||scope===d);
 const writable=Object.keys(labels).filter(manage);
 const db=window.supabaseClient;
 let models=[],runs=[],draft=null,busy=false,run=null,items=[],pending=0,mode='home',undo=null;
 const key=`sf125-check:${who}:${scope||'all'}`;
 const saveDraft=()=>{try{if(draft)sessionStorage.setItem(key,JSON.stringify(draft));else sessionStorage.removeItem(key)}catch{}};
 const getDraft=()=>{try{const d=JSON.parse(sessionStorage.getItem(key));if(d&&writable.includes(d.department)&&Array.isArray(d.tasks))return d}catch{}};
 const mountSimple=()=>{pageNode.classList.add('sc-simple');root.hidden=false};
 const title=t=>`<h2>${esc(t)}</h2>`;
 const back=(a='home',label='Checklists')=>button(a,'‹ '+esc(label),'','sc-text');
 const message=t=>{const n=root.querySelector('[data-sc-message]');if(n&&active()){n.textContent=t;n.hidden=!t;if(t)n.scrollIntoView({block:'nearest'})}};
 const show=(m,html)=>{if(!active())return;mode=m;mountSimple();root.innerHTML=html+'<p role="alert" data-sc-message hidden></p>';root.closest('main')?.scrollTo?.(0,0)};
 const rpc=(action,payload)=>query(db.rpc('pilot_checklist_service',{p_action:action,p_payload:payload}));
 const advanced=()=>{mode='advanced';root.innerHTML=back();pageNode.classList.remove('sc-simple');legacy()};
 function home(){
  const allowed=deps.some(manage);
  show('home',`<div class="sc-front">${title('Checklists')}<div class="sc-choices">${button('list',`${svg('do')}<span>Faire une checklist</span>`,'','sc-choice')}${button('new',`${svg('new')}<span>Créer une checklist</span>`,allowed?'':'disabled title="Droit de gestion requis pour ce service"','sc-choice sc-green')}</div>${allowed?'':'<p class="sc-muted">La création est réservée aux personnes qui gèrent les modèles de ce service.</p>'}</div>`);
 }
 async function list(focus){
  show('list',back()+title('Faire une checklist')+'<p>Chargement…</p>');
  const [m,r]=await Promise.all([
   query(db.from('checklist_templates').select('id,name,department,version,checklist_template_items(id,active,label,required,input_type,item_order,section_label,help_text)').eq('active',true).in('department',deps).order('name')),
   query(db.from('checklist_runs').select('id,template_id,template_name,department,checklist_run_items(checked)').eq('performed_by',who).eq('status','en_cours').in('department',deps).order('started_at',{ascending:false}))
  ]);
  if(!active())return;
  models=m.map(t=>({...t,items:t.checklist_template_items.filter(i=>i.active).sort((a,b)=>a.item_order-b.item_order)}));
  runs=r;
  function row(t,run){
   const dep=t?.department||run.department, tasks=run?run.checklist_run_items:t.items, name=run?.template_name||t.name;
   const cnt=tasks.length,done=tasks.filter(i=>i.checked).length;
   const action=run?'resume':'start',txt=run?'Reprendre':cnt?'Commencer':'À compléter';
   const canStart=can('run',dep)&&cnt;
   return `<div class="sc-row ${focus===t?.id?'sc-saved':''}">${button(action,`<span><b>${esc(name)}</b><small>${esc(labels[dep])} · ${run?done+' sur ':''}${cnt} tâche${cnt>1?'s':''}</small></span><strong>${txt}</strong>`,`data-id="${esc(run?.id||t.id)}" ${canStart?'':'disabled'}`,'sc-entry')}${t&&manage(dep)?button('edit','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="21" height="21"><path d="M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4"/></svg>',`aria-label="Modifier ${esc(t.name)}" data-id="${t.id}"`,'sc-edit'):''}</div>`;
  }
  const lines=runs.map(r=>row(models.find(m=>m.id===r.template_id),r)).join('')+models.filter(t=>!runs.some(r=>r.template_id===t.id)).map(t=>row(t)).join('');
  show('list',back()+title('Faire une checklist')+(focus?'<p role="status" class="sc-ok">Checklist enregistrée.</p>':'')+`<div class="sc-box">${lines||'<p class="sc-muted">Aucune checklist pour ce service.</p>'}</div>`+(deps.some(manage)?button('new','＋ Créer une checklist','','sc-add'):'')+button('advanced','Historique, suggestions et suivi','','sc-text'));
 }
 async function edit(t){
  if(t&&!manage(t.department)||!t&&!deps.some(manage))return;
  if(t&&t.items.some(z=>!z.required||z.help_text||z.section_label||z.input_type!=='checkbox')){advanced();return}
  let saved=getDraft();
  if(saved&&saved.id!==(t?.id||'')&&(saved.name.trim()||saved.tasks.some(z=>z.trim()))){
    if(await window.stopflowDialogs.confirm('Un brouillon de checklist est disponible. Le reprendre ?')){draft=saved;return editor()}
    if(!await window.stopflowDialogs.confirm('Remplacer ce brouillon ?'))return;
  }
  draft=saved&&saved.id===(t?.id||'')?saved:{id:t?.id||'',request:t?.id||crypto.randomUUID(),department:t?.department||deps.find(manage),name:t?.name||'',version:t?.version||0,tasks:t?.items.length?t.items.map(z=>z.label):['']};
  undo=null;editor();
 }
 function editor(){
  show('edit',back(draft.id?'list':'home',draft.id?'Mes checklists':'Checklists')+title(draft.id?'Modifier la checklist':'Créer une checklist')+`<div class="sc-box sc-editor"><div class="sc-fields"><label>Nom de la checklist<input maxlength="100" data-field="name" value="${esc(draft.name)}" placeholder="Ex. Fermeture de salle"></label><label>Service<select data-field="department" ${draft.id?'disabled':''}>${writable.map(d=>`<option value="${d}" ${draft.department===d?'selected':''}>${esc(labels[d])}</option>`).join('')}</select></label></div><h3>Tâches</h3><div data-lines></div>${button('add','＋ Ajouter une tâche','','sc-add')}<div data-undo></div></div><div class="sc-bottom">${button('cancel','Annuler','','sc-text')}${button('save','Enregistrer la checklist','','sc-blue')}</div>`);
  lines();
 }
 function lines(focus){
  const area=root.querySelector('[data-lines]');
  area.innerHTML=draft.tasks.map((v,i)=>`<div class="sc-line"><span>${i+1}</span><textarea rows="1" maxlength="500" data-idx="${i}" aria-label="Tâche ${i+1}" placeholder="Écrire une tâche…">${esc(v)}</textarea><div>${[['up','↑','Monter',i===0],['down','↓','Descendre',i===draft.tasks.length-1],['remove','×','Retirer',false]].map(([act,sym,label,disabled])=>button(act,sym,`data-i="${i}" aria-label="${label} la tâche ${i+1}" title="${label}" ${disabled?'disabled':''}`,'sc-icon')).join('')}</div></div>`).join('');
  root.querySelector('[data-undo]').innerHTML=undo?'Tâche retirée. '+button('undo','Rétablir','','sc-text'):'';
  area.querySelectorAll('textarea').forEach(stretch);
  if(focus!=null)area.querySelector(`[data-idx="${focus}"]`)?.focus();
 }
 function stretch(el){el.style.height='auto';el.style.height=el.scrollHeight+3+'px'}
 async function save(){
  const tasks=draft.tasks.map(t=>t.trim()).filter(Boolean), name=draft.name.trim();
  if(!name||!tasks.length)return message(!name?'Donnez un nom à la checklist.':'Ajoutez au moins une tâche.');
  if(!manage(draft.department))return message('Vous ne pouvez pas gérer ce service.');
  const id=await rpc('save',{id:draft.request,department:draft.department,version:draft.version,name,tasks});
  if(!active())return;
  draft=null;saveDraft();
  if(!deps.includes(root.querySelector('select').value))deps.push(root.querySelector('select').value);
  return list(id);
 }
 async function open(id){
  const result=await query(db.from('checklist_runs').select('id,department,status,template_name,checklist_run_items(id,item_order,label,required,checked,help:section_label)').eq('id',id).eq('performed_by',who).single());
  if(!active())return;
  if(result.status!=='en_cours')return list();
  run=result;items=run.checklist_run_items.sort((a,b)=>a.item_order-b.item_order);
  show('run',back('list','Mes checklists')+title(run.template_name)+`<div class="sc-count"><span>${esc(labels[run.department])}</span><b data-count></b></div><progress max="${items.length||1}" value="0" aria-label="Progression"></progress><div class="sc-box">${items.map((z,i)=>`<label class="sc-task"><input type="checkbox" data-mark="${i}" ${z.checked?'checked':''}><span>${z.help?`<small>${esc(z.help)}</small>`:''}${esc(z.label)}${z.required?'':' (facultatif)'}</span></label>`).join('')}</div><div class="sc-bottom"><span role="status" data-wait></span>${button('finish','Terminer la checklist','disabled','sc-blue')}</div>`+button('follow','Signaler une anomalie ou ajouter une note','','sc-text'));
  progress();
 }
 function progress(){
  const n=items.filter(t=>t.checked).length;
  root.querySelector('progress').value=n;
  root.querySelector('[data-count]').textContent=n+' sur '+items.length;
  root.querySelector('[data-wait]').textContent=pending?'Enregistrement…':n===items.length?'Toutes les tâches sont cochées.':'';
  root.querySelectorAll('button').forEach(b=>b.disabled=!!pending||(b.dataset.sc==='finish'&&(!items.length||items.some(t=>t.required&&!t.checked))));
 }
 root.onchange=async e=>{
  const el=e.target;
  if(!active()||!el.matches('[data-mark]')||busy)return;
  const item=items[+el.dataset.mark],value=el.checked;pending++;el.disabled=true;progress();message('');
  try{
   const saved=await query(db.from('checklist_run_items').update({checked:value}).eq('id',item.id).eq('run_id',run.id).select('id,checked').single());
   if(saved?.checked!==value)throw Error();
   item.checked=value;
  }catch{el.checked=item.checked;message('Enregistrement non confirmé. Rouvrez la liste pour vérifier cette tâche.')}
  finally{pending--;if(active()&&mode==='run'){el.disabled=false;progress()}}
 };
 root.oninput=e=>{
  if(mode!=='edit'||!active()||busy)return;const t=e.target;
  if(t.dataset.idx!==undefined){draft.tasks[+t.dataset.idx]=t.value;stretch(t)}
  else if(['name','department'].includes(t.dataset.field))draft[t.dataset.field]=t.value;
  saveDraft();message('');
 };
 async function action(a,b){
  const i=+b.dataset.i,id=b.dataset.id,t=models.find(m=>m.id===id);
  if(a==='home')return home();
  if(a==='advanced')return advanced();
  if(a==='follow')return advancedRun();
  if(a==='list')return list();
  if(a==='new'||a==='edit')return edit(t);
  if(a==='start'||a==='resume'){
   const rid=a==='resume'?id:await rpc('start',{id,department:t.department,version:t.version});
   if(active())return open(rid);return;
  }
  if(a==='finish'){
   await rpc('finish',{id:run.id,department:run.department});
   show('done',`<div class="sc-box sc-end">${title('Checklist terminée')}<p>${esc(run.template_name)}</p>${button('home','Retour aux checklists','','sc-blue')}</div>`);return;
  }
  if(a==='save')return save();
  if(a==='cancel'){
   if(!await window.stopflowDialogs.confirm('Abandonner ce brouillon de checklist ?'))return;
   draft=null;saveDraft();return home();
  }
  if(a==='add'&&draft.tasks.length>=250)return message('La liste contient déjà 250 tâches.');
  let at=null;
  if(a==='undo'&&undo){draft.tasks.splice(undo.i,0,undo.text);at=undo.i;undo=null}
  else{
   undo=null;
   if(a==='add'){at=draft.tasks.length;draft.tasks.push('')}
   if(a==='remove')undo={i,text:draft.tasks.splice(i,1)[0]};
   if(a==='up'||a==='down'){at=i+(a==='up'?-1:1);[draft.tasks[at],draft.tasks[i]]=[draft.tasks[i],draft.tasks[at]]}
  }
  saveDraft();lines(at);
 }
 async function advancedRun(){mode='advanced';root.innerHTML=back();pageNode.classList.remove('sc-simple');await legacy(run.id)}
 async function dispatch(a,b){
  if(!active()||busy||pending)return;
  busy=true;
  const fields=Array.from(root.querySelectorAll('textarea,input,select')).filter(e=>!e.disabled);
  if(a==='save'||a==='finish')fields.forEach(e=>e.disabled=true);
  root.setAttribute('aria-busy','true');
  try{await action(a,b)}
  catch(e){
   if(mode==='list')show('list',back()+title('Mes checklists')+button('list','Actualiser','','sc-add'));
   message(e.code==='40001'?'Cette liste a changé. Rechargez-la avant de continuer.':e.code==='42501'?'Votre profil ne permet pas cette action.':'Enregistrement ou chargement non confirmé. Vérifiez la liste avant de réessayer.');
  }finally{busy=false;if(active()){root.removeAttribute('aria-busy');fields.forEach(el=>{if(el.isConnected)el.disabled=false})}}
 }
 root.onclick=e=>{const b=e.target.closest('button[data-sc]');if(b&&!b.disabled)void dispatch(b.dataset.sc,b)};
 if(route==='checklist-review')advanced();
 else if(route==='checklist-templates'||route==='checklist-resume')void dispatch('list',{dataset:{}});
 else home();
}
window.stopflowChecklistService={mount};
})();
