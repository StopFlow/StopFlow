/* StopFlow • shared UI for receipts, contacts, floor plans and lunch photos. */
(function(root){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const shapes={
 search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 camera:'<path d="M4 6h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>',
 bin:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v8M14 10v8"/>',
 done:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
 draft:'<path d="M5 3h10l4 4v14H5zM9 11h6m-6 4h4M14 3v5h5"/>',
 next:'<path d="m9 6 6 6-6 6"/>',
 archive:'<path d="M3 4h18v5H3zM5 9v11h14V9m-10 4h6"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
 tables:'<path d="M6 9h12v3H6zM8 12v8m8-8v8M2 9v7h4m-3 0v4m19-11v7h-4m3 0v4M12 9V4"/>',
 stairs:'<path d="M2 20v-4h5v-4h5V8h5V4h5v16z"/>',
 room:'<path d="M3 3h18v18H3zM3 12h6m6 0h6M12 3v4"/>',
 store:'<path d="M3 9 5 4h14l2 5M3 9v2a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0V9H3m2 5v7h14v-7m-9 7v-5h4v5"/>',
 upload:'<path d="M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6"/>'
};
const icon=(name,size=22)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shapes[name]+'</svg>';
function split(docs,local,model){
 const cache=new Map(local.map(x=>[x.doc.id,x.data])), buckets=[[],[]];
 for(const doc of docs.slice().sort(model.newest)){
  const complete=['complete','legacy_received'].includes(doc.receipt_state);
  const data=complete?null:cache.get(doc.id);
  const view={...doc,supplier_candidate:data?.supplier_candidate||doc.supplier_candidate,supplier_id:data?.supplier_id||doc.supplier_id,document_number:data?.number||doc.document_number,search_articles:[...(doc.search_articles||[]),...(data?.lines||[]).map(l=>l.description)]};
  buckets[Number(complete)].push({doc,data,view});
 }
 return buckets;
}

const formats={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif'};
const bucket='stopflow-lunch-originals', slots=['main1a','main1b','main2a','main2b'];
function photoOK(file){return file&&Object.hasOwn(formats,file.type)&&file.size>0&&file.size<=20971520;}
async function uploadPhotos(s,who,user,storage){
 const photos={...s.photos};
 for(const slot of slots){
  const entry=s.pendingPhotos[slot];
  if(!entry)continue;
  if(!photoOK(entry.file)||!who||user()!==who)throw Error('PHOTO');
  if(!entry.path){
   const path=who+'/'+crypto.randomUUID()+'.'+formats[entry.file.type];
   const r=await storage.from(bucket).upload(path,entry.file,{contentType:entry.file.type,upsert:false});
   if(r.error||!r.data||user()!==who)throw Error('PHOTO');
   entry.path=path;
  }
  photos[slot]=entry.path;
 }
 return photos;
}
function lunch(s){
 const fixed=(key,title)=>s.fields[key]?.some(x=>x.trim())?`<section class="sf120-dishes sf120-fixed-dish" data-menu-section="${key}"><h3>${title}</h3>${s.fields[key].filter(x=>x.trim()).map(x=>`<p>${esc(x)}</p>`).join('')}</section>`:'';
 const taken=k=>!!(s.pendingPhotos[k]||s.photos[k]);
 const choose=(slot,title,camera=false)=>`<label class="${camera?'sf129-camera':'sf129-add'}">${icon('camera',camera?23:31)}${camera?'':title}<input type="file" aria-label="${camera?'Photographier':'Ajouter'} • ${title}" data-lunch-file="${slot}" accept="${Object.keys(formats).join(',')}" ${camera?'capture="environment"':''} ${s.busy||s.aiBusy?'disabled':''}></label>`;
 const cards=[1,2].map(n=>{
  const key='main'+n,keys=[key+'a',key+'b'],vacant=keys.find(k=>!taken(k)),value=s.fields[key]?.[0]||'';
  if(!s.editing&&!value&&!keys.some(taken))return '';
  return `<section class="sf120-dishes sf129-dish" data-menu-section="${key}"><h3>Plat ${n}${s.editing&&vacant?choose(vacant,'Plat '+n,true):''}</h3>${s.editing?`<textarea rows="2" maxlength="600" data-menu-field="${key}" data-slot="0" aria-label="Plat ${n}" placeholder="Intitulé du plat" ${s.busy?'disabled':''}>${esc(value)}</textarea>`:`<p>${esc(value)}</p>`}<div class="sf129-photos">${keys.map((k,i)=>{
   const title='Photo '+(i+1);
   return taken(k)?`<div class="sf129-photo"><button type="button" data-original="${k}" aria-label="Agrandir la photo ${i+1} du plat ${n}"><span>Chargement…</span></button>${s.editing?`<button type="button" data-remove-photo="${k}" aria-label="Retirer la photo ${i+1} du plat ${n}">${icon('close')}</button>`:''}</div>`:s.editing?choose(k,title):'';
  }).join('')}</div></section>`;
 }).join('');
 return fixed('entries','Entrée')+`<div class="sf129-dishes">${cards}</div>`+fixed('desserts','Dessert')+(s.editing?'<small class="sf129-photo-note">Deux photos par plat · Originaux conservés sans retouche · 20 Mo par photo</small>':'');
}
const objectUrls=new WeakMap();
function bindLunch(node,s,refresh,user,rescue,waiting){
 (objectUrls.get(node)||[]).forEach(url=>URL.revokeObjectURL(url));
 const urls=[],who=user();objectUrls.set(node,urls);
 const save=node.querySelector('[data-menu=save]');
 if(save)node.querySelector('.sf120-period').append(save);
 const blocked=()=>s.busy||s.aiBusy||who!==user()||!s.editing||objectUrls.get(node)!==urls;
 const update=()=>{s.dirty=true;s.message='Photos et texte à enregistrer.';rescue(s);refresh();};
 node.querySelectorAll('[data-lunch-file],[data-remove-photo]').forEach(n=>{
  n.disabled=blocked()||waiting;
  if(n.dataset.removePhoto)n.onclick=()=>{
   if(blocked())return;
   const slot=n.dataset.removePhoto;
   delete s.pendingPhotos[slot];delete s.photos[slot];update();
  };
  else n.onchange=()=>{
   if(blocked()||!n.files?.length)return;
   const file=n.files[0];
   if(!photoOK(file)){s.message='Choisissez une photo JPEG, PNG, WebP, HEIC ou HEIF de 20 Mo maximum.';refresh();return;}
   s.pendingPhotos[n.dataset.lunchFile]={file};update();
  };
 });
 node.querySelectorAll('[data-original]').forEach(async b=>{
  const key=b.dataset.original;
  try{
   const blob=s.pendingPhotos[key]?.file||(await supabaseClient.storage.from(bucket).download(s.photos[key])).data;
   if(!b.isConnected||who!==user()||objectUrls.get(node)!==urls)return;
   const url=URL.createObjectURL(blob);urls.push(url);
   const img=new Image();img.alt='Photo du plat';img.onerror=()=>{b.textContent='Voir l’original';};img.src=url;b.replaceChildren(img);
   b.onclick=()=>{
    if(user()!==who)return;
    const d=document.createElement('dialog');d.className='sf129-viewer';
    d.innerHTML=`<button type="button" aria-label="Fermer">${icon('close')}</button><img alt="Photo du plat"><a download="plat-${key}.${formats[blob.type]||'jpg'}">Télécharger l’original</a>`;
    d.querySelector('img').src=url;d.querySelector('a').href=url;d.querySelector('button').onclick=()=>d.close();
    d.onclose=()=>d.remove();node.append(d);d.showModal();
   };
  }catch{b.textContent='Réessayer la lecture';b.onclick=refresh;}
 });
}

const contactLabels={email:'E-mail de contact',order_email:'E-mail de commande',phone:'Téléphone',contact_name:'Personne de contact',address:'Adresse',vat_number:'N° de TVA'};
const fold=s=>(s||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function emblem(name,wineOnTap){
 const n=fold(name),idx=wineOnTap?2:['hls','vin','binchoise','cordier','bruy','metro'].findIndex(x=>n.includes(x));
 if(idx<0)return `<span class="sf129-mark">${esc(name.slice(0,2).toUpperCase())}</span>`;
 const bottle=x=>`<g transform="translate(${x} 12)"><path fill="#66c98e" d="M4 0h8v10c0 6 4 9 4 14v20H0V24c0-5 4-8 4-14z"/><path stroke="white" opacity=".8" d="M7 6v8l-3 9"/><rect x="3" y="0" width="10" height="4" rx="1" fill="#418bbf"/></g>`;
 const crate=(color,side)=>`<path fill="${side}" d="M80 43l15-6v32l-15 9z"/><rect x="5" y="43" width="75" height="35" rx="3" fill="${color}"/><path d="M6 60h74l15-8M12 50v1m0 16v1m61-18v1m0 16v1"/><rect x="31" y="49" width="22" height="5" rx="2.5" fill="#243f58" stroke="none"/><path stroke="#fff" opacity=".5" d="M17 64h50"/>`;
 const drawings=[
  `<path fill="#4493cc" d="M5 43l14-6h76l-15 6z"/>`+[8,26,44,62].map(bottle).join('')+crate('#71b8f5','#3887c9'),
  `<path fill="#2c6755" d="M28 8h12v18q0 5 5 10 5 4 5 14v26q-16 5-32 0V50q0-10 5-14 5-5 5-10z"/><path fill="#934263" d="M27 6h14v11H27z"/><path fill="#fff1d2" d="M18 45h32v22H18z"/><path d="M24 50h20m-16 11h12"/><path fill="#fff" d="M61 29h25l3 13q1 14-15 16-17-2-16-16z"/><path fill="#9d3456" d="M58 42h31q1 14-15 16-17-2-16-16z"/><path d="M74 58v18m-10 0h20"/>`+[[14,61],[22,62],[29,63],[18,69],[26,70],[22,76]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="5" fill="#ac72bb"/>`).join(''),
  `<path fill="#c47b39" d="M24 12h51q20 30 0 62H24Q4 44 24 12Z"/><ellipse fill="#edab58" cx="47" cy="43" rx="32" ry="31"/><path d="M35 16q-11 20-3 54m16-57q-6 28-2 60m13-58q7 25 2 56" stroke="#965023"/><path d="M19 24q32-4 62 0l3 8q-30-4-68 0zM16 57q36-4 68 0l-3 8q-31-4-62 0z" fill="#6b8190"/><path d="M47 48h18v13h-7v-6H47zM52 48v-9m-6 0h13" fill="#ffc44c"/>`,
  `<path fill="#94d758" d="M24 49Q0 41 9 27q2-6 8-4 0-12 11-10 8-12 18 2 16-4 15 9 17 9-4 25z"/><path d="m22 27 16 17m3-23-3 23 14-13" stroke="#378242"/><path fill="#59b16d" d="m67 47-5-38 10 1 1 19 9-24 8 3-10 22 13-13 5 6-20 24z"/><path fill="#ff993d" d="m39 49 23-25q8-6 14 6L65 50z"/><circle cx="27" cy="41" r="13" fill="#fb6955"/><path stroke="#39763a" d="M19 30l7 3 2-8 2 7 6-2"/>`+crate('#f4ba73','#d99452'),
  `<g transform="rotate(-22 29 44)"><rect x="12" y="15" width="35" height="55" rx="3" fill="#945033"/><path d="M12 33h35M12 51h35M29 15v55" stroke="#4e2c22"/></g><path fill="#fff0db" d="M31 51h57q-1 27-29 27T31 51z"/><ellipse fill="#8f4c2b" cx="59.5" cy="51" rx="28.5" ry="9"/><path d="M39 51q8-9 24 1t20-2" stroke="#e6a371"/><path d="M57 54Q46 42 79 21 66 54 57 54zm0 0 22-33"/><path stroke-width="7" d="m78 23 13-16"/><path stroke="#c0d0df" stroke-width="3" d="m78 23 13-16"/>`,
  `<path fill="#efb25c" d="M29 56 10 18Q6 6 17 5q6-1 10 8l17 38Z"/><path stroke="#a8642a" d="m16 21 9-6m-4 17 9-6m-4 17 10-7"/><path d="M51 40V18h18v23" fill="white"/><path d="M49 17 58 7h12v10z" fill="#a5d7fe"/><path fill="#78b74b" d="M58 43q3-24 17-11 13-20 20-6L76 54Z"/><path fill="#e1a158" d="M9 35 73 43l15-8v39l-15 6-64-7z"/><path fill="#ffda98" d="M9 35 73 43v37L9 73z"/><path d="M29 47q0 25 23 4" stroke="#996332" stroke-width="4"/>`
 ];
 return `<svg class="sf129-illustration" aria-hidden="true" viewBox="0 0 104 86" fill="none" stroke="#17334b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${drawings[idx]}</svg>`;
}
function vendors(s,btn,labels){
 const kegs=new Set((s.context.products||[]).filter(p=>p.active&&/\bvin\b.*\bfuts?\b/.test(fold(p.name))).map(p=>p.id));
 const wineOnTap=new Set((s.context.offers||[]).filter(o=>o.active&&kegs.has(o.product_id)).map(o=>o.supplier_id));
 const list=s.context.suppliers.filter(t=>t.active!==false),v=list.find(x=>x.id===s.vendorDetail),extra=v?`data-id="${esc(v.id)}"`:'';
 return `<div class="sf129-tools">${btn('new-supplier','+ Ajouter un fournisseur',true)}${btn('legacy-suppliers','Contacts et conditions de livraison')}</div>
 <div class="sf129-directory${v?' sf129-chosen':''}"><div class="sf129-book">
 <label class="sf129-query">${icon('search')}<input type="search" aria-label="Rechercher un fournisseur" placeholder="Rechercher un fournisseur" value="${esc(s.vendorFilter)}"></label>
 <div class="sf129-grid">${list.map(t=>`<button type="button" class="sf129-tile" data-op="supplier-detail" data-id="${esc(t.id)}" aria-pressed="${t===v}">${emblem(t.name,wineOnTap.has(t.id))}<strong>${esc(t.name)}</strong><small>${(t.departments||[s.dep]).map(d=>esc(labels[d])).join(' · ')}</small></button>`).join('')}</div>
 <p data-no-vendors hidden>Aucun fournisseur trouvé.</p></div>
 ${v?`<section class="sf119-supplier-detail sf129-detail">${btn('supplier-list','‹ Fournisseurs')}<h2>${esc(v.name)}</h2><div data-contact-card>Lecture des coordonnées…</div>
 <div class="sf129-tools">${btn('edit-supplier','Nom et départements',false,extra)}${btn('supplier-articles','Articles de ce fournisseur',false,extra)}</div></section>`:''}</div>`;
}
function different(card){
 return (card.suggestions||[]).filter(a=>Object.hasOwn(contactLabels,a.key)&&a.key!=='order_email'&&a.value?.trim()&&a.value.trim().toLowerCase()!==(card[a.key]||'').trim().toLowerCase());
}
function bindVendors(node,s,actor){
 const search=node.querySelector('.sf129-query input');if(search){
 search.oninput=()=>{
  s.vendorFilter=search.value;let count=0;
  node.querySelectorAll('.sf129-tile').forEach(t=>{t.hidden=!fold(search.value).split(/\s+/).every(w=>fold(t.textContent).includes(w));if(!t.hidden)count++;});
  node.querySelector('[data-no-vendors]').hidden=!!count;
 };search.oninput();}
 const el=node.querySelector('[data-contact-card]'),v=s.context.suppliers.find(x=>x.id===s.vendorDetail);
 if(!el||!v)return;
 const dep=s.dep,who=actor(),valid=()=>el.isConnected&&s.dep===dep&&who&&actor()===who&&s.vendorDetail===v.id;
 let busy=false;
 function show(card,msg='',readOnly=false){
  const proposals=different(card);
  el.innerHTML=`<dl>${Object.entries(contactLabels).map(([k,label])=>`<dt>${label}</dt><dd>${esc(card[k]||(k==='order_email'&&card.email?'E-mail de contact par défaut':'Non renseigné'))}</dd>`).join('')}</dl>
   <p role="status">${esc(msg)}</p>${readOnly?'<button class="btn ghost" data-retry>Réessayer</button>':'<button type="button" class="btn ghost" data-contact-edit>Modifier les coordonnées</button>'}
   ${proposals.length?`<div class="sf129-detected"><h3>Coordonnées relevées sur les bons</h3>${proposals.map((a,i)=>`<div><small>${esc(contactLabels[a.key])} · Bon ${esc(a.number||'')} du ${esc(a.day)}</small><strong>${esc(a.value)}</strong><button class="btn ghost" data-use="${i}">Vérifier et corriger</button></div>`).join('')}</div>`:''}`;
  const detected=el.querySelector('.sf129-detected');
  if(detected){
   const rows=[...detected.querySelectorAll('div')];
   if(rows.length>1){
    const others=document.createElement('details');
    others.innerHTML='<summary>Autres propositions ('+(rows.length-1)+')</summary>';
    others.append(...rows.slice(1));detected.append(others);
   }
   el.prepend(detected);
  }
  if(readOnly){el.querySelector('[data-retry]').onclick=()=>request();return;}
  el.querySelector('[data-contact-edit]').onclick=()=>edit(card);
  el.querySelectorAll('[data-use]').forEach(n=>n.onclick=()=>edit(card,proposals[+n.dataset.use]));
 }
 function edit(card,a){
  const fields=a?[a.key]:Object.keys(contactLabels);
  el.innerHTML=`<form class="sf129-edit"><h3>${a?'Vérifier la proposition':'Modifier les coordonnées'}</h3>
   ${a?`<p>Bon ${esc(a.number||'')} du ${esc(a.day)}</p><p>Valeur actuelle · ${esc(card[a.key]||'Non renseigné')}</p>`:''}
   ${fields.map(k=>`<label>${contactLabels[k]}<input class="input" type="${k.includes('email')?'email':'text'}" name="${k}" maxlength="${k==='address'?500:254}" value="${esc(a?a.value:card[k])}"></label>`).join('')}
   ${fields.includes('email')?'<p>Sans adresse de commande distincte, les commandes utilisent l’e-mail de contact.</p>':''}
   <p role="alert"></p><div class="sf129-tools"><button class="btn primary" type="submit">${a?'Confirmer':'Enregistrer'}</button><button type="button" class="btn ghost">Annuler</button></div></form>`;
  const form=el.querySelector('form');
  form.querySelector('[type=button]').onclick=()=>{if(!busy)show(card);};
  form.onsubmit=async e=>{
   e.preventDefault();if(!valid()||busy)return;
   const data=new FormData(form),changes={};
   for(const k of fields){const val=data.get(k).trim();if(val!==(card[k]||''))changes[k]=val;}
   if(!Object.keys(changes).length){show(card);return;}
   if(!a&&Object.keys(changes).some(k=>card[k])&&!await stopflowDialogs.confirm('Remplacer les coordonnées modifiées sur la fiche de '+v.name+' ?'))return;
   await request(changes,card.version);
  };
 }
 async function request(changes,version){
  if(!valid()||busy)return;
  busy=true;el.querySelectorAll('button,input').forEach(b=>b.disabled=true);
  try{
   const r=await supabaseClient.rpc('pilot_supplier_card',{p_supplier:v.id,p_department:dep,p_version:version??null,p_changes:changes??null});
   if(!valid())return;
   if(r.error||r.data?.id!==v.id)throw r.error||Error();
   const card=r.data;
   for(const k of Object.keys(contactLabels))v[k]=card[k];
   v.order_email=card.order_email||card.email||'';v.version=card.version;
   show(card,changes?'Coordonnées enregistrées.':'');
  }catch(e){
   if(!valid())return;
   if(!changes)show(v,'Lecture détaillée indisponible. Dernières coordonnées connues.',true);
   else if(e?.code==='40001')show(v,'Cette fiche a changé. Relisez-la avant de confirmer.',true);
   else el.querySelector('[role=alert]').textContent='Enregistrement non confirmé. Vérifiez vos droits et les champs, puis relisez la fiche.';
  }finally{busy=false;el.querySelectorAll('button,input').forEach(b=>b.disabled=false);}
 }
 void request();
}

function rooms(s,button,can){
 const plans=s.data.rooms.filter(r=>r.active!==!!s.archives);
 const active=s.data.rooms.filter(r=>r.active).length;
 return `<div class="sf129-tabs">${button('active-plans','Plans actifs ('+active+')')}${button('old-plans','Archives ('+(s.data.rooms.length-active)+')')}</div>
 <div class="sf129-plans">${plans.map(r=>{
  const count=s.data.tables.filter(t=>t.active&&t.room_id===r.id).length,used=s.data.usage?.[r.id],locked=r.active&&used!==0;
  const type=/étage/i.test(r.name)?'stairs':/restaurant/i.test(r.name)?'store':'tables';
  return `<section class="sf129-plan"><div class="sf129-head"><span class="sf129-mark">${icon(r.active?type:'archive',32)}</span><div><h3>${esc(r.name)}</h3>
   <strong>${count===0?'Aucune table':count+' table'+(count===1?'':'s')}</strong><span>${!r.active?'Plan archivé':used==null?'Réservations à vérifier':used===0?'Aucune réservation à venir':`${used} réservation${used===1?'':'s'} en cours ou à venir`}</span></div></div>
   <div class="sf129-tools">${r.active&&can('can_manage_layouts')?button('edit-plan','Modifier le plan',r.id):''}
   ${locked?`<span class="sf129-locked">${icon('lock',18)} ${used==null?'Actualisez pour vérifier':'Plan utilisé'}</span>`:button('archive-room',r.active?'Archiver':'Réactiver',r.id)}</div>${r.active?`<details class="sf129-more"><summary>Options du plan</summary><div class="sf129-tools">${can('can_manage_tables')?button('room-tables','Gérer les tables',r.id):''}${button('edit-room','Nom et ordre',r.id)}</div></details>`:''}</section>`;
 }).join('')||`<p>${s.archives?'Aucun plan archivé.':'Aucun plan actif.'}</p>`}</div>
 <p class="sf129-foot">${icon('archive',19)} Un plan archivé disparaît du service. Ses tables et son historique sont conservés. Vous pouvez le réactiver dans Archives.</p>`;
}

const api={icon,split,lunch,bindLunch,photoOK,uploadPhotos,vendors,bindVendors,different,rooms};
if(typeof module==="object"&&module.exports)module.exports=api;else root.stopflow129=api;
})(globalThis);
