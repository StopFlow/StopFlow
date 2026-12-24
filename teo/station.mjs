import {localTime} from './modele.mjs?v=20261224-3'
import {openMicrophone} from './voice.mjs?v=20261224-3'

const permissions=[
 ['journal','Journal d’appels','Nom, motif, date et résultat. Seuls les quatre derniers chiffres sont visibles.'],
 ['conversation','Conversation et numéro complet','Ouvre la transcription et le numéro du client dans la fiche.'],
 ['costs','Coûts','Affiche les montants Vapi et le simulateur de budget.'],
 ['training','Entraînement','Permet les exercices écrits et vocaux. Les essais au micro consomment du crédit Vapi.']
]
export function station({root,view,panel,show,hide,signal,P,call,icon,esc,fr,clock,bubbles,usd,notice,active,message}){
 const find=s=>root.querySelector(s)
 const when=iso=>{const t=localTime(iso);return fr(t.date)+' · '+clock(t.time)}
 const button=(act,txt,cls='btn',attrs='')=>`<button type="button" class="${cls}" data-action="desk-${act}" ${attrs}>${txt}</button>`
 const badge=(s,c='blue')=>`<span class="token ${c}">${s}</span>`
 const box=m=>`<div class="notice warn" role="alert">${esc(m)}</div>`
 let seq=0,run=null,members=[],sessions=[]
 function cancel(){
  seq++
  if(run){run.abort();run=null}
 }
 function loading(node,word){node.innerHTML=`<p class="pad sub" role="status">${word}</p>`}
 function current(n){return !signal.aborted&&n===seq}
 const shown=(member,k)=>member[k]&&(k==='training'||member.eligible)
 async function team(){
  if(!P.owner)return
  const n=++seq
  view.innerHTML=`<section class="card pad stack"><div class="flex between"><h2>Accès de l’équipe</h2>${badge('Propriétaire')}</div>
    <p class="sub">Choisis un collaborateur pour lui ouvrir ou lui retirer des accès. Seul le propriétaire gère les autorisations, les consignes et le suivi des appels.</p>
    <div class="notice">${icon('shield',20)}<span>Tout est désactivé au départ. Le journal nécessite aussi l’accès aux réservations de L’Union. L’entraînement peut être accordé seul.</span></div>
    <div id="roster"></div><div class="bottom">${button('team','Actualiser la liste')}</div></section>`
  const roster=find('#roster');loading(roster,'Lecture des droits…')
  try{
   const r=await call({action:'team'})
   if(!current(n)||active()!=='access')return
   members=r.members
   roster.innerHTML=members.map((m,i)=>{
    const tags=permissions.filter(([k])=>shown(m,k)).map(([k])=>badge(({journal:'Journal',conversation:'Conversation',costs:'Coûts',training:'Entraînement'})[k],k==='costs'?'amber':k==='training'?'lilac':'blue'))
    return button('edit',`<span class="staffName"><b>${esc(m.name)}</b><small>${esc(m.department||'Équipe')}</small></span><span class="rightsTags">${tags.join('')||badge('Aucun accès','slate')}</span>${icon('more')}`,'accessRow',`data-n="${i}"`)
   }).join('')||'<p class="sub">Aucun autre collaborateur actif pour cet établissement.</p>'
  }catch(e){if(current(n))roster.innerHTML=box(message(e))}
 }
 function dependencies(f){
  for(const key of ['conversation','costs']){
   const item=f.elements[key]
   item.disabled=!f.elements.journal.checked
   if(item.disabled)item.checked=false
  }
  f.querySelector('.grantSummary').textContent=f.elements.training.checked?'Les essais vocaux peuvent être facturés à L’Union.':
   f.elements.journal.checked?'Le suivi reste en lecture seule.':'Aucun accès à Téo.'
 }
 function edit(i){
  const m=members[i]
  if(!P.owner||!m)return
  show('Accès de '+esc(m.name),`<form id="grantForm" data-n="${i}" class="stack">
   ${!m.eligible?box('Ce compte n’a pas accès aux réservations. Seul l’entraînement est disponible.'):''}
   <div>${permissions.map(([k,label,desc])=>`<label class="permission"><span><b>${label}</b><small>${desc}</small></span>
   <input type="checkbox" name="${k}" aria-label="${label}" ${shown(m,k)?'checked':''} ${!m.eligible&&k==='journal'?'disabled':''}></label>`).join('')}</div>
   <p class="notice grantSummary" role="status"></p><div class="error" role="alert"></div>
   <div class="bottom wrapButtons">${button('none','Tout décocher','btn danger')}<button class="btn primary" type="submit">Enregistrer les accès</button></div>
   </form>`,'drawer','Autorisations individuelles · L’Union')
  const f=find('#grantForm')
  f.onchange=()=>dependencies(f);dependencies(f)
 }
 async function exercises(){
  if(!P.training)return
  const n=++seq
  view.innerHTML=`<div class="practiceLayout">
   <section class="card pad stack practiceStart">
   <div class="practiceTitle"><img src="/teo/teo.webp" alt=""><div><h2>Parler avec Téo</h2><p class="sub">Exercice vocal · 3 min maximum</p></div></div>
   <p class="notice">${icon('shield')}<span>Utilise un nom fictif. Cet exercice ne consulte aucun fichier client et ne bloque aucune table.</span></p>
   <div><h3>Essaie une situation</h3><div class="scenarios">
   <p>« Je voudrais réserver pour le 31 décembre à 19 h. »</p>
   <p>« On sera deux… pardon, vingt-deux. »</p>
   <p>« J’aimerais parler à quelqu’un de la salle. »</p></div></div>
   ${button('mic',icon('phoneplus')+' Parler avec Téo','btn primary')}
   <p class="sub">Ton micro ne s’ouvre qu’après confirmation. La version d’exercice utilise ses propres consignes. Tes remarques sont transmises au propriétaire dans StopFlow.</p>
   </section>
   <section class="card practiceResults"><div class="sectionhead"><h2>${P.owner?'Exercices de l’équipe':'Mes exercices'}</h2>${button('refresh',icon('undo',17)+' Actualiser','link')}</div>
   <div id="attempts"></div><p class="pad sub">Les 60 derniers essais vocaux sont séparés du journal des clients. Une note ne modifie jamais automatiquement Téo.</p></section>
  </div>`
  const node=find('#attempts');loading(node,'Chargement des exercices…')
  try{
   const res=await call({action:'exercises'})
   if(!current(n)||active()!=='training')return
   sessions=res.sessions
   node.innerHTML=sessions.map((s,i)=>button('inspect',`<span class="staffName"><b>${s.mine?'Moi':esc(s.author)} · ${when(s.at)}</b><small>${esc(s.feedback||'Ouvrir la conversation')}</small></span>
     <span class="rightsTags">${s.rating?badge(s.rating+' / 5','lilac'):''}${s.reviewed?badge('Relu','green'):s.rating?badge('À relire','amber'):badge('Sans note','slate')}</span>${icon('more')}`,'accessRow',`data-n="${i}"`)).join('')||`<div class="empty">${icon('tube',28)}<b>Aucun exercice vocal</b><span>La première conversation apparaîtra ici.</span></div>`
  }catch(e){if(current(n))node.innerHTML=box(message(e))}
 }
 function confirmMic(){
  if(!P.training||run)return
  show('Exercice avec Téo',`<div class="stack">
    <p class="notice warn">${icon('timer')}<span>Le micro transmet ta voix à Vapi. Cet essai consomme du crédit. Chaque essai dure 3 minutes au maximum. Attends 3 minutes entre deux démarrages. L’équipe dispose de 10 essais par jour.</span></p>
    <p class="explain">La transcription est consultable par toi et le propriétaire. Utilise seulement des informations fictives. Fermer cette fenêtre coupe le micro.</p>
    <div class="bottom wrapButtons"><button class="btn" data-action="close">Annuler</button>${button('start','Activer le micro et démarrer','btn primary')}</div></div>`,'simbox')
 }
 async function start(){
  if(run||!P.training||!panel.open||active()!=='training')return
  const n=++seq
  run=new AbortController()
  let ticket
  show('Parler avec Téo',`<div class="stack"><div class="listening">${icon('phone',32)}<b id="micState" role="status">Autorise le micro sur cet appareil…</b></div>
   ${button('stop','Terminer l’exercice','btn danger')}</div>`,'simbox','Exercice fictif · 3 minutes maximum')
  try{
   await openMicrophone({signal:run.signal,create:async()=>{
     const r=await call({action:'practice',consent:true})
     ticket=r.ticket
     return r.channel
    },status:s=>{if(current(n))find('#micState').textContent=s}})
  }catch(e){
   if(!current(n))return
   const msg=e.status===429?'Limite atteinte. Attends trois minutes entre deux démarrages. L’équipe dispose de dix essais par jour.':
    e.name==='NotAllowedError'?'Le navigateur a refusé le micro. Autorise-le dans les réglages du site.':
    e.name==='NotFoundError'?'Aucun micro détecté. Vérifie ton appareil.':
    'L’exercice vocal a été interrompu. Consulte les exercices avant de réessayer.'
   run=null
   show('Exercice interrompu',box(msg)+'<div class="bottom">'+button('finish','Voir les exercices')+'</div>','simbox')
   return
  }
  if(!current(n))return
  run=null
  if(!ticket){hide();return}
  sessions.push({ticket,mine:true,at:new Date().toISOString(),feedback:''})
  inspect(sessions.length-1)
 }
 async function inspect(i){
  const s=sessions[i]
  if(!s||!P.training)return
  const n=++seq
  show('Retour sur l’exercice',`<div class="stack">
    ${s.mine?`<form id="rateForm" data-n="${i}" class="stack">
     <fieldset class="stars"><legend>Comment Téo a-t-il répondu ?</legend><div>${[1,2,3,4,5].map(x=>`<label><input type="radio" name="score" value="${x}" required ${s.rating===x?'checked':''}><span>${x} ★</span></label>`).join('')}</div></fieldset>
     <label class="field"><span>Remarque pour améliorer Téo</span><textarea rows="3" maxlength="400" name="feedback" placeholder="Par exemple, il a confondu deux et vingt-deux.">${esc(s.feedback)}</textarea></label>
     <div role="alert" class="error"></div><button class="btn primary">Enregistrer ma note</button></form>`:
     `<p class="sub">${s.rating?s.rating+' / 5':'Sans note'}</p><p class="explain">${esc(s.feedback||'Aucune remarque')}</p>`}
    ${P.owner&&s.rating?button('review',s.reviewed?'Remettre à relire':'Marquer comme relu','btn',`data-n="${i}"`):''}
    <div class="flex between"><h3>Conversation</h3>${button('reload','Actualiser','link',`data-n="${i}"`)}</div><div id="dialogue" aria-live="polite"></div></div>`,'drawer',when(s.at))
  await loadTranscript(s,n)
 }
 async function loadTranscript(s,n){
  const node=find('#dialogue')
  if(!node||!s)return
  loading(node,'Lecture de l’exercice…')
  try{
   const r=await call({action:'result',ticket:s.ticket})
   if(!current(n))return
   node.innerHTML=(P.costs&&Number.isFinite(r.usd)?`<p class="sub">Coût Vapi · ${usd(r.usd)}</p>`:'')+
    (r.lines?.length?bubbles(r.lines):'<p class="sub">La transcription est en préparation ou indisponible. Tu peux déjà noter l’essai.</p>')
  }catch(e){if(current(n))node.innerHTML=box('Transcription indisponible. Tu peux conserver ta note.')}
 }
 async function save(f){
  const idx=Number(f.dataset.n),isGrant=f.id==='grantForm'
  if(f.dataset.saving||!f.isConnected)return
  const m=members[idx],s=sessions[idx]
  if(isGrant?(!P.owner||!m):(!P.training||!s?.mine))return
  const data=isGrant?{action:'grant',id:m.id,revision:m.revision,...Object.fromEntries(permissions.map(([k])=>[k,f.elements[k].checked&&!f.elements[k].disabled]))}:
    {action:'rate',ticket:s.ticket,rating:Number(f.elements.score.value),feedback:f.elements.feedback.value.trim()}
  f.dataset.saving='1'
  for(const b of f.elements)b.disabled=true
  try{
    await call(data)
    if(!f.isConnected||signal.aborted)return
    hide();notice(isGrant?'Accès enregistrés':'Merci, ta note a été enregistrée.')
    if(isGrant)team();else exercises()
  }catch(e){
    if(!f.isConnected)return
    delete f.dataset.saving
    for(const b of f.elements)b.disabled=false
    if(isGrant){f.elements.journal.disabled=!m.eligible;dependencies(f)}
    f.querySelector('.error').textContent=e.status===409?'Les droits ont changé. Actualise la liste avant de réessayer.':message(e)
  }
 }
 async function handle(b){
  const i=Number(b.dataset.n),a=b.dataset.action.slice(5)
  if(active()==='access'&&P.owner){
    if(a==='team')return team()
    if(a==='edit')return edit(i)
    if(a==='none'){
     const f=find('#grantForm')
     for(const el of f.querySelectorAll('input'))el.checked=false
     dependencies(f)
    }
    return
  }
  if(active()!=='training'||!P.training)return
  if(a==='mic')return confirmMic()
  if(a==='start')return start()
  if(a==='stop')return run?.abort()
  if(a==='finish'||a==='refresh'){hide();return exercises()}
  if(a==='inspect')return inspect(i)
  if(a==='reload')return loadTranscript(sessions[i],++seq)
  if(a==='review'&&P.owner&&sessions[i]){
   b.disabled=true
   try{
    await call({action:'review',ticket:sessions[i].ticket,reviewed:!sessions[i].reviewed})
    if(!b.isConnected)return
    hide();exercises()
   }catch(e){if(b.isConnected){notice(message(e));b.disabled=false}}
  }
 }
 return {team,exercises,handle,cancel,save}
}
