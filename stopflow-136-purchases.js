/* StopFlow • Purchases. Never infer a price date from scan time.
 * Data stays in memory and is scoped to the logged-in user. Only explicit comparison groups can be saved, never a catalogue change.
 */
(function(root){
'use strict'
const sectors={cuisine:'Cuisine',salle:'Salle',nettoyage:'Entretien'}
const end=xs=>xs[xs.length-1],num=x=>x!==null&&x!==''&&Number.isFinite(+x)
const ms=d=>Date.parse(d)/86400000
const valid=d=>/^\d{4}-\d\d-\d\d$/.test(d||'')&&Number.isFinite(ms(d))&&new Date(d).toISOString().slice(0,10)===d
const iso=n=>new Date(n*86400000).toISOString().slice(0,10)
const fold=s=>(s??'').toString().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/œ/g,'oe').replace(/[^a-z0-9]+/g,' ').trim()
const matcher=q=>{const words=fold(q).split(' ');return s=>words.every(t=>s.includes(t))}
const matches=(q,s)=>matcher(q)(s)
const unit=u=>({piece:'pièce',l:'L',kg:'kg'}[u]||u||'unité')
const val=y=>y&&num(y[2])&&y[3]>0?y[2]/y[3]:null
const collator=new Intl.Collator('fr-BE',{numeric:true})
const byName=(a,b)=>collator.compare(a.name,b.name)
function period(day) {
 if(!valid(day))throw Error('PURCHASE_DATE')
 const prev=(+day.slice(0,4)-1)+day.slice(4)
 const prior=valid(prev)?prev:prev.slice(0,8)+'28'
 const start=iso(ms(prior)+1)
 return {start,day,early:iso(ms(start)+29),late:iso(ms(day)-29),vol:iso(ms(start)+1)}
}
function describe(name,fmt,pack){
 const n=fold(name)
 if(/bouteille/i.test(fmt||'')&&pack==='piece')return fmt
 if(pack==='piece'&&/\b(co2|co 2)\b.*\b\d+ kg\b/.test(n))return 'unité de '+n.match(/\d+ kg\b/)[0]
 if(pack==='piece'&&/\b(pastis|whisky|vodka|rhum)\b/.test(n)&&/\d\s*(?:cl|l)\b/.test(n))return 'bouteille'
 if(pack==='piece'&&/\bboite de \d+/.test(n))return n.match(/boite de \d+/)[0].replace('boite','boîte')
 if(pack==='piece'&&/\d\s*x\s*\d+([.,]\d+)?\s*kgs?\b/i.test(name))return 'lot'
 return unit(pack)
}
function symbol(n,u){
 if(u==='fût'||/\bfut\b/.test(n))return 'keg'
 if(/bouteille/.test(u)||/\b(vin|pinot|chateau|brouilly)\b/.test(n))return 'wine'
 if(/\b(co2|azote)\b/.test(n))return 'gas'
 if(/\b(chaudf|eau|spa|chaudfontaine)\b/.test(n))return 'drop'
 if(/\b(boeuf|porc|saindoux|jambonneau|steak|angus)\b/.test(n))return 'meat'
 if(/\b(coca|jus|sprite|pastis|biere|fanta|fuze|fuzetea|tonic)\b/.test(n))return 'bottle'
 return u==='kg'?'food':'box'
}
// Columns are aligned with pilot_purchase_book. Identity = product ID and offer ID, never a bare reference.
function model(data){
 const vendors=data.vendors.map(([id,name,active,scopes,contact,person],i)=>({id,name,active,scopes,contact,person,i,list:[],docs:new Map()}))
 const supplierMap=new Map(vendors.map(v=>[v.id,v]))
 const products=new Map(),refs=new Map()
 const articles=data.rows.map(([pid,orig,dep,un,cat,sid,r,u,q,p,d,b,desc,fmt,h,oid,active,currency,alias,credits],i)=>{
  const vendor=supplierMap.get(sid),supplier=vendor?.name||'Sans fournisseur'
  const co2=/^cd2\s/i.test(orig)&&/^co2\s/i.test(alias||'')
  const name=co2?alias.replace(/^CO2/i,'CO₂'):orig
  const du=describe(name,fmt,u||un),kind=symbol(fold(name),du)
  const key=fold([name,orig,alias,desc,fmt,r,supplier,vendor?.person,cat,du].join(' '))
  const ref=h.find(y=>y[9]),draft=ref?.[8]==='draft'
  const ok=currency==='EUR'&&q>0&&num(p)&&p>=0&&!!u
  const compatible=y=>valid(y[0])&&y[8]==='applied'&&['invoice','delivery'].includes(y[7])&&currency==='EUR'&&y[5]==='HT'&&y[4]===u&&+y[3]===+q&&q>0&&val(y)!==null&&val(y)>=0
  const trend=h.filter(compatible),bill=trend.filter(y=>y[7]==='invoice')
  const vals=new Map(),seen=new Set()
  let amb=false,dup=false
  for(const y of trend){
   if(vals.has(y[0])&&vals.get(y[0])!==val(y))amb=true
   vals.set(y[0],val(y))
   const key=JSON.stringify([y[0],y[7],y[1]||y[10]])
   if(seen.has(key))dup=true
   seen.add(key)
  }
  const stale=valid(d)&&d.slice(0,4)<data.asof.slice(0,4)
  const x={i,pid,orig,dep,un,cat,r,u,q,p,d,b,desc,fmt,h,oid,active,alias,currency,credits,sid,supplier,v:vendor?.i,name,du,kind,key,draft,ok,trend,bill,amb,dup,stale,ref,co2,days:vals.size,live:active&&(!sid||vendor?.active===true)}
  if(x.live&&vendor){
   if(!products.has(pid))products.set(pid,[])
   products.get(pid).push(x)
   vendor.list.push(x)
   if(r){
    const refKey=fold(r)
    if(!refs.has(refKey))refs.set(refKey,new Set())
    refs.get(refKey).add(pid)
   }
   for(const y of h){
    if(y[7]!=='invoice'||y[8]!=='applied'||!valid(y[0]))continue
    if(!vendor.docs.has(y[10]))vendor.docs.set(y[10],{id:y[10],no:y[1],day:y[0],ids:new Set()})
    vendor.docs.get(y[10]).ids.add(i)
   }
  }
  return x
 })
 for(const x of articles){
  x.peers=products.get(x.pid)||[]
  x.shared=x.r&&refs.get(fold(x.r))?.size>1
 }
 for(const v of vendors){
  v.list.sort(byName)
  v.bills=[...v.docs.values()].sort((a,b)=>b.day.localeCompare(a.day))
  const types=new Set(v.list.map(x=>x.kind))
  v.kind=types.has('keg')&&v.list.length<=6?'keg':types.has('wine')&&v.list.length>0&&v.list.every(x=>x.kind==='wine'||x.fmt?.includes('bouteille'))?'wine':types.has('keg')?'beer':'building'
  v.caption=v.kind==='wine'?'Vins en bouteille':v.kind==='keg'?'Fûts':v.person||''
  v.key=fold([v.name,v.person,v.caption].join(' '))
 }
 return {articles,vendors,services:data.services,asof:data.asof}
}
function report(book,day,dep=''){
 const win=period(day),entries=[],docs=new Set()
 let invoiced=0
 for(const x of book.articles){
  if(!x.live||!x.oid||(dep&&dep!==x.dep))continue
  const rows=x.bill.filter(y=>y[0]>=win.start&&y[0]<=day&&val(y)>0)
  if(!rows.length)continue
  invoiced++
  rows.forEach(y=>docs.add(y[10]))
  const first=rows[0],last=end(rows)
  if(!x.r||first[0]>win.early||last[0]<win.late)continue
  if(rows.some(y=>y[0]===first[0]&&val(y)!==val(first)||y[0]===last[0]&&val(y)!==val(last)))continue
  const a=val(first),b=val(last),delta=b-a,pct=delta*100/a
  // Exclude the opening day from volumes. A returned item is not another price observation.
  const counted=rows.filter(y=>y[0]>=win.vol),returns=x.credits.filter(t=>t[0]>=win.vol&&t[0]<=day)
  const unique=new Set(rows.map(y=>JSON.stringify([y[0],y[1]||y[10]]))).size===rows.length
  const sound=unique&&counted.length&&counted.every(y=>num(y[6])&&y[6]>0)&&returns.every(t=>t[5]===x.u&&+t[4]===+x.q&&t[2]>0&&num(t[3]))
  let qty=0,obs=0
  if(sound){
   for(const y of counted){qty+=y[6]*y[3];obs+=y[6]*(y[2]-y[3]*a)}
   for(const t of returns){qty-=t[2]*t[4];obs-=t[2]*(t[3]-t[4]*a)}
  }
  const cost=!!sound&&qty>0
  entries.push({i:x.i,ref:x.r,first,last,a,b,pct,delta,cost,qty:cost?qty:null,obs:cost?obs:null,sim:cost?qty*delta:null,returns})
 }
 entries.sort((a,b)=>b.pct-a.pct||a.ref.localeCompare(b.ref))
 const up=entries.filter(y=>y.pct>0),down=entries.filter(y=>y.pct<0),flat=entries.filter(y=>y.pct===0)
 const top=up.slice(0,20),priced=top.filter(y=>y.cost)
 return {win,invoiced,docs:docs.size,entries,up,down,flat,top,priced,byId:new Map(entries.map(y=>[y.i,y])),
  total:k=>priced.length?priced.reduce((t,y)=>t+y[k],0):null}
}
if(typeof module==='object'&&module.exports){module.exports={model,report,period,fold,matches};return}
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const shapes={
brand:'<path d="M5 5h16M3 12h14M3 19h8" stroke-width="3.3"/>',
box:'<path d="m3 7 9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5"/>',
building:'<path d="M4 21V10m16 0v11M2 21h20M9 21v-7h6v7M4 3h16l2 5c0 3-5 4-5 0 0 4-5 4-5 0 0 4-5 4-5 0 0 4-5 3-5 0z"/>',
chart:'<path d="M4 19v-5m6 5V9m6 10V4M3 21h18"/>',
check:'<rect x="5" y="5" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1" fill="currentColor"/><path d="m8 14 3 3 5-6"/>',
search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
next:'<path d="m9 6 6 6-6 6"/>',prev:'<path d="m15 6-6 6 6 6"/>',arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',back:'<path d="M20 12H4m6-6-6 6 6 6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',
info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/>',
doc:'<path d="M5 2h10l4 4v16H5zM14 2v5h5M8 11h8m-8 4h8m-8 4h4"/>',
up:'<path d="m3 17 6-6 4 4 8-9M14 6h7v7"/>',down:'<path d="m3 7 6 6 4-4 8 9M14 18h7v-7"/>',
ok:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',warn:'<path d="m12 3 10 17H2zM12 9v5m0 2v.6"/>',
wine:'<path d="M4 2h4v6c0 2 2 2 2 5v8H2v-8c0-3 2-3 2-5zM4 5h4M2 14h8m-8 4h8M14 7h7l.5 4a4 4 0 0 1-8 0zM14 11h7m-3.5 4v6m-3 0h6"/>',
keg:'<path d="M6 3H18Q23 12 18 21H6Q1 12 6 3ZM4 8H20M4 16h16M10 3Q8 12 10 21M14 3Q16 12 14 21"/>',
beer:'<path d="M4 8h13v13H4zM17 10h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3M8 11v6m5-6v6M4 8C1 7 2 3 6 4Q9 0 12 4Q18 2 17 8"/>',
leaf:'<path d="M4 17C0 7 10 5 20 3C21 19 13 23 4 17ZM3 21 15 9M9 15h6"/>',
drop:'<path d="M12 2C10 6 4 10 4 14a8 8 0 0 0 16 0C20 10 14 6 12 2ZM8 14q0 3 3 4"/>',
bottle:'<path d="M10 2h4v6c0 2 3 3 3 5v8H7v-8c0-2 3-3 3-5zM10 5h4M7 13h10M7 18h10"/>',
gas:'<path d="M9 6h6a3 3 0 0 1 3 3v12H6V9a3 3 0 0 1 3-3zM10 6V2h4v4M8 2h8M6 12h12M6 17h12"/>',
meat:'<path d="M3 14c0-5 9-13 15-10s3 13-2 15C8 22 3 20 3 14z"/><circle cx="15" cy="9" r="2.4"/><path d="m7 13 3 2"/>',
food:'<path d="M3 12h18a9 9 0 0 1-18 0ZM2 12h20M7 8c0-3 2-3 1-6m4 6c0-3 2-3 1-6m4 6c0-3 2-3 1-5"/>',
bag:'<path d="M5 7h14l2 14H3zM9 10V6a3 3 0 0 1 6 0v4"/>',
time:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'
}
function ico(k,w=20){return `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[k]||shapes.box}</svg>`}
const tile=(k,big=false)=>`<span class="icon ${k} ${big?'big':''}">${ico(k,big?33:23)}</span>`
const prices=new Map()
function euro(n,d=4){
 if(!num(n))return '—'
 if(!prices.has(d))prices.set(d,new Intl.NumberFormat('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:d}))
 return prices.get(d).format(n)+' €'
}
const count=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3}).format
const signed=(v,p=false,d=4)=>(v>.0000001?'+':v<-.0000001?'−':'')+(p?Math.abs(v).toFixed(2).replace('.',',')+' %':euro(Math.abs(v),d))
const dt=d=>valid(d)?d.slice(0,10).split('-').reverse().join('/'):'—',short=d=>dt(d).slice(0,5)
const note=(s,w='')=>`<div class="note ${w}">${ico(w==='warn'?'warn':'info',18)}<div>${s}</div></div>`
const pill=(s,c='',ic='')=>`<span class="pill ${c}">${ic?ico(ic,15):''}${s}</span>`
const kv=(k,v)=>`<div class="kv"><span>${k}</span><b>${v}</b></div>`
const tag=(i,label,on,c='chip')=>`<button data-a="${i}" class="${c} ${on?'on':''}" aria-pressed="${!!on}">${label}</button>`
const btn=(a,t,ic='',c='')=>`<button class="btn ${c}" data-a="${a}">${ic?ico(ic,18):''}${t}</button>`
const seg=(pre,tabs,val)=>`<div class="seg">${tabs.map(([v,t])=>tag(pre+':'+v,t,v==val,'')).join('')}</div>`
const metric=(k,v,sub)=>`<div class="metric"><div class="small">${k}</div><div class="money">${v}</div><small>${sub}</small></div>`
const search=(field,q,txt)=>`<label class="search">${ico('search')}<input type="search" data-in="${field}" aria-label="${txt}" placeholder="${txt}" value="${esc(q)}" autocomplete="off"></label>`
const opt=(k,options,v,label,cl='')=>`<select aria-label="${label}" data-select="${k}" class="${cl}">${options.map(([a,b])=>`<option value="${esc(a)}" ${String(v)===String(a)?'selected':''}>${esc(b)}</option>`).join('')}</select>`
const next=ico('next',18),empty=t=>`<div class="empty"><h3>${t}</h3><p>Essaie une autre recherche ou efface les filtres.</p></div>`
const stat=(k,v,s,extra='',c='')=>`<section class="card stat ${c}"><span class="small">${k}</span><div class="money">${v}</div><small>${s}</small>${extra}</section>`
// Keep only the last authorised result in memory. Never render it before a
// new server read has confirmed the exact data, including the caller's scopes.
const sheetURL='stopflow-136-purchases.css?v=20270102-bureau1'
function preloadSheet(){
 if(!root.document?.head||document.querySelector('link[data-purchase-preload]'))return
 const link=document.createElement('link')
 link.rel='preload';link.as='style';link.href=sheetURL;link.dataset.purchasePreload='1'
 document.head.append(link)
}
function create(env){
 const {op,actor,allowed,read,refresh}=env
 let current=null,pending=null,retry=false,error=false,scope='',screen=null,serial=0,selected=null,last=null
 const key=()=>actor()+'|'+op.dep
 const enabled=()=>['articles','suppliers'].includes(op.tab)&&!op.form&&!!actor()&&actor()===op.actor&&
   allowed('articles.manage')&&(op.tab!=='suppliers'||allowed('suppliers.manage'))
 function reset(forget=false){
  serial++;selected=null;pending=null;current=null;screen?.dispose();screen=null;error=false;retry=false
  if(forget||last?.actor!==actor())last=null
 }
 function classic(failed=false){
  retry=!failed;error=failed
  if(failed)last=null
  return env.restore()
 }
 function prepare(){
  if(!enabled())return false
  if(key()!==scope){reset();scope=key()}
  if(retry||error)return false
  if(!current&&!pending){
   preloadSheet()
   const token=++serial
   const active=()=>token===serial&&scope===key()&&enabled()
   const cached=last?.actor===actor()&&last.book.services.includes(op.dep)&&Date.now()-last.time<180000?last:null
   pending=Promise.resolve().then(()=>active()?read(cached?.stamp||null):null).then(r=>{
    if(!active())return
    const reply=r?.data
    if(r?.error||!reply?.stamp)throw Error('PURCHASE_SNAPSHOT')
    if(reply.unchanged===true){
     if(!cached||reply.stamp!==cached.stamp)throw Error('PURCHASE_STAMP')
     current=cached.book
    }else{
     const data=reply.book
     if(!data?.services?.includes(op.dep)||!Array.isArray(data.rows)||!valid(data.asof))throw Error('PURCHASE_SCOPE')
     current=model(data)
     last={actor:actor(),book:current,stamp:reply.stamp,time:Date.now()}
    }
   }).catch(()=>{if(active())error=true}).finally(()=>{
    if(token!==serial)return
    pending=null
    if(active()){
     if(error)return classic(true)
     refresh()
    }
   })
  }
  return true
 }
 function mount(node){
  screen?.dispose()
  if(!current||!node)return
  try{
   screen=view(node,current,{...env,
    async switchItem(x){
     await env.open(x.dep,'articles')
     if(op.dep===x.dep&&actor()===op.actor&&op.tab==='articles'&&!op.form){
      if(screen&&current)screen.go(x.pid,x.oid)
      else selected={pid:x.pid,oid:x.oid}
     }
    }
   },screen?.S,()=>classic())
   if(selected){const pick=selected;selected=null;screen.go(pick.pid,pick.oid)}
  }catch{queueMicrotask(()=>{if(node.isConnected&&enabled())classic(true)})}
 }
 return {reset,prepare,mount,enabled,useClassic(){retry=true},unmount(){screen?.dispose()},get failed(){return error},get basic(){return retry}}
}
function view(host,book,env,prior,fallback){
 const {op,allowed,actor,action,open}=env,who=actor(),dep=op.dep
 const safe=()=>host.isConnected&&actor()===who&&op.actor===who&&op.dep===dep&&allowed('articles.manage')
 const {articles,vendors:V,asof}=book
 const live=articles.filter(x=>x.live)
 const VS=V.filter(v=>v.active&&v.scopes.length).sort(byName)
 const canVendor=allowed('suppliers.manage')
 const services=book.services.filter(d=>sectors[d])
 const S=prior||{page:'list',view:'all',q:'',cat:'',vend:'',sector:dep,id:-1,v:VS[0]?.i??-1,sq:'',stab:'items',year:'all',contacts:false,vq:'',reviewDep:'',mode:'pct',af:'all',sort:'az',limit:40,focus:-1,check:'draft',svOpen:false,slimit:8,asof,analysisDep:'',scroll:0}
 if(op.tab==='suppliers'&&canVendor){
  if(op.vendorDetail){
   const v=VS.find(x=>x.id===op.vendorDetail)
   if(v){S.v=v.i;S.svOpen=true;S.sq='';S.contacts=false}
  }
  S.page='vendors'
 }else if(S.page==='vendors')S.page='list'
 const rootNode=host.attachShadow({mode:'open'}),$=q=>rootNode.querySelector(q)
 const style=document.createElement('link')
 host.style.minHeight='66px'
 style.rel='stylesheet';style.href=sheetURL
 style.onerror=()=>{if(safe())fallback()}
 rootNode.append(style)
 const area=document.createElement('div')
 area.className='book';area.style.visibility='hidden'
 rootNode.append(area)
 const stats=book.annual||(book.annual=report(book,asof))
 let analysisData=S.asof===asof&&!S.analysisDep?stats:report(book,S.asof,S.analysisDep)
 const selectService=(key,value)=>opt(key,[['','Tous mes services'],...services.map(d=>[d,sectors[d]])],value,'Service')
 const yearStart=asof.slice(0,4)
 const head=(title,body,actions='')=>`<div class="title"><div><h1>${title}</h1><p>${body}</p></div><div class="flow">${actions}</div></div>`
 const actionBtn=(k,l,icon='',cl='')=>btn('op:'+k,l,icon,cl)
 const back=(k,l)=>`<button data-a="${k}" class="back">${ico('back',17)}${l}</button>`
 const reportSeries=()=>S.page==='item'&&S.from==='analysis'?analysisData:stats
 const byOffer=x=>stats.byId.get(x.i)
 function label(y){return (y[7]==='invoice'?'Facture':'Bon de livraison')+(y[8]==='draft'?' · Brouillon':'')}
 const tagPrice=x=>x.ok?euro(x.p/x.q):'—'
 const basis=x=>!x.ok?'Prix à renseigner':(x.b==='HT'?'HTVA':x.b==='TTC'?'TVAC':'Base à vérifier')+' / '+esc(x.du)
 const rowName=(x,t,m='')=>`<span class="flex">${tile(x.kind)}<span class="catgroup"><b>${esc(x.name)}</b><small>${t}</small>${m?'<small class="onlyPhone">'+m+'</small>':''}</span></span>`
 function badge(x){
  const y=byOffer(x)
  if(!x.active)return pill('Retiré','warn')
  if(!x.sid)return pill('Sans offre','warn')
  if(x.draft)return pill('Bon provisoire','warn','time')
  if(!x.ok)return pill('Prix manquant','warn')
  if(!x.b||x.amb||x.dup)return pill('À vérifier','warn')
  if(x.stale)return pill('Prix ancien','warn','time')
  if(!y)return pill(x.days===1?'Un seul relevé':'Non comparable')
  return y.pct===0?pill('Stable'):pill(signed(y.pct,true),y.pct>0?'up':'down',y.pct>0?'up':'down')
 }
 const filters=[
  ['all','Actifs',x=>x.live],['annual','Sur un an',x=>!!byOffer(x)],['draft','Bons provisoires',x=>x.live&&x.draft],
  ['old','Avant '+yearStart,x=>x.live&&x.stale],['missing','Sans prix',x=>x.live&&x.sid&&!x.ok],
  ['orphan','Sans offre',x=>x.live&&!x.sid],['retired','Retirés',x=>!x.active]
 ]
 const units=[...new Set(articles.map(x=>x.du))].sort()
 const suppliers=V.filter(v=>v.active&&v.list.length).sort(byName)
 const alphabetical=book.sorted||(book.sorted=articles.slice().sort(byName))
 function selection(){
  const match=matcher(S.q)
  const base=alphabetical.filter(x=>(!S.sector||x.dep===S.sector)&&(S.vend===''||x.v===+S.vend)&&(!S.cat||x.du===S.cat)&&match(x.key))
  const found=base.filter(filters.find(f=>f[0]===S.view)[2])
  const compared=!!S.cat&&['price','high'].includes(S.sort)
  const date=x=>valid(x.d)?x.d:''
  if(S.sort!=='az')found.sort((a,b)=>{
   if(S.sort==='date'||S.sort==='oldest')return (!date(a))-(!date(b))||date(a).localeCompare(date(b))*(S.sort==='date'?-1:1)||byName(a,b)
   if(compared){
    const value=x=>x.ok&&x.b==='HT'&&!x.draft?x.p/x.q:null
    return (value(a)==null)-(value(b)==null)||(value(a)!=null&&value(b)!=null?(value(a)-value(b))*(S.sort==='price'?1:-1):0)||byName(a,b)
   }
   return byName(a,b)
  })
  return {base,found,compared}
 }
 function catalogue(){
  const {base,found,compared}=selection()
  const scope=live.filter(x=>!S.sector||x.dep===S.sector)
  const intro=count(new Set(scope.map(x=>x.pid)).size)+' articles actifs · '+count(scope.filter(x=>x.sid).length)+' offres · '+count(new Set(scope.map(x=>x.sid).filter(Boolean)).size)+' fournisseurs'
  const rows=found.slice(0,S.limit).map(x=>`<button class="row catalog" data-a="item:${x.i}">
   ${rowName(x,'Réf. '+esc(x.r||'—')+' · '+esc(sectors[x.dep]),esc(x.supplier)+' · '+dt(x.d))}
   <span>${esc(x.supplier)}</span><span class="num"><b class="value">${tagPrice(x)}</b><small>${basis(x)}</small><span class="onlyMobile">${badge(x)}</span></span>
   <span class="num">${dt(x.d)}<small>${x.ref?label(x.ref):x.ok?'Fiche':'Aucune pièce'}</small></span><span class="num extra">${badge(x)}</span><span class="sf143-pack num">${x.sid&&x.q>0?count(x.q)+' '+esc(unit(x.u)):'—'}<small>${x.ok&&x.q>0&&+x.q!==1?euro(x.p)+' '+(x.b==='HT'?'HTVA':x.b==='TTC'?'TVAC':''):''}</small></span>${next}</button>`).join('')
  return head('Catalogue des articles',intro,btn('nav:analysis','Analyser les prix','chart','primary')+actionBtn('new-product','+ Article · '+sectors[dep]))+
  `<div class="filters">${search('q',S.q,'Article, référence ou fournisseur')+selectService('sector',S.sector)+opt('vend',[['','Tous les fournisseurs'],...suppliers.map(v=>[v.i,v.name])],S.vend,'Fournisseur')+
   opt('cat',[['','Toutes unités'],...units.map(u=>[u,u])],S.cat,'Unité')+opt('sort',[['az','Nom A–Z'],['date','Prix récents'],['oldest','Prix anciens'],...(S.cat?[['price','Prix HTVA ↑'],['high','Prix HTVA ↓']]:[])],S.sort,'Trier','mini')}</div>
  <div class="line pagehead"><div class="tags">${filters.map(([k,t,f])=>tag('filter:'+k,t+'<b>'+count(base.filter(f).length)+'</b>',k===S.view)).join('')}</div>
  ${S.q||S.vend!==''||S.cat||S.view!=='all'||S.sector!==dep?'<button class="link" data-a="reset">Effacer les filtres</button>':''}</div>
  <section class="card"><div class="row head catalog"><span>Article et référence</span><span>Fournisseur</span><span class="num">Prix de la fiche</span><span class="num">Date de la pièce</span><span class="num extra">Sur un an</span><span class="sf143-pack num">Colis</span><span></span></div>
  ${rows||empty('Aucun article trouvé')}<div class="line bottom"><small>${count(found.length)} lignes · ${compared?'Prix HTVA de la même unité, brouillons en fin de liste.':'Une ligne par offre ou article sans offre. Choisir une unité pour trier les prix.'}</small>${found.length>S.limit?btn('more','Afficher la suite','next'):''}</div></section>
  <div class="space">${actionBtn('legacy-articles','Catalogue historique')}</div>`
 }

function values(x){return x.trend.filter(y=>S.year=='all'||y[0].startsWith(S.year)).filter(y=>y[3]>0&&y[2]!=null&&y[4]==x.u&&y[3]==x.q)}

function dateseries(x,rows){
 const n=rows.length;if(n<2||x.amb)return ''
 const first=rows[0],last=end(rows),start=ms(first[0]),stop=ms(last[0]),vv=rows.map(val),lo=Math.min(...vv),hi=Math.max(...vv),stable=lo.toFixed(2)===hi.toFixed(2)
 if(stop===start)return note('Une seule date de document. Les lignes restent visibles séparément.')
 const focus=S.focus<0||S.focus>=n?n-1:S.focus,sel=rows[focus]
 if(stop-start>520){
 let years=[...new Set(rows.map(y=>y[0].slice(0,4)))],periods=years.map(y=>rows.filter(z=>z[0].startsWith(y)))
 return `<div class="plottitle"><h3>Achats par année</h3>${pill('Historique discontinu','warn')}</div>${periods.map((group,i)=>{
 let g0=group[0],g1=end(group),prev=i>0?end(periods[i-1]):null
 return `${prev&&ms(g0[0])-ms(prev[0])>60?'<div style="padding:10px 0">'+note('Aucun relevé entre le '+dt(prev[0])+' et le '+dt(g0[0])+'. La variation intermédiaire reste inconnue.','warn')+'</div>':''}<button class="line full" data-a="year:${years[i]}" style="padding:14px 0;border-top:1px solid var(--line)"><span><b>${years[i]} · ${group.length} relevé${group.length>1?'s':''}</b><small>${group.length>1?'Du '+short(g0[0])+' au '+short(g1[0]):dt(g0[0])}</small></span><span class="num"><b>${val(g0)==val(g1)?euro(val(g1)):euro(val(g0))+' → '+euro(val(g1))}</b><small class="link">Voir l’année ›</small></span></button>`}).join('')}`
 }
 return `<div class="plottitle"><h3>Prix HTVA par ${esc(x.du)}</h3><span class="small">${n} relevés validés</span></div><div class="plot" id="plot"></div>
 <div class="point"><button data-a="point:${focus-1}" aria-label="Précédent" ${focus===0?'disabled':''}>${ico('prev',18)}</button><div class="middle" aria-live="polite"><b>${dt(sel[0])}</b> <span class="noPhone"> &nbsp;·&nbsp; </span><span style="display:inline-block">N° ${esc(sel[1])}</span></div><b class="right">${euro(val(sel))} HTVA</b><button data-a="point:${focus+1}" aria-label="Suivant" ${focus==n-1?'disabled':''}>${ico('next',18)}</button></div><small style="margin-top:11px">Dates des factures et bons à l’échelle. Au-delà de 60 jours sans relevé, le trait s’interrompt.</small>`
}
function draw(){
 const area=$('#plot')
 if(!area)return
 const x=articles[S.id],r=values(x),n=r.length,sel=S.focus<0||S.focus>=n?n-1:S.focus
 const start=ms(r[0][0]),stop=ms(end(r)[0]),span=stop-start,vs=r.map(val),lo=Math.min(...vs),hi=Math.max(...vs)
 if(area.clientWidth<100)return
 let W=Math.floor(area.clientWidth),narrow=W<510,H=narrow?207:225,L=hi>=100?64:53,R=W-24,U=42,B=H-40
 const half=Math.max((hi-lo)*.76,hi*.006,.0003),mid=(hi+lo)/2,step=Math.pow(10,Math.floor(Math.log10(half))),inc=[1,1.25,1.5,2,2.5,3,4,5,7.5,10].find(i=>i*step>=half)*step
 const center=Math.round(mid/(inc/2))*inc/2,lower=Math.max(0,center-inc),upper=lower+2*inc
 const X=d=>L+(R-L)*(d-start)/span,Y=p=>B-(B-U)*(p-lower)/(upper-lower)
 const line=(a,b,c,d,co='#dce5f2',w=1,attr='')=>`<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${co}" stroke-width="${w}" ${attr}/>`
 const text=(x,y,s,anchor='middle',cl='')=>`<text x="${x}" y="${y}" class="${cl}" text-anchor="${anchor}">${esc(s)}</text>`
 let svg=`<svg role="img" aria-label="Relevés HTVA par date de facture ou de bon. Le détail figure sous le graphique." viewBox="0 0 ${W} ${H}" height="${H}">`
 
 const tickValues=[lower,lower+inc,upper]
 tickValues.forEach(p=>{svg+=line(L-2,Y(p),R+5,Y(p))+text(0,Y(p)+4,p.toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:4}),'start')})
 const xr=r.map(y=>X(ms(y[0]))),yr=vs.map(Y)
 const used=[0,n-1]
 const gap=narrow?66:76
 for(let i=1;i<n-1;i++){if(used.every(j=>Math.abs(xr[i]-xr[j])>=gap))used.push(i)}
 for(let j of used){let t=r[j][0],yrLabel=r[0][0].slice(0,4)!=end(r)[0].slice(0,4);svg+=text(yrLabel?Math.min(xr[j],W-27):xr[j],B+25,yrLabel?short(t)+'/'+t.slice(2,4):short(t),'middle')}
 for(let i=1;i<n;i++)if(ms(r[i][0])-ms(r[i-1][0])<=60&&r[i][0]!=r[i-1][0])svg+=line(xr[i-1],yr[i-1],xr[i],yr[i],'#225ad7',2.4)
 svg+=line(xr[sel],yr[sel],xr[sel],B,'#7ca4e5',1,'stroke-dasharray="4 4"')
 for(let i=0;i<n;i++){let xx=xr[i],yy=yr[i];if(i===sel)continue
 svg+=`<circle data-a="point:${i}" cx="${xx}" cy="${yy}" r="5.3" stroke="#1b53ca" stroke-width="2.5" fill="#fff"><title>${dt(r[i][0])} · ${euro(vs[i])}</title></circle>`}
 const xx=xr[sel],yy=yr[sel],tag=euro(vs[sel]),w=Math.max(78,tag.length*8.5+17),labelX=Math.max(L+w/2-9,Math.min(xx,W-w/2-3))
 svg+=`<circle cx="${xx}" cy="${yy}" r="12" fill="#d0e0ff"/><circle cx="${xx}" cy="${yy}" r="6.8" fill="#134bd2" stroke="white" stroke-width="2"/><rect x="${labelX-w/2}" y="${yy-42}" rx="7" width="${w}" height="27" fill="#134bd2"/>`+text(labelX,yy-24,tag,'middle','hiTag')
 if(sel!==0&&Math.abs(labelX-xr[0])>99&&vs[0]!==vs[sel])svg+=text(xr[0]-5,yr[0]-14,euro(vs[0]),'start','priceTag')
 xr.forEach((v,i)=>{svg+=`<circle data-a="point:${i}" cx="${v}" cy="${yr[i]}" r="11" fill="transparent"><title>${dt(r[i][0])} · ${euro(vs[i])}</title></circle>`})
 area.innerHTML=svg+'</svg>'
}
function recap(x,rows){
 if(x.amb)return note('Plusieurs prix à la même date. Contrôler les pièces avant de retenir une variation.','warn')
 if(!rows.length)return note('Aucun prix HTVA comparable pour cette unité. Consulte les pièces et le prix de la fiche.','warn')
 let f=rows[0],l=end(rows),p0=val(f),p1=val(l),dif=p1-p0,pc=p0?dif/p0*100:0
 const stable=Math.min(...rows.map(val)).toFixed(2)===Math.max(...rows.map(val)).toFixed(2)
 if(rows.length==1)return `<div class="space"><div class="small">Prix du document du ${dt(l[0])}</div><div class="money">${euro(p1)} <em>HTVA / ${esc(x.du)}</em></div>${note('Un seul achat sur cette période. Il faudra une autre date pour mesurer l’évolution.')}</div>`
 if(p0===0||l[0]===f[0])return note('Pas de taux calculable. Les lignes disponibles sont indiquées ci-dessous.')
 let status=stable?'Stable':signed(pc,true),mini=stable?(dif===0?'Même prix':'Au centime · '+signed(dif)):signed(dif)+' / '+x.du
 if(stable&&ms(l[0])-ms(f[0])>520){status=signed(dif);mini='Même arrondi au centime'}
 return `<div class="metrics">${metric('Dernier prix',euro(p1),dt(l[0]))+metric('Premier prix',euro(p0),dt(f[0]))+metric('Écart sur la période','<span class="'+(stable?'blue':dif>0?'red':dif<0?'green':'')+'">'+status+'</span>',esc(mini))}</div>${dateseries(x,rows)}`
}
function candidates(x){
 if(x.sid||!x.live)return ''
 const name=fold(x.orig).split(' ').filter(t=>t.length>=3).join(' ')
 if(!name)return ''
 const found=live.filter(y=>y.sid&&y.dep===x.dep&&matches(name,fold(y.name)))
 return '<section class="card pad starred"><h2>Offres à examiner</h2><p class="muted">Unité de la fiche · '+esc(x.un||'à renseigner')+'</p>'+
 (found.length?note('Noms proches dans le même service. Vérifier la marque et le conditionnement avant tout rapprochement.','warn')+
 found.slice(0,6).map(y=>'<button class="choice" data-a="candidate:'+y.i+'"><span class="catgroup"><b>'+esc(y.name)+'</b><small>'+esc(y.supplier)+' · '+esc(y.r||'—')+'</small></span><span class="num"><b>'+tagPrice(y)+'</b><small>'+basis(y)+'</small></span>'+next+'</button>').join(''):
 note('Aucune désignation proche dans ce service. Vérifier la référence sur la facture.'))+'</section>'
}
function history(x,rows){
 const shown=x.h.map((d,i)=>[d,i]).filter(([d])=>S.year==='all'||d[0]?.startsWith(S.year)).reverse()
 const pt=rows[S.focus<0?rows.length-1:S.focus]
 return `<section class="card"><div class="cardTop"><div><h2>Factures et bons de livraison</h2><p>${shown.length} relevé${shown.length===1?'':'s'} · Du plus récent au plus ancien</p></div></div><div class="head row history"><span>Date</span><span>N° de pièce</span><span class="num">Quantité</span><span class="num">Prix / unité</span><span></span></div>${shown.map(([y,i])=>`<button class="row history ${pt===y?'sel':''}" data-a="source:${i}"><span><b>${dt(y[0])}</b><small>${label(y)}</small></span><span>${esc(y[1]||'—')}</span><span class="num">${num(y[6])?count(y[6]):'—'}</span><span class="num"><b>${x.currency==='EUR'?euro(val(y)):'—'}</b><small>${y[5]==='HT'?'HTVA':y[5]==='TTC'?'TVAC':'Base à vérifier'}</small></span>${next}</button>`).join('')||'<p class="pad">Aucune pièce datée accessible sur cette période.</p>'}
 ${x.oid&&x.dep===dep?'<div class="bottom">'+btn('original','Scans, justificatifs et contrôles','doc')+'</div>':''}</section>`
}
function costCard(x){
 const t=reportSeries().byId.get(x.i),win=reportSeries().win
 if(!t||S.year!=='all')return ''
 if(!t.cost)return `<section class="card pad">${note('Volumes à vérifier avant de calculer le surcoût.','warn')}</section>`
 const title=t.obs<0?'Économie observée':'Surcoût observé'
 const quantity=count(t.qty)+' '+esc(x.du)+(t.qty>1&&['caisse','bouteille','fût','sac','pièce','lot','bac','boîte'].includes(x.du)?'s':'')
 return `<section class="card impact"><div class="kicker">Achats HTVA · ${dt(win.vol)} – ${dt(win.day)}</div><h2>${title}</h2><div class="lift">${euro(Math.abs(t.obs),2)}</div><small>Écart avec le premier tarif de ${euro(t.a)} du ${dt(t.first[0])}</small><div class="divider"></div>
 ${kv('Quantité nette',quantity)+kv('Écart par '+esc(x.du),signed(t.delta))}
 ${t.returns.length?'<button class="link" data-a="credits">Retours déduits · '+t.returns.length+' ›</button>':''}
 <div class="divider"></div><div class="kicker">Au dernier tarif</div><div class="lift" style="font-size:27px">${signed(t.sim,false,2)}</div><small>Écart simulé pour le même volume</small></section>`
}
function item(){
 const x=articles[S.id],rows=values(x),years=[...new Set(x.h.filter(y=>valid(y[0])).map(y=>y[0].slice(0,4)))].sort().reverse()
 const confirmed=end(x.bill),current=x.dep===dep
 const supplier=V[x.v],canSee=canVendor&&supplier?.scopes.length
 const warn=[]
 if(x.fmt&&/bouteille/i.test(x.fmt)&&!/[0-9]\s*(?:cl|ml|l)\b/i.test(x.orig))warn.push('Format à confirmer sur la pièce · '+esc(x.fmt)+'.')
 if(x.draft)warn.push('Le prix de la fiche vient d’un brouillon. '+(confirmed?'Dernier prix facturé le '+dt(confirmed[0])+' · '+euro(val(confirmed))+' HTVA par '+esc(x.du)+'.':'Aucun prix facturé comparable accessible.'))
 if(x.stale)warn.push('Prix antérieur à '+yearStart+'. Reconfirmer le tarif avant commande.')
 if(!x.b&&x.p!=null)warn.push('Base HTVA ou TVAC à vérifier.')
 if(x.dup&&!x.amb)warn.push('Plusieurs lignes au même prix sur un document. Vérifier les quantités avant de les additionner.')
 if(x.shared)warn.push('Cette référence est utilisée pour des produits distincts. Vérifier le fournisseur et le format.')
 const backname={compare:'Comparer',analysis:'Analyse',vendors:'Fournisseurs',review:'À vérifier',list:'Articles'}[S.from]||'Articles'
 const peers=x.peers.filter(p=>p.oid!==x.oid)
 const more=peers.map(p=>`<button class="choice" data-a="peer:${p.i}"><span class="catgroup"><b>${esc(p.supplier)}</b><small>${esc(p.r)} · ${dt(p.d)}${p.draft?' · Provisoire':''}</small></span><span class="num"><b>${tagPrice(p)}</b><small>${basis(p)}</small></span>${next}</button>`).join('')
 const tip=rows.length&&val(rows[0])!==val(end(rows))?rows.find(y=>val(y)===val(end(rows))):null
 return back('return',backname)+head(esc(x.name),esc(x.supplier)+' · Réf. '+esc(x.r||'—')+' · '+esc(sectors[x.dep])+(x.cat?' · '+esc(x.cat):''),(canSee?btn('vendor:'+x.v,'Voir le fournisseur','building'):'')+
  (current?actionBtn('edit-product','Modifier la fiche'):btn('switch','Gérer · '+sectors[x.dep])))+
  `${warn.length?'<div class="pagehead">'+note(warn.join(' '),'warn')+'</div>':''}
  <div class="grid"><div class="col"><section class="card pad"><div class="line"><h2>Évolution du prix d’achat</h2>${years.length>1?opt('year',[['all','Tout l’historique'],...years.map(y=>[y,y])],S.year,'Période','mini'):pill(years[0]||'Sans date','blue')}</div>${recap(x,rows)}</section>
  ${history(x,rows)}</div><aside>${costCard(x)}
  <section class="card pad"><h2>Repères</h2>${tip&&!x.amb?'<div class="space">'+note('Ce dernier tarif apparaît pour la première fois sur la période le <b>'+dt(tip[0])+'</b>.','blue')+'</div>':''}
  <div class="divider"></div><small>Libellé de la fiche</small><b>${esc(x.orig)}</b>
  ${x.desc&&x.desc.trim()!==x.orig.trim()?'<small class="space">Désignation de la pièce</small><b>'+esc(x.desc)+'</b>':''}
  ${x.alias&&x.alias.trim()!==x.orig.trim()&&x.alias!==x.desc?'<small class="space">Libellé de la facture</small><b>'+esc(x.alias)+'</b>':''}
  ${kv('Prix de la fiche',tagPrice(x))+kv('Unité',basis(x))+(x.q>1&&x.ok?kv('Prix du colis',euro(x.p)+' / '+count(x.q)+' '+esc(unit(x.u))):'')+kv('Date de la pièce',dt(x.d))}
  <div class="divider"></div>${btn('nav:analysis','Comparer les prix','chart','full')}</section>
  ${more?'<section class="card"><div class="cardTop"><h2>Autres offres du produit</h2></div>'+more+'<p class="bottom small">Reconfirmer les dates, les volumes et les conditions avant de choisir.</p></section>':''}
  ${candidates(x)}
  ${current?'<section class="card pad"><h2>Gestion de la fiche</h2><div class="tags space">'+(x.oid?actionBtn('edit-offer','Modifier l’offre'):'')+actionBtn('new-offer','Ajouter une offre')+btn('original','Offres et équivalences')+actionBtn(x.active?'archive_product':'restore_product',x.active?'Retirer du catalogue':'Restaurer la fiche')+'</div></section>':''}
  </aside></div>`
}
function source(i){
 const x=articles[S.id],y=x.h[i],canOpen=y[10]&&x.dep===dep&&(allowed('inventory.use')||allowed('orders.manage'))
 popup('Détail du relevé',`<p>${esc(x.supplier)} · ${esc(x.name)}</p>${kv(label(y),esc(y[1]||'—'))+kv('Date de la pièce',dt(y[0]))+kv('Référence',esc(x.r||'—'))+kv('Quantité enregistrée',num(y[6])?count(y[6]):'—')+kv('Prix du colis',x.currency==='EUR'?euro(y[2],6)+' / '+count(y[3])+' '+esc(unit(y[4])):'Devise à vérifier')+kv('Prix par '+esc(y[4]===x.u?x.du:unit(y[4])),x.currency==='EUR'?euro(val(y),6):'—')+kv('Base',y[5]==='HT'?'HTVA':y[5]==='TTC'?'TVAC':'À vérifier')}
 <div class="space">${canOpen?btn('doc:'+i,'Ouvrir la réception','doc','primary'):x.dep!==dep?btn('switch','Ouvrir dans le service · '+sectors[x.dep]):note('Accès à l’original selon les droits du service.')}</div>`)
}
function directory(){
 const filtered=VS.filter(v=>matches(S.sq,v.key)&&(!S.contacts||!v.contact))
 if(filtered.length&&!filtered.some(v=>v.i===S.v)){S.v=filtered[0].i;S.stab='items';S.slimit=8}
 const t=V[S.v]
 const actions=actionBtn('new-supplier','+ Fournisseur · '+sectors[dep],'','primary')+actionBtn('legacy-suppliers','Conditions de livraison')
 const title=head('Fournisseurs',VS.length+' fiches actives · '+VS.reduce((s,v)=>s+v.bills.length,0)+' factures avec prix · Services autorisés',actions)
 const pick=`<section class="card ${S.svOpen?'hid':''}"><div class="pick">${search('sq',S.sq,'Rechercher un fournisseur')}<div class="tags space">${tag('contacts','Contacts à compléter · '+VS.filter(v=>v.contact===false).length,S.contacts)}</div></div>
  <div class="directory">${filtered.map(v=>`<button class="choice ${v.i===S.v?'current':''}" data-a="vendor:${v.i}">${tile(v.kind)}<span class="catgroup"><b>${esc(v.name)}</b><small>${v.caption?esc(v.caption)+' · ':''}${v.list.length} offre${v.list.length===1?'':'s'}</small></span>${next}</button>`).join('')||empty('Aucun fournisseur trouvé')}</div></section>`
 if(!filtered.length)return title+pick
 const scope=t.scopes.includes(dep)
 const count=t.bills.length,first=t.bills[0]
 const labels=[['items','Articles'],['docs','Factures'],['info','Coordonnées']]
 let rows='',more=0
 if(S.stab==='items'){
  const match=matcher(S.vq),list=t.list.filter(x=>match(x.key))
  more=list.length
  rows=`<div class="pick">${search('vq',S.vq,'Rechercher parmi les articles')}</div><div class="row head subrow"><span>Article</span><span class="num">Prix de la fiche</span><span class="num subdate">Date</span><span></span></div>${list.slice(0,S.slimit).map(x=>`<button class="row subrow" data-a="item:${x.i}"><span class="catgroup"><b>${esc(x.name)}</b><small>${esc(x.r||'—')}${x.draft?' · Bon provisoire':x.amb?' · Prix à contrôler':x.stale?' · Prix ancien':''}</small><small class="onlyMobile">${dt(x.d)}</small></span><span class="num"><b>${tagPrice(x)}</b><small>${basis(x)}</small></span><span class="num subdate">${dt(x.d)}</span>${next}</button>`).join('')||empty('Aucun article trouvé')}`
 }else if(S.stab==='docs'){
  more=count
  rows=`<div class="row head subrow"><span>Facture</span><span class="num">Références</span><span class="num subdate">Date</span><span></span></div>${t.bills.slice(0,S.slimit).map((v,j)=>`<button class="row subrow" data-a="bill:${j}"><span><b>${esc(v.no||'Sans numéro')}</b><small>Facture · ${dt(v.day)}</small></span><span class="num">${v.ids.size} réf.</span><span class="num subdate">${dt(v.day)}</span>${next}</button>`).join('')||'<p class="pad">Aucune facture accessible avec un article référencé.</p>'}`
 }else{
  rows='<div class="pad">'+(scope?'<div data-contact-card>Lecture des coordonnées…</div><div class="tags space">'+actionBtn('edit-supplier','Nom et départements')+actionBtn('legacy-suppliers','Livraisons et commandes')+'</div>':btn('switchVendor','Gérer la fiche · '+sectors[t.scopes[0]]))+'</div>'
 }
 const old=t.list.filter(x=>x.stale).length,tmp=t.list.filter(x=>x.draft).length,missing=t.list.filter(x=>!x.ok).length
 const half=t.list.some(x=>x.du==='demi-bouteille')
 const noteText=[half?'Les bouteilles et demi-bouteilles sont distinctes. Un prix identique ne suffit pas pour rapprocher deux vins.':'',old?old+' prix avant '+yearStart:'',tmp?tmp+' prix provisoire'+(tmp>1?'s':''):'',missing?missing+' prix à renseigner':'',!t.contact?'Contact à renseigner':''].filter(Boolean).join(' · ')
 const detail=`<div class="detail ${S.svOpen?'':'hid'}"><div class="onlyPhone">${back('vendorList','Tous les fournisseurs')}</div><section class="card"><div class="pad" style="padding-bottom:0"><div class="line"><div class="flex">${tile(t.kind,true)}<div><h2>${esc(t.name)}</h2><p class="muted">${esc(t.caption||t.scopes.map(d=>sectors[d]).join(' · '))}</p></div></div>${btn('tolist:'+t.i,'Voir les articles','box','primary')}</div>
  <div class="metrics">${metric('Offres actives',t.list.length,'Services autorisés')+metric('Factures',count,first?'Depuis le '+dt(end(t.bills).day):'Aucune facture')+metric('Dernière facture',first?dt(first.day):'—',first?'N° '+esc(first.no||'—'):'')}</div>
  ${noteText?note(noteText,old||tmp||missing?'warn':'blue'):''}</div>
  <div class="supTabs">${labels.map(([k,t])=>tag('stab:'+k,t,S.stab===k,'')).join('')}</div>${rows}${more>S.slimit?'<div class="line bottom"><small>'+S.slimit+' sur '+more+'</small>'+btn('supmore','Afficher la suite','next')+'</div>':''}</section></div>`
 return title+'<div class="grid dir">'+pick+detail+'</div>'
}
function analysis(){
 const R=analysisData,impact=S.mode!=='pct',obs=S.mode==='obs',idx=obs?'obs':'sim'
 const dist=S.af==='all'?R.entries:R[S.af]
 const data=impact?R.priced.slice().sort((a,b)=>b[idx]-a[idx]):S.af==='down'?dist.slice().reverse():dist
 const limit=Math.max(...data.map(t=>Math.abs(impact?t[idx]:t.pct)))||1
 const rows=data.map((t,i)=>{
  const x=articles[t.i],v=t.pct,bar=impact?t[idx]:v
  const change=pill(signed(v,true),v>0?'up':v<0?'down':'', v>0?'up':v<0?'down':'')
  return `<button class="row rank" data-a="item:${x.i}"><span class="rankno">${i+1}</span>${rowName(x,esc(x.supplier)+' · '+esc(x.du),euro(t.a)+' → '+euro(t.b))}<span class="num"><b>${euro(t.a)}</b><small>${dt(t.first[0])}</small></span><span class="num"><b>${euro(t.b)}</b><small>${dt(t.last[0])}</small></span><span class="num">${impact?count(t.qty):'<b>'+signed(t.delta)+'</b>'}</span><span class="num">${impact?'<b>'+euro(t[idx],2)+'</b>':change}<div class="bar"><i class="${impact?'':v>0?'up':v<0?'down':''}" style="width:${Math.abs(bar)*100/limit}%"></i></div></span>${next}</button>`
 }).join('')
 const n=R.priced.length,den=R.top.length,sel=n<den?n+' sur '+den+' hausses chiffrées':den?den+' plus fortes hausses en %':'Aucune hausse comparable'
 const title=head('Analyse des achats','Du '+dt(R.win.start)+' au '+dt(R.win.day)+' · '+R.docs+' factures HTVA',btn('method','Méthode de calcul','info'))
 return title+`<div class="flow pagehead">${selectService('analysisDep',S.analysisDep)} <label class="asof">Fin de période <input type="date" aria-label="Fin de période" value="${S.asof}" data-select="asof" min="2000-01-01" max="${asof}"></label>${S.asof!==asof?btn('today','Aujourd’hui'):''}</div>
 <div class="columns">${stat('Comparaison sur un an',count(R.entries.length)+' <em>sur '+count(R.invoiced)+' offres</em>',R.up.length+' hausses · '+R.flat.length+' stables · '+R.down.length+' baisses','<div class="ratio"><i style="flex:'+R.up.length+'"></i><i style="flex:'+R.flat.length+'"></i><i style="flex:'+R.down.length+'"></i></div>')+stat('Surcoût observé',euro(R.total('obs'),2),sel,'','bluecard')+stat('Simulation à volume constant',euro(R.total('sim'),2),'Même sélection aux derniers tarifs')}</div>
 <section class="card panelGap"><div class="cardTop"><div><h2>${impact?'Impact des hausses':'Évolution des prix'}</h2><p>${impact?(obs?'Écart calculé sur les achats enregistrés.':'Quantités nettes au dernier tarif.'):'Même fournisseur, même offre, même format.'}</p></div>${seg('mode',[['pct','Variation %'],['obs','Surcoût €'],['sim','Simulation €']],S.mode)}</div>
 ${!impact?'<div class="tags" style="padding:0 22px 17px">'+[['all','Toutes · '+R.entries.length],['up','Hausses · '+R.up.length],['flat','Stables · '+R.flat.length],['down','Baisses · '+R.down.length]].map(([k,l])=>tag('af:'+k,l,S.af===k)).join('')+'</div>':'<div style="padding:0 22px 16px">'+note('Périmètre limité aux 20 plus fortes hausses en %. Les montants observés et simulés ne s’additionnent pas. Seuls les retours identifiés sont déduits.','blue')+'</div>'}
 <div class="row head rank"><span>N°</span><span>Article</span><span class="num">Départ</span><span class="num">Fin</span><span class="num">${impact?'Quantité':'Écart / unité'}</span><span class="num">${impact?(obs?'Surcoût':'Simulation'):'Variation'}</span><span></span></div>${rows||'<p class="pad">Aucune référence comparable pour cette sélection. Vérifier la période ou le service.</p>'}</section>`
}
const issues=[
 ['draft','Bons provisoires',x=>x.draft,'Rapprocher le bon de la facture','Contrôler la base HTVA ou TVAC. Le dernier prix facturé reste visible sur la fiche.'],
 ['missing','Sans prix',x=>x.sid&&!x.ok,'Compléter avec une pièce','Un montant manquant ne correspond pas à un produit gratuit.'],
 ['orphan','Sans offre',x=>!x.sid,'Trouver une offre fournisseur','Vérifier la référence et le conditionnement avant de lier une offre.'],
 ['old','Avant '+yearStart,x=>x.stale,'Reconfirmer le tarif avant commande','Ces prix sont antérieurs à l’année en cours. Les documents restent dans l’historique.'],
 ['same','Plusieurs prix',x=>x.amb,'Comparer les lignes et les pesées','Plusieurs prix le même jour. Les lignes restent accessibles séparément.'],
 ['repeat','Lignes au même prix',x=>x.dup&&!x.amb,'Contrôler les quantités','Plusieurs lignes sur la même pièce au même tarif peuvent correspondre à des pesées distinctes. Elles sont conservées.'],
 ['multi','Plusieurs fournisseurs',x=>x.peers.length>1,'Comparer les offres du même article','Comparer les dates, les unités et les frais de livraison. Chaque offre reste indépendante.'],
 ['shared','Référence partagée',x=>x.shared,'Contrôler le fournisseur','Un code peut désigner des produits très différents chez deux fournisseurs. Aucune fusion automatique.'],
 ['format','Unité à préciser',x=>x.u==='unité facturée','Identifier le conditionnement','Ne pas convertir un colis en pièces ou en kilos sans indication du fournisseur.'],
 ['cat','Sans catégorie',x=>!x.cat,'Préciser la catégorie','Une ligne par offre, y compris les articles sans fournisseur.'],
 ['label','Libellés',x=>x.co2,'Vérifier le libellé de la fiche','La recherche accepte les deux désignations. Le texte de la pièce reste disponible.']
]
function review(){
 const selected=issues.find(z=>z[0]===S.check)
 const data=live.filter(x=>!S.reviewDep||x.dep===S.reviewDep)
 const items=data.filter(selected[2]).sort(byName)
 return head('À vérifier','Les contrôles peuvent se recouper. Aucune modification automatique.',selectService('reviewDep',S.reviewDep)+(canVendor?btn('nocontact','Contacts à compléter · '+VS.filter(v=>v.contact===false).length,'building'):''))+
 `<div class="tags pagehead">${issues.map(([k,t,f])=>tag('check:'+k,t+' <b>'+data.filter(f).length+'</b>',k===S.check)).join('')}</div>
 <div class="grid"><section class="card"><div class="cardTop"><div><h2>${selected[3]}</h2><p>${items.length} ligne${items.length===1?'':'s'} à examiner</p></div></div>
 ${items.slice(0,S.limit).map(x=>`<button class="review" data-a="item:${x.i}">${tile(x.kind)}<span class="catgroup"><b>${esc(x.orig)}</b><small>${esc(x.supplier)} · ${esc(x.r||'Référence absente')}${x.d?' · '+dt(x.d):''}${x.draft?' · Bon '+esc(x.ref[1]):''}</small></span><span class="num">${!x.ok?pill('À compléter','warn'):'<b>'+tagPrice(x)+'</b><small>'+basis(x)+'</small>'}</span>${next}</button>`).join('')||'<p class="pad">Aucune offre concernée.</p>'}${items.length>S.limit?'<div class="bottom">'+btn('more','Afficher la suite','next')+'</div>':''}</section>
 <aside><section class="card pad"><div class="kicker">Contrôle conseillé</div><h2>${selected[1]}</h2><p class="muted">${selected[4]}</p><div class="divider"></div>
 ${S.check==='draft'?kv('Base à vérifier',items.filter(x=>!x.b).length):''}
 ${[...new Set(items.map(x=>x.supplier))].map(s=>[s,items.filter(x=>x.supplier===s).length]).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([s,n])=>kv(esc(s),n)).join('')}
 ${note('Ouvrir une ligne pour retrouver la référence, la date et les pièces accessibles.','blue')}</section></aside></div>`
}
function popup(title,body){
 const dialog=$('dialog')
 dialog.innerHTML=`<div class="line"><h2>${title}</h2><button class="close" aria-label="Fermer" data-a="close">${ico('close')}</button></div>${body}`
 dialog.showModal()
}
// Une comparaison ne modifie aucun article, fournisseur, bon ni prix.
const F=root.stopflowFormats
const owner=()=>typeof isAdmin==='function'&&isAdmin()
const C={rows:[],name:'',approved:false,groups:null,notice:'',pending:false,id:null,rev:0}
const rowFor=r=>articles.find(x=>x.oid===r.offer&&x.live)
const euroUnit=n=>n.toLocaleString('fr-BE',{maximumFractionDigits:4,minimumFractionDigits:2})+' €'
const nameFor=x=>x?.name||''
const ageInDays=p=>p&&valid(p.day)?ms(asof)-ms(p.day):Infinity
const rateMessage=p=>ageInDays(p)>365?' · Historique uniquement, plus d’un an':ageInDays(p)>90?' · Tarif à reconfirmer':''
const difference=()=>F.distinction(C.rows.map(r=>nameFor(rowFor(r))))
function comparisons(){
 if(!F)return note('Actualisez StopFlow pour charger les conversions.')
 const term=(S.cq||'').trim(),match=matcher(term),available=live.filter(x=>x.oid&&match(F.chocolate(x.name)?.brand?x.key+' chocolat':x.key))
 const checked=C.rows.map(r=>{
   const x=rowFor(r),price=x&&F.latest(x,asof)
   const size=String(r.size).replace(',','.')
   const ok=!!price&&ageInDays(price)<=365&&F.stamp(x)===r.stamp&&/^\d{1,8}(\.\d{1,6})?$/.test(size)&&+size>0&&(r.unit!=='piece'||Number.isInteger(+size))
   return {x,r,price,ok,total:ok?price.cost/+size:null}
 })
 const same=checked.length>=2&&new Set(checked.map(a=>a.r.unit)).size===1&&checked.every(a=>a.ok)
 const conflict=difference()
 const ready=same&&!conflict&&C.approved
 const best=ready?Math.min(...checked.map(a=>a.total)):null
 if(ready)checked.sort((a,b)=>a.total-b.total)
 const current=C.groups?.find(a=>a.id===C.id)
 const picked=checked.map(({x,r,price,ok,total})=>{
   const priceText=price?euroUnit(price.cost)+' le colis · '+dt(price.day)+rateMessage(price):'Dernier prix HTVA à vérifier'
   return `<article class="compare-offer ${ready&&total===best?'winning':''}">
     <div><b>${esc(x?.name||'Référence indisponible')}</b><small>${esc(x?[x.supplier,x.r,x.fmt].filter(Boolean).join(' · '):'Retirez cette ligne.')}</small>
     <small>${priceText}</small>${x&&F.stamp(x)!==r.stamp?'<small>Format ou libellé modifié. Retirez puis sélectionnez à nouveau la fiche.</small>':''}</div>
     <div class="compare-pack"><label>Contenu du colis<input type="text" inputmode="decimal" data-size="${r.offer}" maxlength="16" value="${esc(r.size)}" ${r.fixed?'readonly':''}></label>
     <label>Unité<select data-u="${r.offer}" ${r.fixed?'disabled':''}>${['kg','l','piece'].map(k=>`<option value="${k}" ${k===r.unit?'selected':''}>${F.format(k)}</option>`).join('')}</select></label></div>
     <div><b>${ready?euroUnit(total)+' / '+F.format(r.unit):ok?'À valider':'À vérifier'}</b>
      <small>${ready?(total===best?'Plus bas prix relevé':'+'+((total/best-1)*100).toFixed(1).replace('.',',')+' %'):r.fixed?'Unité facturée':'Contenu à confirmer'}</small></div>
     ${btn('cmpRemove:'+r.offer,'Retirer')}</article>`
 }).join('')
 const groupControls=owner()?`<div class="flow">
  ${btn('cmpFetch','Mes groupes','box')}
  ${C.groups?C.groups.map(g=>btn('cmpOpen:'+g.id,esc(g.data.name))).join(''):''}</div>`:''
 const action=`<div class="flow"><button class="btn primary" data-a="cmpConfirm">Vérifier et comparer</button>
    ${btn('cmpClear','Effacer la sélection')}</div>`
 const title=head('Comparer les offres','Sélectionnez les produits interchangeables. Leurs références et leurs historiques restent séparés.',groupControls)
 const save=ready&&owner()?`<div class="flow cmp-save"><input aria-label="Nom du groupe" data-group maxlength="140" placeholder="Nom du groupe" value="${esc(C.name)}">${btn('cmpSave',current?'Mettre à jour le groupe':'Enregistrer le groupe','check','primary')}</div>`:''
 const anchor=C.rows.map(r=>nameFor(rowFor(r))).find(label=>F.chocolate(label)?.code)
 const anchorCode=anchor&&F.chocolate(anchor).code
 const results=available.slice(0,S.limit).map(x=>{
   const price=F.latest(x,asof),choc=F.chocolate(x.name)
   const reason=anchor&&choc&&choc.brand&&!C.rows.some(r=>r.offer===x.oid)?
    F.distinction([anchor,x.name])||
     (choc.code===anchorCode?'Même code '+choc.code+' à vérifier':'Code fabricant à vérifier'):''
   return `<div class="cmp-option"><button class="cmp-info" data-a="item:${x.i}"><b>${esc(x.name)}</b><small>${esc([x.supplier,x.r,x.du].filter(Boolean).join(' · '))}</small>${reason?'<small>'+esc(reason)+'</small>':''}</button>
     <span>${price?euroUnit(price.cost)+'<small>'+dt(price.day)+rateMessage(price)+'</small>':'À vérifier'}</span>
     ${C.rows.some(r=>r.offer===x.oid)?btn('cmpRemove:'+x.oid,'Retirer'):btn('cmpAdd:'+x.i,'+ Choisir')}</div>`
 }).join('')
 return title+`<div class="card pad cmp-panel"><h2>${current?esc(current.data.name):'Sélection'} · ${checked.length}</h2>
   <p class="muted">Confirmez la même variété, la qualité et le contenu total pour chaque prix. Les formats lus dans les libellés sont des propositions. Les prix proviennent des dernières pièces validées accessibles, à leurs dates respectives.</p>
   ${conflict?note(esc(conflict),'warn'):''}${picked||emptyCompare()}${checked.length?action:''}${save}
   <div role="status" data-cmp-note>${esc(C.notice)}</div></div>
   <div class="filters">${search('cq',term,'Chercher un article, un fournisseur ou une référence')}</div>
   <div class="card">${results||note('Aucun article trouvé.')}${available.length>S.limit?btn('more','Afficher la suite'):''}</div>`
}
function emptyCompare(){return '<p>Choisissez au moins deux offres dans le catalogue ci-dessous.</p>'}
async function comparisonAction(k,v){
 if(C.pending)return
 C.notice=''
 const clear=()=>Object.assign(C,{rows:[],id:null,rev:0,approved:false,name:''})
 if(k==='cmpClear')clear()
 if(k==='cmpAdd'){
   const x=articles[+v]
   if(C.rows.length>=30)C.notice='Limite de 30 offres par groupe.'
   else if(x?.live&&x.oid&&!C.rows.some(r=>r.offer===x.oid))C.rows.push(F.init(x))
   C.approved=false
 }
 if(k==='cmpRemove'){C.approved=false;C.rows=C.rows.filter(r=>r.offer!==v)}
 if(k==='cmpConfirm'){
   if(difference())C.approved=false
   else if(C.rows.some(r=>{const x=rowFor(r),p=x&&F.latest(x,asof);return p&&ageInDays(p)>365})){
     C.approved=false;C.notice='Retirez les achats de plus d’un an du classement. Ils restent visibles dans les fiches.'
   }
   else if(C.rows.length<2||new Set(C.rows.map(r=>r.unit)).size!==1||!C.rows.every(r=>{
     const x=rowFor(r),q=String(r.size).replace(',','.')
     return x&&F.stamp(x)===r.stamp&&F.latest(x,asof)&&/^\d{1,8}(\.\d{1,6})?$/.test(q)&&+q>0&&(r.unit!=='piece'||Number.isInteger(+q))
   }))C.notice='Vérifiez les prix et les contenus. Il faut au moins deux offres dans la même unité.'
   else C.approved=root.confirm('Avez-vous vérifié la variété, la référence fabricant, les formats et les dates de ces prix ? Les fiches et les prix resteront indépendants.')
 }
 if(k==='cmpOpen'&&owner()){
   const g=C.groups?.find(a=>a.id===v)
   if(g){
     clear();C.id=g.id;C.rev=g.rev;C.name=g.data.name
     C.rows=g.data.items.map(r=>({...r,fixed:!!rowFor(r)&&F.init(rowFor(r)).fixed}))
     C.notice='Relisez les conditions avant de comparer les derniers prix.'
   }
 }
 if(['cmpFetch','cmpSave'].includes(k)&&owner()){
  C.pending=true
  try{
   if(k==='cmpSave'&&C.approved&&C.name.trim()){
    const data={name:C.name.trim(),items:C.rows.map(({offer,size,unit,stamp})=>({offer,size:+String(size).replace(',','.'),unit,stamp}))}
    const result=await supabaseClient.rpc('pilot_atelier',{p_action:'group',p_id:C.id||crypto.randomUUID(),p_revision:C.rev,p_data:data})
    if(!safe())return
    if(result.error||!result.data?.id)throw Error()
    C.id=result.data.id;C.rev=result.data.rev;C.notice='Groupe enregistré. Aucune fiche modifiée.'
   }else if(k==='cmpSave'){C.notice='Donnez un nom au groupe après validation.';render();return}
   const r=await supabaseClient.rpc('pilot_atelier',{p_action:'groups'})
   if(!safe())return
   if(r.error||!Array.isArray(r.data?.rows))throw Error()
   C.groups=r.data.rows
   if(!C.groups.length)C.notice='Aucun groupe enregistré.'
  }catch{C.notice='Vérifiez le nom du groupe et actualisez la liste avant de réessayer.'}
  finally{C.pending=false}
 }
 if(safe()&&S.page==='compare')render(['cmpConfirm','cmpOpen'].includes(k))
}

