import {station} from './station.mjs?v=20261224-3'
import * as M from './modele.mjs?v=20261224-3'
import {icon} from './icons.mjs'

const {fr,clock,duration,motives,outcomes,colors}=M
const sources={line:'Appels entrants',web:'Essais vocaux de Téo',exercise:'Exercices V2.2',candidate:'Essais de la version candidate',legacy:'Premiers essais de Charlotte'}
const esc=v=>String(v??'').replace(/[<>"'&]/g,k=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[k]))
const money=(n,u='€')=>Number.isFinite(n)?n.toLocaleString('fr-BE',{minimumFractionDigits:2,maximumFractionDigits:2})+' '+u:'—'
const usd=n=>Number.isFinite(n)?n.toLocaleString('fr-BE',{minimumFractionDigits:2,maximumFractionDigits:4})+' $':'—'
const num=n=>String(n).replace('.',',')
const durationFr=s=>s==null?'—':Math.floor(s/60)+' min '+String(s%60).padStart(2,'0')+' s'
const opt=(v,sel,title)=>`<option value="${esc(v)}" ${v==sel?'selected':''}>${esc(title)}</option>`
function savedSettings(key){
 const s=M.defaults()
 try{
  const a=JSON.parse(localStorage.getItem(key))
  if(!a)return s
  for(const k of ['active','lookup'])if(typeof a[k]==='boolean')s[k]=a[k]
  for(const k of ['welcome','missed','special','large'])if(typeof a[k]==='string')s[k]=a[k].slice(0,380)
  for(const k of ['from1','from2','to1','to2'])if(/^([01]\d|2[0-3]):[0-5]\d$/.test(a[k]))s[k]=a[k]
  for(const k of ['delay','limit','rate','extra','orange','currency'])if(Number.isFinite(a[k])&&a[k]>=0&&a[k]<=100&&(!(k==='currency')||a[k]>0))s[k]=a[k]
  if(Array.isArray(a.days)&&a.days.length&&a.days.every(x=>Number.isInteger(x)&&x>=0&&x<7))s.days=a.days
  if(Array.isArray(a.closed)&&a.closed.every(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))))s.closed=a.closed
  if(['auto','teo'].includes(a.mode))s.mode=a.mode
 }catch{}
 return s
}
const message=e=>({401:'Ta session a expiré. Reconnecte-toi à StopFlow.',403:'Tu ne disposes pas de cet accès.',404:'Cet appel n’est plus disponible.',409:'Le suivi a changé depuis l’ouverture. Ferme la fiche et actualise le journal avant de réessayer.',429:'Trop de demandes. Réessaie dans un instant.'})[e.status]||'Journal indisponible. Vérifie la connexion puis réessaie.'
export async function mount({root,call,signal,leave,user,rights:P}){
 if(!P?.journal&&!P?.training)return leave()
 const style=document.createElement('link')
 style.rel='stylesheet';style.href=new URL('teo.css?v=20261225-tools5',import.meta.url).href
 await new Promise((ok,fail)=>{style.onload=ok;style.onerror=fail;root.append(style)})
 if(signal.aborted)return
 const $=(s,node=root)=>node.querySelector(s), $$=(s,node=root)=>Array.from(node.querySelectorAll(s))
 const screen=document.createElement('div')
 screen.id='screen'
 screen.innerHTML=`
<header class="sfbar">
  <div class="wrap headrow">
    <div class="sfbrand"><svg width="35" height="35" viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="24" r="20" stroke="#a9d8ff" stroke-width="3.3"/><path d="M15 32L32 15M21 15h11v11" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>StopFlow</div>
    <div class="business"><span data-ico="store"></span>L’Union<span class="town"> · Nivelles</span></div>
    <div class="account">
      <button class="demo" data-action="leave">‹ Retour<span class="desktop">à StopFlow</span></button>
      ${P.owner?'<button class="demo" data-action="access"><span data-ico="shield"></span>Accès</button>':''}
      <button ${P.journal?'':'hidden'} id="bell" class="bell iconbtn" data-action="tasks" aria-label="Appels à traiter"></button>
      <slot name="feedback"></slot>
    </div>
  </div>
</header>
<main class="wrap shell" id="teo">
  <div class="titlebar">
    <h1>Assistant téléphonique</h1>
    <div class="actions">
      <button class="btn datebtn" id="period" data-action="period"></button>
      ${P.training?'<button class="btn primary" data-action="sim"><span data-ico="phoneplus"></span>Essai écrit</button>':''}
    </div>
  </div>
  <nav id="nav" class="tabs" aria-label="Assistant téléphonique"></nav>
  <div id="sourceBar"></div>
  <div id="view"></div>
  <footer><span data-ico="shield"></span><span id="storageMsg">StopFlow · ${P.owner?'Propriétaire · Les exercices sont séparés des appels clients.':P.journal?'Journal en lecture seule · Les accès sont propres à ton compte.':'Entraînement uniquement · Utilise des données fictives.'}</span></footer>
</main>
<dialog id="panel" aria-labelledby="modalName"></dialog>
<div id="toast" aria-live="polite" role="status"></div>
`
 root.replaceChildren(style,screen)
 const dataKey='sf-teo-preferences-v1:'+user
 let state=P.owner?savedSettings(dataKey):M.defaults(),local=true
 let {date:day,time:now}=M.localTime()
 let all=[],source='line',received=false,busy=false,partial=false,error='',synced='',detailSeq=0,current=null
 let clippedFrom=null
 let page=P.owner?'home':P.journal?'calls':'training',period=7,filter='',kind='',search='',offset=0,lastFocus=null,toastTimer
 const periodLabels={1:'Aujourd’hui',7:'7 derniers jours',14:'14 derniers jours'}
 const pages={
  ...(P.owner?{home:['grid','Vue d’ensemble']}:{}),
  ...(P.journal?{calls:['phone','Journal d’appels']}:{}),
  ...(P.training?{training:['phoneplus','Entraînement']}:{}),
  ...(P.owner?{hours:['clock','Horaires'],rules:['rule','Consignes']}:{}),
  ...(P.costs?{costs:['wallet','Coûts']}:{})
 }
 const panel=$('#panel'),view=$('#view')
 const getRows=()=>M.records(all,day,period)
 const notice=(msg)=>{clearTimeout(toastTimer);$('#toast').textContent=msg;$('#toast').classList.add('visible');toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3600)}
 const persist=()=>{
  if(!P.owner)return
  try{
   const prefs={...state}
   for(const k of ['rate','extra','currency','orange'])delete prefs[k]
   localStorage.setItem(dataKey,JSON.stringify(prefs));local=true
  }catch{local=false}
 }
 // Migrate old browser preferences. Never cache real amounts or tariff inputs on a shared device.
 if(P.owner&&P.costs){try{if(localStorage.getItem(dataKey))persist()}catch{}}
 const statusBadge=key=>token(esc(outcomes[key]||'À vérifier'),({booked:'green',answered:'blue',todo:'amber',closed:'lilac',done:'slate',team:'blue',no:'slate',active:'green',ended:'blue',cancelled:'red',reported:'amber'})[key]||'slate')
 const badges=c=>{
   const separate=['cancelled','booked','reported'].includes(c.original)&&c.status!==c.original
   return separate?statusBadge(c.original)+statusBadge(c.status):statusBadge(c.status)
 }
 const refreshTime=()=>{const t=M.localTime();day=t.date;now=t.time}
 async function refresh(silent=false){
  if(!P.journal||busy||signal.aborted)return
  busy=true;error='';refreshTime()
  if(!silent)draw()
  try{
   const byId=new Map()
   let cursor=null,more=false,from=null
   for(let i=0;i<18;i++){
    const r=await call({action:'list',source,cursor})
    if(signal.aborted)return
    if(r.clippedFrom)from=r.clippedFrom
    for(const entry of r.rows)byId.set(entry.id,M.normalize(M.listEntry(entry)))
    more=!!(r.partial||r.next)
    if(!r.next||r.next===cursor)break
    cursor=r.next
   }
   clippedFrom=from;partial=more;all=Array.from(byId.values());received=true;synced=M.localTime().time
  }catch(e){
   error=message(e)
   if(e.status===401||e.status===403){all=[];received=false;hide()}
  }finally{
   busy=false
   if(!signal.aborted && !['training','access'].includes(page) && (!silent||(!panel.open&&page==='home')))draw()
  }
 }
 function strip(){
  if(['training','access'].includes(page)){$('#sourceBar').replaceChildren();return}
  const localPage=['hours','rules'].includes(page)
  $('#sourceBar').innerHTML=localPage?`<div class="notice">${icon('tube',19)}<span><b>Réglages du simulateur.</b> Ces choix restent sur cet appareil et ne changent ni la ligne téléphonique ni les consignes en ligne de Téo.</span></div>`:
   `<div class="sourceRow">${P.owner?`<select aria-label="Source des appels" data-change="source" ${busy?'disabled':''}>${Object.entries(sources).map(([v,n])=>opt(v,source,n)).join('')}</select>`:'<b>Appels entrants</b>'}
    <span class="sub">${source==='line'?'Ligne Vapi de Téo':'Essais séparés de la ligne'} · ${busy?'Actualisation…':synced?'Actualisé à '+clock(synced):'Bruxelles'}</span>
    <button class="link" data-action="refresh" ${busy?'disabled':''}>${icon('undo',16)}Actualiser</button></div>
    ${error?`<div class="notice warn" role="alert">${esc(error)}${received?' Dernières données chargées conservées à l’écran.':''}</div>`:''}
    ${clippedFrom&&period===14?'<div class="notice warn">Historique partiel le '+fr(M.localTime(clippedFrom).date)+' avant '+clock(M.localTime(clippedFrom).time)+'.</div>':''}
    ${partial?'<div class="notice warn">Liste incomplète. Les chiffres portent uniquement sur les appels récupérés.</div>':''}`
 }
