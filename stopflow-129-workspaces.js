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
 const choose=(slot,title,camera=false)=>`<label class="${camera?'sf129-camera':'sf129-add'}">${icon(camera?'camera':'upload',camera?23:25)}${camera?'':title}<input type="file" aria-label="${camera?'Photographier':'Ajouter'} • ${title}" data-lunch-file="${slot}" accept="${Object.keys(formats).join(',')}" ${camera?'capture="environment"':''} ${s.busy||s.aiBusy?'disabled':''}></label>`;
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
function emblem(name){
 const n=fold(name),i=['hls','vin','binchoise','cordier','bruy','metro'].findIndex(x=>n.includes(x));
 const glyphs=[
 '<path d="M4 13V6h4v7m2 0V4h4v9m2 0V6h4v7M2 13h20v8H2zM9 17h6"/>',
 '<path d="M5 3h4v6l2 4v8H3v-8l2-4zM3 14h8m3-7h7v4a3.5 3.5 0 0 1-7 0zM17.5 15v6M15 21h5"/>',
 '<path d="M6 3h12c4 5 4 13 0 18H6C2 16 2 8 6 3zM4 7h16M4 17h16M9 3q-3 9 0 18m6-18q3 9 0 18"/>',
 '<path d="M4 19c-2-9 5-15 17-16-1 13-7 20-17 16zM2 22 16 8m-6 7v-5m0 5h5"/>',
 '<path d="M3 21h18m-16-1-2-8h18l-2 8M5 12a4 4 0 0 1 4-6 4 4 0 0 1 7 0 4 4 0 0 1 3 6M9 15v3m6-3v3"/>',
 '<path d="M4 7h16l1 14H3L4 7zm4 2V6a4 4 0 0 1 8 0v3"/>'];
 return `<span class="sf129-mark" data-tint="${i}">${i<0?esc(name.slice(0,2).toUpperCase()):`<svg width="35" height="35" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${glyphs[i]}</svg>`}</span>`;
}
function vendors(s,btn,labels){
 const list=s.context.suppliers,v=list.find(x=>x.id===s.vendorDetail),extra=v?`data-id="${esc(v.id)}"`:'';
 return `<div class="sf129-tools">${btn('new-supplier','+ Ajouter un fournisseur',true)}${btn('legacy-suppliers','Contacts et conditions de livraison')}</div>
 <div class="sf129-directory${v?' sf129-chosen':''}"><div class="sf129-book">
 <label class="sf129-query">${icon('search')}<input type="search" aria-label="Rechercher un fournisseur" placeholder="Rechercher un fournisseur" value="${esc(s.vendorFilter)}"></label>
 <div class="sf129-grid">${list.map(t=>`<button type="button" class="sf129-tile" data-op="supplier-detail" data-id="${esc(t.id)}" aria-pressed="${t===v}">${emblem(t.name)}<strong>${esc(t.name)}</strong><small>${(t.departments||[s.dep]).map(d=>esc(labels[d])).join(' · ')}</small></button>`).join('')}</div>
 <p data-no-vendors hidden>Aucun fournisseur trouvé.</p></div>
 ${v?`<section class="sf119-supplier-detail sf129-detail">${btn('supplier-list','‹ Fournisseurs')}<h2>${esc(v.name)}</h2><div data-contact-card>Lecture des coordonnées…</div>
 <div class="sf129-tools">${btn('edit-supplier','Nom et départements',false,extra)}${btn('supplier-articles','Articles de ce fournisseur',false,extra)}</div></section>`:''}</div>`;
}
function different(card){
 return (card.suggestions||[]).filter(a=>Object.hasOwn(contactLabels,a.key)&&a.key!=='order_email'&&a.value?.trim()&&a.value.trim().toLowerCase()!==(card[a.key]||'').trim().toLowerCase());
}
function bindVendors(node,s,actor){
 const search=node.querySelector('.sf129-query input');if(!search)return;
 search.oninput=()=>{
  s.vendorFilter=search.value;let count=0;
  node.querySelectorAll('.sf129-tile').forEach(t=>{t.hidden=!fold(t.textContent).includes(fold(search.value));if(!t.hidden)count++;});
  node.querySelector('[data-no-vendors]').hidden=!!count;
 };search.oninput();
 const el=node.querySelector('[data-contact-card]'),v=s.context.suppliers.find(x=>x.id===s.vendorDetail);
 if(!el||!v)return;
 const dep=s.dep,who=actor(),valid=()=>el.isConnected&&s.dep===dep&&who&&actor()===who&&s.vendorDetail===v.id;
 let busy=false;
 function show(card,msg='',readOnly=false){
  const proposals=different(card);
  el.innerHTML=`<dl>${Object.entries(contactLabels).map(([k,label])=>`<dt>${label}</dt><dd>${esc(card[k]||(k==='order_email'&&card.email?'E-mail de contact par défaut':'Non renseigné'))}</dd>`).join('')}</dl>
   <p role="status">${esc(msg)}</p>${readOnly?'<button class="btn ghost" data-retry>Réessayer</button>':'<button type="button" class="btn ghost" data-contact-edit>Modifier les coordonnées</button>'}
   ${proposals.length?`<div class="sf129-detected"><h3>Coordonnées relevées sur les bons</h3>${proposals.map((a,i)=>`<div><small>${esc(contactLabels[a.key])} · Bon ${esc(a.number||'')} du ${esc(a.day)}</small><strong>${esc(a.value)}</strong><button class="btn ghost" data-use="${i}">Vérifier</button></div>`).join('')}</div>`:''}`;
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
   <span>${count} table${count===1?'':'s'}${!r.active?' · Plan archivé':used==null?' · Réservations à vérifier':used===0?' · Aucune réservation à venir':` · ${used} réservation${used===1?'':'s'} en cours ou à venir`}</span></div></div>
   <div class="sf129-tools">${r.active&&can('can_manage_layouts')?button('edit-plan','Modifier le plan',r.id):''}${r.active&&can('can_manage_tables')?button('room-tables','Tables',r.id):''}${r.active?button('edit-room','Nom et ordre',r.id):''}
   ${locked?`<span class="sf129-locked">${icon('lock',18)} ${used==null?'Actualisez pour vérifier':'Plan utilisé'}</span>`:button('archive-room',r.active?'Archiver':'Réactiver',r.id)}</div></section>`;
 }).join('')||`<p>${s.archives?'Aucun plan archivé.':'Aucun plan actif.'}</p>`}</div>
 <p class="sf129-foot">${icon('archive',19)} Un plan archivé disparaît du service. Ses tables et son historique sont conservés. Vous pouvez le réactiver dans Archives.</p>`;
}

const api={icon,split,lunch,bindLunch,photoOK,uploadPhotos,vendors,bindVendors,different,rooms};
if(typeof module==="object"&&module.exports)module.exports=api;else root.stopflow129=api;
})(globalThis);