const pages={list:catalogue,item,analysis,review,vendors:directory,compare:comparisons}
// Desktop inspection uses exactly the catalogue filters and authorized rows already in memory.
// Its secondary search never changes the catalogue or a supplier reference.
const wide=()=>!!root.stopflowDesktop?.enabled()
const sideBySide=()=>wide()&&S.page==='item'&&S.from==='list'
let quickQuery='',quickLimit=40,quickTop=0
function directoryRows(){
 const matches=matcher(quickQuery),found=selection().found.filter(x=>matches(x.key))
 const pos=found.findIndex(x=>x.i===S.id)
 if(pos>=quickLimit)quickLimit=pos+1
 const rows=found.slice(0,quickLimit).map(x=>`<button type="button" class="sf143-offer" data-a="inspect:${x.i}" ${x.i===S.id?'aria-current="true"':''}>
   <b>${esc(x.name)}</b><small>${esc(x.supplier||'Sans fournisseur')} · ${esc(x.r||'Sans référence')}</small>
   <span>${tagPrice(x)} ${basis(x)}</span><small>${x.draft?'Provisoire · ':''}${dt(x.d)}</small>
 </button>`).join('')
 return `<div class="sf143-status" role="status">${count(found.length)} résultat${found.length>1?'s':''}${pos<0?' · Fiche hors sélection':''}</div>
  <div class="sf143-offers">${rows||'<p class="pad">Aucune offre correspondante.</p>'}${found.length>quickLimit?btn('inspectMore','Afficher la suite','next','full'):''}</div>`
}
function workbench(){
 return `<div class="sf143-pair"><section class="sf143-results card" aria-label="Résultats du catalogue">
  <div class="sf143-pick"><h2>Dans la sélection</h2>${search('within',quickQuery,'Filtrer ces résultats')}</div>
  <div class="sf143-stack">${directoryRows()}</div>
 </section><div class="sf143-sheet">${item()}</div></div>`
}
function keepOfferVisible(focus=false){
 const list=$('.sf143-offers'),b=$('.sf143-offer[aria-current]')
 if(!list)return
 list.scrollTop=quickTop
 if(!b)return
 if(focus)b.focus({preventScroll:true})
 const r=b.getBoundingClientRect(),box=list.getBoundingClientRect()
 if(r.top<box.top)list.scrollTop-=box.top-r.top
 else if(r.bottom>box.bottom)list.scrollTop+=r.bottom-box.bottom
}
const navs=[['list','Articles','box'],['compare','Comparer','chart'],...(canVendor?[['vendors','Fournisseurs','building']]:[]),['analysis','Analyse','chart'],['review','À vérifier','check']]
function render(top=false){
 if(!safe())return
 const active=S.page==='item'?'list':S.page
 op.tab=active==='vendors'?'suppliers':'articles'
 const header=`<header><div><nav aria-label="Achats">${navs.map(([k,t,i])=>tag('nav:'+k,ico(i)+t,k===active,'navBtn')).join('')}</nav>
  <div class="trial">${esc(sectors[dep])} <button class="reload" data-a="reload" aria-label="Actualiser les achats">↻ Actualiser</button></div></div></header>`
 const priorList=$('.sf143-offers')
 if(priorList&&sideBySide())quickTop=priorList.scrollTop
 area.classList.toggle('sf143-purchases',wide())
 const html=sideBySide()?workbench():pages[S.page]()
 area.innerHTML=header+'<main>'+html+'</main><footer><div class="line"><span>Prix de la fiche et factures accessibles · '+dt(asof)+'</span>'+btn('legacy','Vue classique')+'</div></footer><dialog aria-label="Détail"></dialog>'
 op.vendorDetail=S.page==='vendors'&&S.svOpen?V[S.v]?.id:null
 if($('[data-contact-card]')&&canVendor){
  op.vendorDetail=V[S.v].id
  env.bindCard(rootNode,op,actor,V[S.v])
 }
 draw()
 if(sideBySide())keepOfferVisible()
 if(top)scrollTopOfBook()
}
const scrollTopOfBook=()=>{host.scrollIntoView({block:'start',behavior:'instant'})}
function recalculate(){analysisData=report(book,S.asof,S.analysisDep)}
let returnPoint=null
function selectItem(i,peer=false){
 if(!articles[i])return
 if(!peer){
  quickQuery='';quickLimit=40;quickTop=0
  S.from=S.page;S.scroll=window.scrollY;S.directoryScroll=$('.directory')?.scrollTop||0
  const offsets=[]
  for(let n=host.parentElement;n;n=n.parentElement)offsets.push([n,n.scrollTop,n.scrollLeft])
  returnPoint={i,offsets}
 }
 S.page='item';S.id=i;S.year='all';S.focus=-1
}
function go(pid,oid){
 const x=articles.find(x=>x.pid===pid&&x.oid===oid)
 if(x){S.page='list';selectItem(x.i);render(true)}
}
function openVendor(i,tab='items'){
 if(!canVendor||!VS.some(v=>v.i===i))return
 if(S.page!=='vendors'){S.sq='';S.contacts=false}
 S.page='vendors';S.svOpen=true;S.v=i;S.stab=tab;S.slimit=8;S.vq=''
}
function apply(a){
 if(!safe()||op.busy)return
 const [k,v]=a.split(':'),m=+v,x=articles[S.id],vendor=V[S.v]
 const lastScroll=$('.directory')?.scrollTop||0
 const dlg=$('dialog')
 if(dlg?.open)dlg.close()
 if(k.startsWith('cmp')&&S.page==='compare')return void comparisonAction(k,v)
 if(k==='close')return
 if(k==='reload')return action('purchase-reload')
 if(k==='inspectMore'&&sideBySide()){
  quickLimit+=40;const first=$('.sf143-offers').querySelectorAll('.sf143-offer').length
  quickTop=$('.sf143-offers').scrollTop
  $('.sf143-stack').innerHTML=directoryRows()
  $('.sf143-offers').scrollTop=quickTop
  $('.sf143-offers').querySelectorAll('.sf143-offer')[first]?.focus()
  return
 }
 if(k==='inspect'&&sideBySide()){
  if(!articles[m])return
  selectItem(m,true);render();keepOfferVisible(true)
  const sheet=$('.sf143-sheet')
  if(sheet?.getBoundingClientRect().top<60)scrollTopOfBook()
  return
 }
 if(k==='method'){
  const w=analysisData.win
  return popup('Méthode de calcul',`<p>Prix HTVA en euros, pour une même offre et un même conditionnement. Comparaison entre le premier achat du ${dt(w.start)} au ${dt(w.early)} et le dernier du ${dt(w.late)} au ${dt(w.day)}. Pas d’extrapolation.</p>
   <div class="divider"></div><p>Factures validées uniquement. Les bons provisoires, les consignes, les prix nuls et les extrémités ambiguës sont exclus. Les remises par ligne sont comprises, avant les remises globales.</p>
   <div class="divider"></div><p>Les montants concernent au maximum les 20 plus fortes hausses en pourcentage. Volumes du ${dt(w.vol)} au ${dt(w.day)}, hors jour d’ouverture. Les lignes en double ou sans quantité exploitable sont écartées du calcul en euros.</p>
   <p class="space"><b>Surcoût</b> · Quantités de chaque achat multipliées par son écart au premier prix. Les retours enregistrés sont déduits à leur prix d’origine.</p>
   <p class="space"><b>Simulation</b> · Volume net multiplié par l’écart entre le dernier et le premier prix. Ces montants ne s’additionnent pas.</p>`)
 }
 if(k==='credits')return popup('Retours déduits',reportSeries().byId.get(S.id).returns.map(t=>kv((t[6]==='credit'?'Avoir':'Retour')+' '+esc(t[1])+' · '+dt(t[0]),'−'+count(t[2])+' × '+euro(t[3]))).join(''))
 if(k==='candidate'){
  const alt=articles[m]
  if(x.sid||!alt?.sid||alt.dep!==x.dep)return
  return popup('Vérifier le conditionnement','<p>'+esc(x.orig)+' · '+esc(x.un||'—')+'</p><div class="divider"></div><h3>'+esc(alt.name)+'</h3>'+
   kv('Fournisseur',esc(alt.supplier))+kv('Référence',esc(alt.r||'—'))+kv('Prix',tagPrice(alt)+' · '+basis(alt))+kv('Date',dt(alt.d))+
   note('Le nom seul ne confirme pas une équivalence. Aucun lien créé.','warn')+btn('peer:'+m,'Consulter les pièces','doc'))
 }
 if(k==='source')return source(m)
 if(k==='doc'&&x?.dep===dep&&x.h[m]?.[10])return action('source-document',{dataset:{id:x.h[m][10]}})
 if(k==='bill'){
  const b=vendor.bills[m]
  return popup('Facture '+esc(b.no||''),`<p class="small">${esc(vendor.name)} · ${dt(b.day)} · Articles référencés</p><div class="space">${[...b.ids].map(id=>`<button class="choice" data-a="item:${id}"><span class="catgroup">${esc(articles[id].name)}</span>${next}</button>`).join('')}</div>`)
 }
 if(k==='return'){
  S.page=S.from||'list';render()
  if($('.directory'))$('.directory').scrollTop=S.directoryScroll||0
  if(returnPoint&&safe()){
   $(`[data-a="item:${returnPoint.i}"]`)?.focus({preventScroll:true})
   for(const [n,y,x] of returnPoint.offsets)if(n.isConnected){n.scrollTop=y;n.scrollLeft=x}
   returnPoint=null
  }else window.scrollTo(0,S.scroll||0)
  return
 }
 if(k==='op'){
  if(['new-product','legacy-articles'].includes(v))return action(v)
  if(['new-supplier','edit-supplier','legacy-suppliers'].includes(v)&&canVendor){
   if(v==='edit-supplier'&&!vendor?.scopes.includes(dep))return
   return action(v,{dataset:{id:vendor?.id}})
  }
  if(!x||x.dep!==dep||S.page!=='item'||!['edit-product','new-offer','edit-offer','archive_product','restore_product'].includes(v))return
  return action(v,{dataset:{id:v==='edit-offer'?x.oid:x.pid}})
 }
 if(k==='legacy'||k==='original'){
  if(k==='original'&&x?.dep===dep){return action('article-detail',{dataset:{id:x.pid,offer:x.oid||''}})}
  return fallback()
 }
 if(k==='switch'&&x&&allowed('articles.manage',x.dep))return env.switchItem(x)
 if(k==='switchVendor'&&vendor?.scopes.length&&allowed('suppliers.manage',vendor.scopes[0]))return env.switchVendor(vendor.scopes[0],vendor.id)
 if(k==='nav'&&navs.some(n=>n[0]===v)){
  S.page=v;S.svOpen=false
  if(v==='vendors'){S.sq='';S.vq='';S.contacts=false;S.stab='items';S.slimit=8}
 }
 if(k==='item'||k==='peer')selectItem(m,k==='peer')
 if(k==='vendor')openVendor(m)
 if(k==='vendorList'){S.svOpen=false;S.stab='items';S.vq=''}
 if(k==='contacts'||k==='nocontact'){
  S.page='vendors';S.contacts=k==='nocontact'||!S.contacts;S.stab='items';S.sq='';S.vq='';S.svOpen=false
 }
 if(k==='tolist'||k==='reset')Object.assign(S,{page:'list',q:'',cat:'',sector:k==='reset'?dep:'',vend:k==='reset'?'':v,sort:'az',view:'all',limit:40})
 if(k==='filter'||k==='check'){S[k==='filter'?'view':'check']=v;S.limit=40}
 if(k==='more')S.limit+=60
 if(k==='point')S.focus=m
 if(k==='year'){S.year=v;S.focus=-1}
 if(k==='supmore')S.slimit+=25
 if(k==='today'){S.asof=asof;recalculate()}
 if(['mode','af','stab'].includes(k)){S[k]=v;S.slimit=8}
 render(['nav','item','peer','tolist','vendorList','nocontact'].includes(k)||k==='vendor'&&window.innerWidth<=760)
 if($('.directory')&&['vendor','stab','supmore'].includes(k))$('.directory').scrollTop=lastScroll
 if(k==='point')$('.point button'+(m===values(x).length-1?':first-child':':last-child'))?.focus({preventScroll:true})
}
area.onclick=e=>{
 const b=e.target.closest('[data-a]')
 if(!b||b.disabled)return
 const editing=$('form.sf129-edit')
 if(editing&&!root.confirm('Quitter la modification des coordonnées sans enregistrer ?'))return
 apply(b.dataset.a)
}
area.oninput=e=>{
 if(safe()&&S.page==='compare'){
   if(e.target.hasAttribute('data-group')){C.name=e.target.value;return}
   if(e.target.dataset.size){
     const r=C.rows.find(r=>r.offer===e.target.dataset.size)
     if(r&&!r.fixed){
       r.size=e.target.value;C.approved=false;C.notice=''
       const pos=e.target.selectionStart,attr=e.target.dataset.size
       render()
       const n=$('[data-size="'+attr+'"]')
       n?.focus({preventScroll:true});n?.setSelectionRange(pos,pos)
     }
     return
   }
 }
 const k=e.target.dataset.in
 if(!k||e.isComposing||!safe())return
 if(k==='within'&&sideBySide()){
   quickQuery=e.target.value;quickLimit=40;quickTop=0
   $('.sf143-stack').innerHTML=directoryRows()
   return
 }
 if(k==='sq'&&$('form.sf129-edit')&&!root.confirm('Quitter la modification des coordonnées sans enregistrer ?')){e.target.value=S.sq;return}
 const pos=e.target.selectionStart
 S[k]=e.target.value;S.limit=40;S.slimit=8
 if(k==='sq'){S.stab='items';S.vq='';S.svOpen=false}
 const scroll=$('.directory')?.scrollTop
 render()
 if(k==='vq'&&$('.directory'))$('.directory').scrollTop=scroll
 const n=$('[data-in='+k+']')
 n?.focus({preventScroll:true})
 if(n&&pos!=null)n.setSelectionRange(pos,pos)
}
area.onchange=e=>{
 if(e.target.dataset.u&&S.page==='compare'&&safe()){
   const r=C.rows.find(r=>r.offer===e.target.dataset.u)
   if(r&&!r.fixed){r.unit=e.target.value;C.approved=false;C.notice='';render()}
   return
 }
 const k=e.target.dataset.select
 if(!k||!safe())return
 const v=e.target.value
 if(k==='asof'&&(!valid(v)||v>asof||v<'2000-01-01')){e.target.value=S.asof;return}
 S[k]=v;S.limit=40;S.focus=-1
 if(k==='cat')S.sort='az'
 if(k==='analysisDep'||k==='asof')recalculate()
 render()
 $('[data-select='+k+']')?.focus({preventScroll:true})
}
area.onkeydown=e=>{
 if(!safe()||e.isComposing||$('dialog')?.open)return
 if(e.key==='Escape'&&sideBySide()){
   if(e.target.dataset.in==='within'&&quickQuery)return
   apply('return');return
 }
 if(!sideBySide()||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
 const b=e.target.closest('.sf143-offer'),field=e.target.dataset.in==='within'
 if(!(b||field))return
 if(field&&e.key==='Enter'){e.preventDefault();$('.sf143-offer')?.click();return}
 if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return
 e.preventDefault()
 const next=field?$('.sf143-offer'):e.key==='ArrowDown'?b.nextElementSibling:b.previousElementSibling
 if(next?.matches('.sf143-offer'))next.click()
 else if(e.key==='ArrowUp')$('[data-in=within]')?.focus()
 else next?.focus()
}
const resize=new ResizeObserver(()=>{
 if(!safe())return
 if(area.classList.contains('sf143-purchases')!==wide()){
  area.classList.toggle('sf143-purchases',wide())
  if(S.page==='item'&&!$('dialog')?.open)render()
 }
 draw()
})
resize.observe(host)
style.onload=()=>{area.style.visibility='';if(safe())draw()}
render()
return {S,dispose:()=>resize.disconnect(),go}
}
root.stopflowPurchases={create}
})(typeof window==='object'?window:globalThis);