const ico=(k,tone='blue')=>`<span class="icobox ${tone}">${icon(k,22)}</span>`
function sw(field,on,title,action=''){
 return `<label class="switch"><input type="checkbox" role="switch" aria-label="${title}" name="${field}" ${on?'checked':''} ${action?'data-change="'+action+'"':''}><span></span></label>`
}
const sectionHead=(name,extra='')=>`<div class="sectionhead"><h2>${name}</h2>${extra}</div>`
const token=(title,color,ic='')=>`<span class="token ${color}">${ic?icon(ic,15):''}${title}</span>`
const avatar=(c,i=0)=>`<span class="initial a${c.charCodeAt(0)%5}">${esc(c.split(' ').map(a=>a[0]).join('').slice(0,2))}</span>`
const fab=(name,title,ic='more',extra='')=>`<button type="button" class="link" data-action="${name}" ${extra}>${title}${ic?icon(ic,17):''}</button>`
function show(name,body,wide='',caption=''){
 if(!panel.open){lastFocus=root.activeElement;panel.className=wide;screen.classList.add('opened')}
 panel.className=wide
 panel.innerHTML=`<div class="modalhead"><div><h2 id="modalName">${name}</h2>${caption?`<div class="sub">${caption}</div>`:''}</div><button type="button" class="iconbtn" data-action="close" aria-label="Fermer">${icon('close',23)}</button></div><div class="modalbody">${body}</div>`
 if(!panel.open)panel.showModal()
 $('.modalbody',panel).scrollTop=0
}
function hide(){
 desk.cancel();detailSeq++;current=null
 if(panel.open)panel.close()
 panel.replaceChildren();screen.classList.remove('opened')
 if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true})
}
function dismiss(){
 const refresh=page==='training'&&($('#rateForm')||$('#micState'))
 hide()
 if(refresh)desk.exercises()
}
panel.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
panel.addEventListener('click',e=>{if(e.target===panel){const b=panel.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dismiss()}})
function wave(){
 let curves=''
 for(let i=0;i<34;i++){
  let t=i/33,d=''
  for(let x=0;x<=510;x+=3){
   const f=x/510,envelope=Math.sin(Math.PI*f)**1.35
   const y=86+envelope*(50*Math.sin(13*f-t*3.6+0.6)+21*Math.sin(19*f+1.6*t)+8*(t-0.5))
   d+=(x?'L':'M')+x+' '+y.toFixed(1)
  }
  curves+=`<path d="${d}" opacity="${(.19+.45*Math.abs(2*t-1)).toFixed(2)}"/>`
 }
 return `<svg class="wave" viewBox="0 0 510 172" fill="none" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="wavePaint"><stop stop-color="#4184ff" stop-opacity="0"/><stop offset=".23" stop-color="#4388ff"/><stop offset=".52" stop-color="#1854fc"/><stop offset=".8" stop-color="#6f89ff"/><stop offset="1" stop-color="#88baff" stop-opacity="0"/></linearGradient></defs><g stroke="url(#wavePaint)" stroke-width="1.25">${curves}</g></svg>`
}
const waveArt=wave()
function routeText(s,d,t){
 const r=M.route(s,d,t)
 return {holiday:['Téo répond à tous les appels','Fermeture du '+fr(d)],direct:['Téo répond aux appels',s.mode==='teo'?'Accueil par Téo toute la journée':'En dehors des horaires de l’équipe'],team:['L’équipe décroche en priorité',`Téo prend le relais après ${s.delay} secondes`],off:['L’équipe gère les appels','Téo ne prend pas le relais'],offClosed:['Aucun accueil téléphonique','Établissement fermé et Téo désactivé']}[r]
}
function hero(){
 return `<section class="hero"><div class="identity"><div class="teopic"><img src="/teo/teo.webp" alt="Téo"></div>
 <div class="herotext"><div class="name"><h2>Téo</h2>${token(source==='line'?(error?'À vérifier':'Journal connecté'):'Essais',error?'amber':source==='line'?'green':'lilac')}</div>
 <p>${source==='line'?'Assistant téléphonique de L’Union':sources[source]}</p>
 <div class="heroNote">${icon('clock',16)}${source==='line'?'Ligne d’essai Vapi · Heure de Bruxelles':'Ces essais sont exclus des appels entrants.'}</div></div></div>
 ${waveArt}
 <div class="control"><button class="btn" data-action="tasks">${icon('bell',18)}À traiter (${M.summary(getRows()).pending})</button>
 <button class="link" data-action="rules">Consignes de simulation ${icon('more',16)}</button></div></section>`
}
function statsBox(rows){
 const a=M.summary(rows)
 const stats=[
 ['calls','incoming','blue',source==='line'?'Appels reçus':'Essais',a.n,a.pending?a.pending+' à traiter':a.n?'Aucun en attente':'Sur la période'],
 ['booked','book','green',source==='line'?'Confirmées':'Réservations',a.booked,a.reported?a.reported+' à vérifier':a.guests===null?'Couverts inconnus':a.guests+' couvert'+(a.guests===1?'':'s')],
 ['duration','timer','lilac','Durée moyenne',duration(a.avg),a.timed?durationFr(a.talk)+' au total':'Durée inconnue'],
 ['costs','wallet','amber','Coût Vapi',usd(a.cost),a.priced&&a.priced===a.n?usd(a.mean)+' / appel':a.priced?a.priced+' sur '+a.n+' chiffrés':'Non chiffré']]
 return `<div class="stats">${stats.filter(([id])=>P.costs||id!=='costs').map(([id,ic,tone,title,value,extra])=>`<button class="card kpi" data-action="${id}"><span class="khead">${ico(ic,tone)}${title}</span><span class="krow"><strong>${value}</strong><span>${extra}</span></span></button>`).join('')}</div>`
}
function chart(rows) {
 const nums=Object.keys(motives).map(k=>[k,rows.filter(r=>r.kind===k).length])
 let pos=0
 const rings=nums.map(([k,n])=>{
  const dx=rows.length?n/rows.length*100:0,start=pos;pos+=dx
  return n?`<circle data-kind="${k}" cx="66" cy="66" r="55" pathLength="100" fill="none" stroke-width="15" stroke="${colors[k]}" stroke-dasharray="${Math.max(.15,dx-0.95)} 100" stroke-dashoffset="-${start}" transform="rotate(-90 66 66)"/>`:''
 }).join('')
 const a=M.summary(rows,state)
 return `<section class="card breakdown">${sectionHead('Motifs estimés')}
 <div class="chartbox">
 <div class="ring"><svg viewBox="0 0 132 132" aria-hidden="true">${rings}</svg><div><strong>${rows.length}</strong><span>appels</span></div></div>
 <div class="legend">${nums.map(([k,n])=>`<button data-action="kind" data-key="${k}"><i style="background:${colors[k]}"></i><span>${({table:'Réservations',info:'Informations',group:'Groupes',change:'Modifications',other:'À préciser'})[k]}</span><b>${n}</b></button>`).join('')}</div>
 </div>
 <button class="taskline ${a.pending?'':'clear'}" data-action="${a.pending?'tasks':'calls'}">${icon(a.pending?'alert':'check',21)}<span>${a.pending?`${a.pending} appel${a.pending===1?'':'s'} à traiter`:'Aucun appel à traiter'}</span>${icon('more',18)}</button>
 </section>`
}
function table(rows,full=false) {
 if(!rows.length&&!getRows().length)return `<div class="empty">${ico('incoming')}<b>Aucun appel sur cette période</b><span>${period===14?(P.owner?'Change de source pour consulter les essais.':'Aucun appel disponible dans les 14 derniers jours.'):'Choisis une période plus longue pour consulter les appels précédents.'}</span>${period!==14?fab('period','Changer de période','cal'):''}</div>`
 if(!rows.length)return `<div class="empty">${ico('search')}<b>Aucun appel trouvé</b><span>Essaie un autre nom ou retire un filtre.</span>${fab('clear','Effacer les filtres','')}</div>`
 const showDay=period!==1
 return `<div class="callslist ${full?'full':''} ${!P.costs?'operational':''} ${showDay?'withdate':''}">
 <div class="callrow rhead"><span>${showDay?'Date et heure':'Heure'}</span><span>Client</span><span>Motif</span><span>Durée</span>${full&&P.costs?'<span>Coût Vapi</span>':''}<span>Résultat</span><span></span></div>
 ${rows.map(c=>`<button class="callrow item" data-action="detail" data-id="${esc(c.id)}">
 <span class="ctime">${showDay?'<small>'+fr(c.date,{day:'2-digit',month:'2-digit'})+'</small> ':''}${c.time}</span>
 <span class="person">${avatar(c.name)}<span>${esc(c.name)}${full?`<small>${esc(c.caller)}</small>`:''}</span></span>
 <span class="cmotive">${motives[c.kind]}${full&&c.party?' · '+Number(c.party)+' pers.':''}</span>
 <span class="ctime cduration">${duration(c.secs)}</span>${full&&P.costs?`<span class="price">${usd(c.usd)}</span>`:''}
 <span class="cstatus">${badges(c)}</span>${icon('more',17)}</button>`).join('')}</div>`
}
function overview(){
 const rows=getRows(),next=M.nextSlot(state,day,now)
 return hero()+statsBox(rows)+`<div class="twocol"><section class="card recent">${sectionHead('Derniers appels',fab('calls','Voir tout'))}${table(rows.slice(0,6))}</section>
 <div class="rightcol">${chart(rows)}
 <section class="card schedulemini">${sectionHead('Permanences prévues',fab('hours','Simuler'))}
 <div class="timesmini">${icon('clock',18)}${state.from1} – ${state.to1}<i></i>${state.from2} – ${state.to2}</div>
 <p class="sub">${state.active&&state.mode==='teo'?'Simulation avec Téo seul.':state.closed.includes(day)?'Fermeture prévue aujourd’hui.':next?'Prochain créneau le '+fr(next.date)+' à '+clock(next.start)+'.':'Selon les jours sélectionnés.'}</p>
 </section></div></div>`
}
function draw(){
 refreshTime();strip()
 const n=M.summary(getRows(),state).pending
 $('#bell').innerHTML=icon('bell',22)+(n?`<span>${n}</span>`:'')
 $('#bell').setAttribute('aria-label',n+' appel'+(n===1?'':'s')+' à traiter')
 $('#period').hidden=['rules','hours','training','access'].includes(page)
 const sim=$('[data-action="sim"]')
 if(sim)sim.hidden=page==='access'
 $('#nav').style.setProperty('--tabcount',Object.keys(pages).length)
 $('#nav').classList.toggle('many',Object.keys(pages).length>4)
 $('#period').innerHTML=icon('cal',18)+`<span>${periodLabels[period]}${period===1?'<span class="dt">, '+fr(day,{day:'numeric',month:'short'})+'</span>':''}</span>`+icon('dow',16)
 $('#nav').innerHTML=Object.entries(pages).map(([id,[ic,name]])=>`<button data-action="${id}" class="${page===id?'selected':''}" ${page===id?'aria-current="page"':''}>${icon(ic,19)}<span class="navwide">${name}</span><span class="navshort">${({home:'Accueil',calls:'Appels',training:'Essais',hours:'Horaires',rules:'Consignes',costs:'Coûts'})[id]}</span></button>`).join('')
 if(page==='access'&&P.owner)return desk.team()
 if(page==='training'&&P.training)return desk.exercises()
 if(!received&&!['rules','hours'].includes(page)){
  view.innerHTML=`<section class="card empty" role="status">${busy?'Chargement des appels de Téo…':'Données non disponibles. Relance l’actualisation.'}</section>`
  return
 }
 view.innerHTML=({home:overview,calls:journal,hours:hoursPage,rules:rulesPage,costs:costsPage})[page]()
 if(page==='calls')renderLog()
 if(page==='hours')previewHours()
 if(page==='costs')calcCost()
 if(!local)$('#storageMsg').textContent='Les préférences du simulateur restent limitées à cette session.'
}
function navigate(id,condition='',motive=''){
 if(!Object.hasOwn(pages,id)&&!(id==='access'&&P.owner))return
 hide();page=id;filter=condition;kind=motive;search='';offset=0;draw();screen.scrollTo({top:0,behavior:'instant'})
 const nav=$('#nav'),act=$('.selected',nav)
 if(act)nav.scrollLeft=act.offsetLeft-nav.offsetLeft-9
}
function journal(){
 return `<section class="card journal">
 ${sectionHead('Journal d’appels',`<button class="btn small ${filter==='todo'?'highlight':''}" data-action="pending">${icon('alert',17)}À traiter (${M.summary(getRows(),state).pending})</button>`)}
 <div class="filterrow"><label class="searchfield">${icon('search')}<input type="search" id="search" value="${esc(search)}" placeholder="${P.owner?'Nom, note ou fin du numéro':'Nom ou fin du numéro'}" aria-label="Rechercher un client"></label>
 <select aria-label="Motif" data-change="kind">${opt('',kind,'Tous les motifs')+Object.entries(motives).map(([i,n])=>opt(i,kind,n)).join('')}</select>
 <select aria-label="Résultat" data-change="filter">${opt('',filter,'Tous les résultats')+Object.entries(outcomes).filter(([k])=>!['team','answered','closed','no'].includes(k)).map(([i,n])=>opt(i,filter,n)).join('')}</select>${fab('clear','Effacer','')}</div>
 <div id="list"></div></section>`
}
function renderLog(){
 const norm=x=>x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s.]/g,'')
 const rows=getRows().filter(c=>(!kind||c.kind===kind)&&M.matchesOutcome(c,filter)&&norm(c.name+c.caller+' '+(c.memo||'')).includes(norm(search)))
 if(offset>=rows.length)offset=0
 $('#list').innerHTML=table(rows.slice(offset,offset+9),true)+`<div class="pager"><span class="sub">${rows.length?`${offset+1} – ${Math.min(rows.length,offset+9)} sur ${rows.length}`:'0 résultat'}</span><button class="btn small" data-action="prev" ${!offset?'disabled':''}>Précédent</button><button class="btn small" data-action="next" ${offset+9>=rows.length?'disabled':''}>Suivant</button></div>`
}
async function detail(id){
 const seq=++detailSeq
 show('Détail de l’appel','<p role="status">Ouverture de la fiche…</p>','drawer')
 try{
  const {rows}=await call({action:'detail',source,id})
  if(seq!==detailSeq||signal.aborted||!panel.open)return
  const c=M.normalize(rows[0]);current=c
  all=all.map(row=>row.id===id?M.listEntry(c):row)
  draw()
  const contact=P.conversation&&c.phone?`<details><summary>Voir le numéro</summary><b>${esc(c.phone)}</b></details>`:esc(c.caller||'Non communiqué')
  const b=c.bookingAt?M.localTime(c.bookingAt):null
  const proof=c.original==='cancelled'?'Réservation annulée dans StopFlow':c.verified?'Réservation vérifiée dans StopFlow':c.original==='reported'?'Création signalée par Vapi. Vérifie son état dans Réservations. Elle est exclue des confirmations tant que le lien manque.':c.booked?'Création confirmée dans cet exercice.':'Aucune confirmation vérifiable'
  const follow=c.status==='todo', done=c.status==='done'
  show('Détail de l’appel',`<div class="contact">${avatar(c.name)}<div><h3>${esc(c.name)}</h3><div class="sub">${contact}</div></div><span class="cstatus">${badges(c)}</span></div>
  <div class="info3 ${P.costs?'':'twovalues'}"><div>Motif estimé<b>${motives[c.kind]}</b></div><div>Durée<b>${duration(c.secs)}</b></div>${P.costs?`<div>Coût Vapi<b>${usd(c.usd)}</b></div>`:''}</div>
  ${c.callback?'<div class="notice warn">Le client semble avoir demandé un rappel.</div>':''}
  <h3>Résumé de l’appel</h3><p class="explain">${esc(c.note||'Résumé indisponible pour cet appel.')}</p>
  ${c.kind==='table'||c.booked||c.verified||c.original==='reported'?`<div class="notice ${c.original==='cancelled'?'danger':''}">${icon('cal',19)}<span>${esc(proof)}${b?'<br>'+fr(b.date)+' à '+clock(b.time):''}${c.party?' · '+Number(c.party)+' pers.':''}</span></div>`:''}
  ${P.owner?`<label class="field"><span>Note de suivi interne</span><textarea rows="3" id="memo" maxlength="600" placeholder="Ex. Demande transmise à la salle">${esc(c.memo)}</textarea></label>
  ${c.changedAt?`<p class="sub">Suivi modifié le ${fr(M.localTime(c.changedAt).date)} à ${clock(M.localTime(c.changedAt).time)}</p>`:''}
  <div class="followActions">
  ${follow||done?'<button class="btn" data-action="note">Enregistrer la note</button>':''}
  <button class="btn primary" data-action="resolve">${icon(follow?'check':'undo',18)}${follow?'Marquer comme traité':done?'Remettre à traiter':'Ajouter au suivi'}</button>
  </div>
  <div id="followError" role="alert" class="error"></div>
  <p class="sub">Le suivi ne modifie aucune réservation et n’envoie aucun message.</p>`:'<p class="sub readhint">Consultation uniquement. Pour modifier le suivi, adresse-toi au responsable.</p>'}
  ${P.conversation?`<h3>Conversation</h3>${c.lines?.length?bubbles(c.lines):'<p class="explain">Transcription indisponible pour cet appel.</p>'}`:''}
  <div class="bottom"><button class="btn" data-action="close">Fermer</button></div>`,'drawer',fr(c.date)+' · '+clock(c.time)+' · '+sources[source])
 }catch(e){if(seq===detailSeq&&panel.open&&!signal.aborted)show('Détail de l’appel','<p role="alert">'+esc(message(e))+'</p>','drawer')}
}
async function followUp(noteOnly){
 const c=current
 if(!P.owner||!c||!panel.open)return
 const state=noteOnly?c.status:c.status==='todo'?'done':'todo'
 const buttons=$$('.followActions button')
 buttons.forEach(b=>b.disabled=true)
 try{
  const saved=await call({action:'save',id:c.id,state,memo:$('#memo').value.trim(),revision:c.revision})
  if(signal.aborted)return
  if(c.source===source)all=all.map(r=>r.id===c.id?{...r,status:saved.state,memo:saved.memo,revision:saved.revision,changedAt:saved.changedAt}:r)
  if(current===c)hide()
  draw();notice(noteOnly?'Note enregistrée':state==='done'?'Appel traité':'Appel à traiter')
 }catch(e){
  if(current!==c||signal.aborted)return
  $('#followError').textContent=message(e)
  buttons.forEach(b=>b.disabled=false)
 }
}
const bubbles=lines=>`<div class="chat">${lines.map(([role,t])=>`<div class="bubble ${role==='Client'?'customer':''}"><b>${esc(role)}</b>${esc(t).replace(/ ([?!])/g,' $1')}</div>`).join('')}</div>`


const field=(label,content,cl='')=>`<label class="field ${cl}"><span>${label}</span>${content}</label>`
const textArea=(key,len=3)=>`<textarea name="${key}" rows="${len}" required maxlength="380">${esc(state[key])}</textarea>`
const number=(key,val,min,max,step=1)=>`<input type="number" inputmode="${step<1?'decimal':'numeric'}" step="${step}" required name="${key}" min="${min}" max="${max}" value="${val}">`
const timefield=(name,v)=>`<input type="time" required value="${v}" name="${name}">`
const datefield=(name,v,min=M.add(day,-1))=>`<input type="date" name="${name}" min="${min}" max="${M.add(day,1095)}" required value="${v}">`
const savebar=label=>`<div class="savebar"><button type="button" class="btn" data-action="discard">Annuler</button><button type="submit" class="btn primary">${icon('check',18)}${label}</button></div>`
const weekdays=['Dim','Lun','Mar','Mer','Jeu','Ven','Sam']
const dayNames=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi']
function hoursPage(){
 const s=state
 return `<form id="hoursForm">
 <div class="prefgrid">
 <div class="card pad stack">
 <div class="setting"><div><h2>Simulation</h2><p class="sub">Activer Téo dans les essais écrits</p></div>${sw('active',s.active,'Simuler la réponse de Téo')}</div>
 ${field('Mode simulé',`<select name="mode">${opt('auto',s.mode,'Mode automatique')+opt('teo',s.mode,'Téo toute la journée')}</select>`)}
 <div><h2>Quand l’équipe décroche</h2><p class="explain">En mode automatique, l’équipe est prioritaire pendant ces créneaux. Téo répond le reste du temps.</p></div>
 <div><h3>Jours de permanence</h3><div class="daychoice">${[1,2,3,4,5,6,0].map(n=>`<label><input type="checkbox" name="dow" value="${n}" ${s.days.includes(n)?'checked':''} aria-label="${dayNames[n]}"><span>${weekdays[n]}</span></label>`).join('')}</div></div>
 <div class="slotgroup">${[1,2].map(n=>`<div class="slot"><b>${n===1?'Matin':'Après-midi'}</b>${field('Début',timefield('from'+n,s['from'+n]))}${field('Fin',timefield('to'+n,s['to'+n]))}</div>`).join('')}</div>
 <div class="setting separated"><div><h3>Si personne ne répond</h3><p class="sub">Téo explique que l’équipe est indisponible.</p></div><select aria-label="Délai avant le relais" name="delay">${[10,15,20,25,30,40].map(n=>opt(n,s.delay,n+' secondes')).join('')}</select></div>
 <div class="timezone">${icon('clock',17)}Heure de Bruxelles</div>
 </div>
 <div class="stack">
 <section class="card pad stack"><div><h2>Fermetures exceptionnelles</h2><p class="explain">Pas de permanence ni de réservation ces jours-là. Si Téo est actif, il propose une autre date.</p></div>
 <div id="closures">${s.closed.map(closureLine).join('')}</div>
 <div class="flex addday">${field('Ajouter une date',datefield('newday','',day).replace('required',''))}<button type="button" class="btn" data-action="newday">${icon('plus',18)}Ajouter</button></div>
 </section>
 <section class="card pad stack previewtime"><h2>Qui décroche ?</h2><div class="twofields">${field('Jour de l’appel',datefield('testday',day))}${field('Heure',timefield('testtime','11:00'))}</div><div id="routePreview" aria-live="polite"></div></section>
 </div></div>
 <p class="error" id="hourError" role="alert"></p>${savebar('Enregistrer pour les essais')}</form>`
}
const closureLine=d=>`<div class="line" data-date="${d}">${icon('calendarX',19)}<span>${fr(d,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</span><button type="button" class="iconbtn" data-action="remove" aria-label="Retirer le ${fr(d)}">${icon('trash',19)}</button></div>`
function readHours(){
 const f=$('#hoursForm'),fd=new FormData(f)
 return {...state,active:fd.has('active'),mode:fd.get('mode'),...Object.fromEntries(['from1','from2','to1','to2'].map(k=>[k,fd.get(k)])),delay:Number(fd.get('delay')),days:fd.getAll('dow').map(Number),closed:$$('#closures [data-date]').map(n=>n.dataset.date).sort()}
}
const hourError=s=>!s.days.length?'Sélectionne au moins un jour de permanence.':s.from1>=s.to1||s.from2>=s.to2?'Chaque créneau doit commencer avant son heure de fin.':s.from2<s.to1?'Les deux créneaux ne peuvent pas se chevaucher.':''
function previewHours(){
 const s=readHours(),f=$('#hoursForm'),date=f.elements.testday.value,t=f.elements.testtime.value
 $('#hourError').textContent=hourError(s)
 if(!date||!t||hourError(s)||!f.elements.testday.validity.valid)return $('#routePreview').textContent='Vérifie les dates et les horaires.'
 const [a,b]=routeText(s,date,t),path=M.route(s,date,t)
 $('#routePreview').innerHTML=`<div class="notice">${icon(path==='team'||path==='off'?'users':'headset')}<div><b>${a}</b><br><span>${b}</span></div></div>`
}
function rulesPage(){
 const s=state
 return `<form id="rulesForm"><div class="prefgrid">
 <section class="card pad stack"><div class="person"><div class="teopic mini"><img src="/teo/teo.webp" alt=""></div><div><h2>Messages de Téo</h2><p class="sub">Voix d’Eliott · Français de Belgique</p></div></div>
 ${field('Accueil',textArea('welcome'))}
 ${field('Si l’équipe ne décroche pas',textArea('missed'))}
 <div class="sub hint">Les plages de rappel s’ajoutent automatiquement au message.</div>
 ${field('Jour de fermeture',textArea('special'))}
 </section>
 <div class="stack">
 <section class="card pad stack"><h2>Réservations de groupe</h2>
 <div class="setting"><div><h3>Maximum accepté par Téo</h3><p class="sub">Enfants compris</p></div>${field('Couverts',number('limit',s.limit,1,80),'compactfield')}</div>
 <div class="notice">${icon('users',20)}<span id="limitInfo">À partir de ${s.limit+1} personnes, Téo invite le client à contacter la salle sans réserver de table.</span></div>
 ${field('Réponse aux grands groupes',textArea('large',4))}
 </section>
 <section class="card pad stack"><h2>Vérifications</h2>
 <div class="setting"><div><h3>Reconnaître le numéro affiché</h3><p class="sub">Proposer le prénom connu sans répéter le numéro.</p></div>${sw('lookup',s.lookup,'Reconnaissance du numéro')}</div>
 <div class="safe">${icon('shield')}<p>Le client doit confirmer avant toute réservation. Les corrections de fiche restent à valider par l’équipe.</p></div></section>
 </div></div>${savebar('Enregistrer pour les essais')}</form>`
}
function costsPage(){
 const a=M.summary(getRows()),s=state
 return `<form id="costForm"><div class="prefgrid">
 <div class="stack">
 <section class="card pad stack">
 <h2>Coûts Vapi · ${periodLabels[period].toLowerCase()}</h2>
 <div class="total"><strong>${usd(a.cost)}</strong><span>${a.priced?'≈ '+money(a.cost*s.currency):'Aucun coût disponible'}</span></div>
 <div class="billing"><div>Appels chiffrés<b>${a.priced} sur ${a.n}</b></div><div>Durée connue<b>${a.timed?durationFr(a.talk):'—'}</b></div><div>Coût moyen par appel chiffré<b>${usd(a.mean)}</b></div><div>Coût de renvoi Orange<b>Non fourni</b></div></div>
 <p class="sub">Les montants en dollars proviennent de Vapi. ${source==='line'?'Seuls les appels entrants de la ligne sont inclus.':'Ces montants concernent le côté assistant des essais. Le coût du client simulé est exclu.'} Les appels sans coût disponible sont exclus de la moyenne. La conversion utilise le taux indicatif ci-dessous. Les frais externes de l’opérateur et les abonnements restent à vérifier.</p></section>
<section class="card pad stack"><h2>Hypothèses du simulateur</h2>
 <div class="twofields">${field('Assistant ($/min)',number('rate',s.rate,0,10,0.0001))}${field('Téléphonie ($/min)',number('extra',s.extra??'',0,10,0.0001).replace('required','placeholder="Inconnu"'))}</div>
 <div class="twofields">${field('Renvoi Orange (€/min)',number('orange',s.orange??'',0,20,0.0001).replace('required','placeholder="Inconnu"'))}${field('Valeur de 1 $ en euros',number('currency',s.currency,0.01,10,0.0001))}</div>
 <div class="sub hint">Le tarif de 0,14 $/min sert d’exemple. Si tu saisis un tarif de renvoi, il s’applique à toutes les minutes simulées. Laisse les tarifs inconnus vides.</div>
 </section></div>
 <section class="card pad stack budget"><div><h2>Simuler un mois</h2><p class="explain">Ajuste le volume et la durée des appels pour estimer le budget de L’Union.</p></div>
 <label class="range">Appels par jour <output id="countLabel"></output><input type="range" min="1" max="120" name="count" value="25"></label>
 <label class="range">Durée moyenne <output id="lengthLabel"></output><input type="range" min="15" max="600" step="15" name="lengthSec" value="90"></label>
 <label class="range">Jours par mois <output id="daysLabel"></output><input type="range" min="1" max="31" name="days" value="30"></label>
 <div class="projection" id="projection" aria-live="polite"></div>
 <p class="sub">Simulation locale sans paiement. Ces hypothèses ne changent pas les montants en dollars transmis par Vapi.</p></section>
 </div>${savebar('Appliquer pour cette session')}</form>`
}
function calcCost(){
 const f=$('#costForm'),fd=new FormData(f),n=k=>Number(fd.get(k)),count=n('count')*n('days'),mins=count*n('lengthSec')/60,usd=mins*(n('rate')+n('extra')+n('orange')/n('currency'))
 $('#countLabel').textContent=n('count');$('#lengthLabel').textContent=durationFr(n('lengthSec'));$('#daysLabel').textContent=n('days')
 $('#projection').innerHTML=f.checkValidity()?`<span>Budget mensuel estimé</span><strong>${money(usd*n('currency'))}</strong><b>${money(usd,'$ US')} HTVA</b><div>${count} appel${count>1?'s':''} · ${num(mins)} min</div><span class="sub">${fd.get('orange')===''?'Renvoi Orange non compris.':'Renvoi Orange inclus.'} ${fd.get('extra')===''?'Téléphonie non comprise.':''}</span>`:'Vérifie les montants saisis.'
}
function openSim(){
 refreshTime()
 show('Simuler un appel',`<form id="simForm" class="stack">
 <div class="notice">${icon('tube')}<span>Essai écrit avec un client fictif. Aucun appel réel. Aucune table bloquée.</span></div>
 <div class="presets">${[['table','Réservation'],['group','Grand groupe'],['closed','Fermeture'],['missed','Sans réponse']].map(([id,t])=>`<button type="button" data-action="preset" data-key="${id}" class="chip ${id==='table'?'chosen':''}">${t}</button>`).join('')}</div>
 <div class="twofields">${field('Jour de l’appel',datefield('date',day))}${field('Heure de l’appel',timefield('time',now))}</div>
 <div class="setting" id="noanswer" hidden><span>Personne ne décroche en salle</span>${sw('missed',false,'Personne ne décroche')}</div>
 <div id="simRoute"></div>
 <div id="request" class="stack">
 <div class="twofields">${field('Date souhaitée',datefield('when',M.nextOpen(state,day),day))}${field('Heure souhaitée',timefield('arrival','19:00'))}</div>
 <div class="twofields">${field('Personnes',number('party',4,1,500))}${field('Appelant',`<select name="known">${opt('known','known','Arthur · connu')+opt('other','','Pour un proche')+opt('new','','Nouveau client')+opt('masked','','Numéro masqué')}</select>`)}</div>
 <label class="check" id="confirmLine"><input name="ok" type="checkbox" checked>Le client confirme la réservation</label>
 </div>
 <button class="btn primary" type="submit">${icon('chat',19)}Voir le déroulement</button></form>`,'simbox','L’Union · Heure de Bruxelles')
 updateSim()
}
function testData(){
 const f=$('#simForm'),v=Object.fromEntries(new FormData(f))
 return {...v,missed:!!v.missed,ok:!!v.ok,party:Number(v.party)}
}
function updateSim(){
 const v=testData(),f=$('#simForm')
 if(!v.date||!v.time||!f.elements.date.validity.valid)return
 const path=M.route(state,v.date,v.time,v.missed),team=['off','team','offClosed'].includes(path)
 $('#noanswer').hidden=!['team','fallback'].includes(path)
 $('#request').hidden=team;$$('input,select',$('#request')).forEach(el=>el.disabled=team)
 const title=path==='fallback'?`Téo prend le relais après ${state.delay} secondes`:routeText(state,v.date,v.time)[0]
 $('#simRoute').innerHTML=token(title,team?'slate':'green',team?'users':'headset')
 f.elements.when.min=v.date
 const isToday=v.when===v.date
 f.elements.arrival.min=isToday?v.time:'00:00'
 $('#confirmLine').hidden=v.party>state.limit||state.closed.includes(v.when)
}
function preset(k,btn){
 const f=$('#simForm'),first=M.nextSlot(state,day,now)
 let values={date:day,time:now,when:M.nextOpen(state,day),party:4,arrival:'19:00',known:'known'}
 if(k==='group')values.party=state.limit===20?24:state.limit+1
 if(k==='closed'){values.when=state.closed.find(x=>x>=day);if(!values.when){$('#simRoute').textContent='Ajoute une fermeture future dans Horaires pour tester ce scénario.';return}}
 if(k==='missed'&&(!first||!state.active||state.mode!=='auto')){$('#simRoute').textContent='Active le mode automatique dans Horaires pour simuler un relais.';return}
 if(k==='missed'&&first){values.date=first.date;values.time=first.start;values.when=M.nextOpen(state,first.date)}
 for(const [key,value] of Object.entries(values))f.elements[key].value=value
 f.elements.missed.checked=k==='missed';f.elements.ok.checked=true
 $$('.chip',f).forEach(b=>b.classList.toggle('chosen',b===btn));updateSim()
}
function runSim(){
 const v=testData(),result=M.simulate(state,v)
 show('Résultat de la simulation',`<div class="stack"><div class="flex between resultTitle"><b>${fr(v.date)} à ${clock(v.time)}</b>${statusBadge(result.status||(result.path==='offClosed'?'no':'team'))}</div>
 ${bubbles(result.msg)}<div class="sub">Exemple écrit, exclu du journal et des statistiques. Aucune réservation créée.</div>
 <div class="bottom"><button class="btn" data-action="close">Fermer</button><button class="btn primary" data-action="sim">Nouvel essai</button></div></div>`,'simbox','Aucune action réelle')
}
function changePeriod(){
 show('Période affichée',`<div class="stack selection">${[1,7,14].map(n=>`<button class="choice ${period===n?'chosen':''}" data-action="setperiod" data-n="${n}">${ico('cal')}<span><b>${periodLabels[n]}</b><small>${n===1?fr(day,{weekday:'long',day:'numeric',month:'long',year:'numeric'}):fr(M.add(day,1-n))+' – '+fr(day)}</small></span>${period===n?icon('check'):''}</button>`).join('')}<p class="sub">Vapi fournit 14 jours d’historique sur ce compte. La vue sur 30 jours est indisponible.</p></div>`,'little')
}
const desk=station({root,view,panel,show,hide,signal,P,call,icon,esc,fr,clock,bubbles,usd,notice,active:()=>page,message})
function doAction(b){
 const {action:a,id,key,n}=b.dataset
 if(Object.hasOwn(pages,a))return navigate(a)
 if(a==='access'&&P.owner)return navigate('access')
 if(a.startsWith('desk-'))return desk.handle(b)
 if(!P.training&&['sim','preset'].includes(a))return
 if(!P.journal&&['period','setperiod','detail','refresh','tasks','duration','booked'].includes(a))return
 switch(a){
  case 'leave':leave();break
  case 'close':dismiss();break
  case 'refresh':refresh();break
  case 'setperiod':period=Number(n);offset=0;hide();draw();break
  case 'period':changePeriod();break
  case 'duration':{
    const x=M.summary(getRows())
    show('Durée des appels',`<div class="billing"><div>Période<b>${periodLabels[period]}</b></div><div>Durée connue<b>${x.timed} sur ${x.n}</b></div><div>Temps cumulé<b>${x.timed?durationFr(x.talk):'—'}</b></div><div>Moyenne<b>${durationFr(x.avg)}</b></div></div><div class="bottom">${fab('calls','Voir le journal')}</div>`)
    break}
  case 'note':followUp(true);break
  case 'resolve':followUp(false);break
  case 'booked':navigate('calls','booked');break
  case 'tasks':navigate('calls','todo');break
  case 'pending':navigate('calls',filter==='todo'?'':'todo');break
  case 'kind':navigate('calls','',key);break
  case 'clear':navigate('calls');break
  case 'next':case 'prev':offset+=a==='next'?9:-9;renderLog();$('.journal').scrollIntoView({block:'start'});break
  case 'detail':detail(id);break
  case 'newday':{
    const el=$('#hoursForm').elements.newday,d=el.value
    if(!d||!el.checkValidity()){el.focus();notice('Choisis une date valide à partir d’aujourd’hui.');return}
    const s=readHours()
    if(s.closed.includes(d)){notice('Cette fermeture est déjà prévue.');return}
    $('#closures').innerHTML=[...s.closed,d].sort().map(closureLine).join('');el.value='';previewHours();break}
  case 'remove':b.closest('.line').remove();previewHours();break
  case 'discard':draw();notice('Modifications annulées');break
  case 'sim':openSim();break
  case 'preset':preset(key,b);break
 }
}
root.addEventListener('click',e=>{
 const b=e.target.closest('button[data-action]')
 if(b&&!b.disabled){doAction(b);return}
 const ring=e.target.closest('[data-kind]');if(ring)navigate('calls','',ring.dataset.kind)
})
root.addEventListener('change',e=>{
 const el=e.target
 switch(el.dataset.change){
  case 'source':
   if(P.owner&&!busy&&Object.hasOwn(sources,el.value)){
    source=el.value;all=[];clippedFrom=null;partial=false;received=false;synced='';kind=filter=search='';offset=0;refresh()
   }
   break
  case 'kind':kind=el.value;offset=0;renderLog();break
  case 'filter':filter=el.value;offset=0;draw();break
 }
})
root.addEventListener('input',e=>{
 const el=e.target
 if(el.id==='search'){search=el.value;offset=0;renderLog()}
 if(el.form?.id==='hoursForm')previewHours()
 if(el.form?.id==='costForm')calcCost()
 if(el.name==='limit'&&el.validity.valid)$('#limitInfo').textContent=`À partir de ${Number(el.value)+1} personnes, Téo invite le client à contacter la salle sans réserver de table.`
 if(el.form?.id==='simForm'){$$('.chip').forEach(it=>it.classList.remove('chosen'));updateSim()}
})
root.addEventListener('submit',e=>{
 e.preventDefault()
 const f=e.target,fd=new FormData(f)
 if(['grantForm','rateForm'].includes(f.id))return desk.save(f)
 if(f.id==='simForm')return P.training&&runSim(f)
 if(!P.owner&&!(f.id==='costForm'&&P.costs))return
 if(f.id==='hoursForm'){
   const s=readHours()
   if(hourError(s)){notice(hourError(s));return}
   const d=fd.get('newday');if(d&&!s.closed.includes(d))s.closed=[...s.closed,d].sort()
   state=s
 }else if(f.id==='rulesForm'){
   for(const k of ['welcome','missed','special','large'])if(!fd.get(k).trim()){notice('Complète les messages de Téo.');return}
   for(const k of ['welcome','missed','special','large'])state[k]=fd.get(k).trim()
   state.limit=Number(fd.get('limit'));state.lookup=fd.has('lookup')
 }else if(f.id==='costForm'){
   for(const k of ['rate','extra','currency'])state[k]=fd.get(k)===''?null:Number(fd.get(k))
   state.orange=fd.get('orange')===''?null:Number(fd.get('orange'))
 }else return
 persist()
 if(f.id==='costForm'){
   const keep=['lengthSec','days','count'].map(k=>[k,fd.get(k)])
   draw();for(const [k,v] of keep)$('#costForm').elements[k].value=v;calcCost()
 }else draw()
 notice(f.id==='costForm'?'Tarifs appliqués à cette session':local?'Préférences enregistrées sur cet appareil':'Réglages appliqués à cette session')
})

$$('[data-ico]').forEach(x=>x.innerHTML=icon(x.dataset.ico))
const timer=setInterval(()=>{
 if(!document.hidden&&!panel.open&&page==='home'&&source==='line'&&!busy&&root.activeElement?.tagName!=='SELECT')refresh(true)
},90000)
signal.addEventListener('abort',()=>{clearInterval(timer);clearTimeout(toastTimer);desk.cancel();all=[];current=null;root.replaceChildren()},{once:true})
if(P.journal)refresh();else draw()
}
