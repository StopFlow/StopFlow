/* Product-first inventories, supplier offers and existing order approval circuit. */
(function(){
 'use strict';const M=window.stopflowOperationsModel;if(!M)return;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const labels={cuisine:'Cuisine',salle:'Salle',nettoyage:'Entretien & hygiène'};
 const S={dep:'salle',tab:'count',context:null,run:null,lines:[],notes:{},dirty:false,editEpoch:0,busy:false,search:'',category:'',message:'',error:false,documents:[],actor:'',intent:null,form:null};
 const allowed=(key,dep=S.dep)=>window.stopflow070CardNavigation?.hasPermission(key,dep);
 function actor(){try{return session?.authMode==='supabase'?session.id:'';}catch{return '';}}
 function identity(){if(window.stopflowEnvironment?.supabaseUrl!=='https://mmrdpyhoawwoplbzqwag.supabase.co'||window.stopflowEnvironment?.environment!=='development'||!actor())throw Error('PILOT_SESSION_REQUIRED');}
 async function rpc(action,payload={},request=null){identity();const extended=['catalogue','archive_product','restore_product','order_update'].includes(action)||(action==='receipt'&&['archive_product','restore_product','order_update'].includes(S.intent?.current?.action));const r=await supabaseClient.rpc(extended?'pilot_inventory':'pilot_operations',{p_action:action,p_request:request,p_payload:{department:S.dep,...payload}});if(r.error)throw r.error;return r.data;}
 let navigation=0,contextRequest=null;
 const purchases=window.stopflowPurchases?.create({
  op:S,allowed,actor,action:purchaseAction,open,refresh:render,restore:classic,
  read(previous){identity();return supabaseClient.rpc('pilot_purchase_snapshot',{p_previous:previous});},
  bindCard(node,s,who,vendor){
   // The existing card reads one authorised supplier. It does not need every
   // product and offer just to locate the supplier by ID.
   const binding=Object.create(s);
   if(!s.context?.suppliers.some(v=>v.id===vendor.id)){
    binding.context={suppliers:[{id:vendor.id,name:vendor.name}]};
   }
   window.stopflow129.bindVendors(node,binding,who);
  },
  switchVendor:(dep,id)=>window.stopflowOperations.openSupplier(dep,id)
 });
 function node(){let n=document.getElementById('sf100Operations');if(!n){n=document.createElement('section');n.id='sf100Operations';n.className='page hidden';document.querySelector('#app main.main').append(n);try{STOPFLOW_STABLE_PAGES.add(n.id);}catch{}}return n;}
 const visible=()=>node().classList.contains('hidden')===false;
 const product=id=>S.context?.products.find(x=>x.id===id);
 const offers=id=>S.context?.offers.filter(x=>x.product_id===id&&x.active&&S.context.suppliers.some(s=>s.id===x.supplier_id&&s.active))||[];
 const supplier=id=>S.context?.suppliers.find(x=>x.id===id);
 const key=()=>`stopflow-product-draft:${S.actor}:${S.dep}`;
 function touched(){S.dirty=true;S.editEpoch++;try{localStorage.setItem(key(),JSON.stringify({run:S.run,lines:S.lines,notes:S.notes}));}catch{S.message='Le stockage de secours est indisponible. Enregistrez le brouillon sur le serveur.';}updateNeed();let flag=node().querySelector('.sf100-draft');if(!flag){flag=document.createElement('p');flag.className='sf100-draft';flag.textContent='Modifications non enregistrées sur le serveur';node().querySelector('.sf100-tabs')?.after(flag);}}
 function initLines(){S.lines=[];S.countStarted=false;}
 function showMessage(text,error=false){S.message=text;S.error=error;const n=node().querySelector('[data-op-status]');if(n){n.textContent=text;n.classList.toggle('error',error);}}
 function errorText(e){return ({'40001':'Le document ou le catalogue a changé. Vos saisies sont conservées : relisez la version serveur avant de corriger.', '42501':'Vous ne disposez plus du droit nécessaire. Vos saisies sont conservées.', '23514':'Le comptage, le conditionnement ou l’adresse fournisseur reste à compléter.', '22023':'Le serveur a refusé ces valeurs. Vérifiez les nombres et la compatibilité des unités ; vos saisies sont conservées.',RECONCILIATION_REQUIRED:'Un envoi précédent reste à vérifier. Retrouvez son résultat avant une nouvelle action.'})[e?.code||e?.message]||'Résultat non confirmé. La même intention est conservée : utilisez Vérifier l’envoi.';}
 async function load(lazy=false){
  const who=actor(),dep=S.dep,token=navigation;
  const [context,meta]=await Promise.all([rpc('context'),S.tab==='articles'?rpc('catalogue'):null]);
  if(token!==navigation||who!==actor()||dep!==S.dep)throw Error('CATALOGUE_SCOPE_CHANGED');
  S.context=meta?{...context,origins:meta.origins||{}}:context;
  if(!lazy&&!purchases?.basic&&!purchases?.failed)purchases?.reset(true);
 }
 // Forms, orders and the classic screen need the full editable catalogue.
 // A normal purchase read never downloads it. Reject late completions.
 async function ensureContext(){
  if(S.context)return S.actor===actor()&&visible();
  const token=navigation,who=actor(),dep=S.dep,tab=S.tab;
  const current=()=>token===navigation&&who===actor()&&who===S.actor&&S.dep===dep&&S.tab===tab&&visible();
  if(!current())return false;
  try{
   if(!contextRequest){
    showMessage('Chargement des fiches de gestion…');
    const req=load(true).finally(()=>{if(contextRequest===req)contextRequest=null;});
    contextRequest=req;
   }
   await contextRequest;
   if(token===navigation&&S.actor===actor()&&S.message==='Chargement des fiches de gestion…')showMessage('');
   if(!current())return false;
   return true;
  }catch(e){if(current())showMessage(errorText(e),true);return false;}
 }
 async function classic(){
  const token=navigation;
  await ensureContext();
  if(token===navigation&&actor()===S.actor&&visible())render();
 }
 async function purchaseAction(kind,button){
  if(['new-product','edit-product','new-supplier','edit-supplier','new-offer','edit-offer','archive_product','restore_product','article-detail'].includes(kind)){
   const original=node().querySelector('#sf136-host')?.shadowRoot?.querySelector('main');
   if(!await ensureContext()||!original?.isConnected||!purchases.enabled())return;
   const id=button?.dataset.id;
   if((['edit-product','new-offer','archive_product','restore_product','article-detail'].includes(kind)&&!product(id))||
      (kind==='edit-offer'&&!S.context.offers.some(o=>o.id===id))||(kind==='edit-supplier'&&!supplier(id))){
    showMessage('Cette fiche a changé. Actualisez le catalogue.',true);return;
   }
  }
  if(kind==='article-detail')purchases.useClassic();
  return action(kind,button);
 }
 function syncActor(){const a=actor();if(a!==S.actor){S.actor=a;S.countStarted=false;S.lines=[];S.run=null;S.notes={};S.dirty=false;S.context=null;S.form=null;S.documentEdit=null;S.documents=[];}S.intent=new M.Intent(localStorage,`stopflow-product-intent:${a}:${S.dep}`);}
 async function open(dep,tab='count'){if(!labels[dep])return;const needed=tab==='articles'?'articles.manage':tab==='suppliers'?'suppliers.manage':tab==='documents'?'orders.manage':'inventory.use';if(!allowed(needed,dep)&&!(tab==='documents'&&allowed('inventory.use',dep)))return;
  if(visible()&&(S.dirty||S.form)&&dep!==S.dep&&!await stopflowDialogs.confirm('Quitter ce département ? Le brouillon local reste disponible.'))return;
  const token=++navigation;contextRequest=null;
  if(dep!==S.dep){S.lines=[];S.run=null;S.notes={};S.context=null;S.dirty=false;S.form=null;S.documentEdit=null;S.documents=[];S.search='';S.category='';S.message='';}S.dep=dep;try{syncActor();}catch{S.message='Le reçu local est illisible. Aucun nouvel envoi : conservez ce navigateur pour la récupération.';S.error=true;node();page('sf100Operations');render();return;}S.tab=tab;S.catalogDetail=null;S.vendorDetail=null;S.vendorFilter='';S.form=null;
  purchases?.reset();
  const shopping=tab==='articles'||tab==='suppliers';
  if(!S.error||!S.intent?.current){S.message='';S.error=false;}
  if(shopping)S.context=null;
  node();page('sf100Operations');
  try{
   const rescue=JSON.parse(localStorage.getItem(key())||'null');
   if(!S.lines.length){
    if(rescue){S.run=rescue.run;S.lines=rescue.lines;S.countStarted=true;S.notes=rescue.notes||{};S.dirty=true;S.message='Brouillon local retrouvé ; vérifiez puis enregistrez-le sur le serveur.';}
    else initLines();
   }
   if(shopping){
    const draft=JSON.parse(localStorage.getItem('stopflow-catalog-draft:'+S.actor+':'+S.dep)||'null');
    if(draft&&((tab==='articles'&&draft.kind!=='supplier')||(tab==='suppliers'&&draft.kind==='supplier')))S.form=draft;
   }
   render();
   if(purchases?.enabled())return;
   await load();
   if(tab==='documents'){
    const docs=await rpc('documents');
    if(token!==navigation||S.actor!==actor())return;
    S.documents=docs;
   }
   render();
  }catch(e){
   if(token!==navigation||S.actor!==actor())return;
   if(!node().querySelector('[data-op-status]'))render();
   showMessage(e.code==='PGRST202'?'Le parcours produits n’est pas encore installé sur ce pilote. Les anciens documents restent accessibles dans Historique.':errorText(e),true);
  }
 }
 function button(action,text,primary=false,extra=''){return `<button type="button" class="btn ${primary?'primary':'ghost'}" data-op="${action}" ${extra}>${text}</button>`;}
 function stockRow(line){const p=product(line.product_id);if(!p)return `<tr><td colspan="5">Produit à réconcilier : la saisie est conservée.</td></tr>`;return `<tr data-product="${p.id}"><th scope="row">${esc(p.name)}<small>${esc(p.category)}</small></th><td>${esc(p.unit)}</td><td><div class="sf100-stepper">${button('minus','−',false,`data-id="${p.id}" aria-label="Réduire ${esc(p.name)}"`)}<input inputmode="decimal" aria-label="Stock constaté ${esc(p.name)}" data-line="stock" data-id="${p.id}" value="${esc(line.stock)}" placeholder="À compter">${button('plus','+',false,`data-id="${p.id}" aria-label="Augmenter ${esc(p.name)}"`)}</div></td><td><input inputmode="decimal" aria-label="Stock souhaité ${esc(p.name)}" data-line="target" data-id="${p.id}" value="${esc(line.target)}"></td><td data-need="${p.id}">${M.need(line)===null?'Non compté':M.format(M.need(line))}</td></tr>`;}
 function count(){const resume=`<label>Reprendre un brouillon<select data-resume><option value="">Choisir</option>${S.context.runs.filter(r=>r.phase==='draft').map((r,i)=>`<option value="${r.id}">Brouillon ${i+1} · ${new Date(r.updated_at).toLocaleDateString('fr-BE')}</option>`).join('')}</select></label>`;
 if(!S.countStarted&&!S.lines.length&&!S.run)return `<section class="sf120-count-start"><h2>Compter les articles</h2><p>Choisissez les produits du catalogue, puis renseignez les quantités que vous avez devant vous.</p>${button('new-count','＋ Créer un inventaire',true)}</section>${resume}`;
 const query=String(S.search||'').trim();const products=S.context.products.filter(p=>p.active&&(!query||window.stopflowReceiptsModel.matches(p,offers(p.id),S.context.suppliers,query)));return `<div class="sf120-product-picker"><label>Ajouter un article<input data-count-search type="search" value="${esc(S.search)}" placeholder="Nom ou référence du catalogue" autocomplete="off"></label><div class="sf120-product-results">${products.slice(0,30).map(p=>button('select-product',`<span><strong>${esc(p.name)}</strong><small>${esc(offers(p.id).map(o=>o.supplier_reference).filter(Boolean).join(' · '))} · ${esc(p.unit)}</small></span><span>${S.lines.some(l=>l.product_id===p.id)?'Déjà compté ↗':'＋'}</span>`,false,`data-id="${p.id}"`)).join('')||'<p>Aucun article accessible ne correspond.</p>'}</div></div>${resume}<h2>Articles de cet inventaire (${S.lines.length})</h2><div class="sf100-scroll"><table class="sf120-count-table" data-sf73-keep-table="1"><thead><tr><th>Article / unité</th><th>Quantité comptée</th><th>Commentaire</th><th></th></tr></thead><tbody>${S.lines.map(l=>{const p=product(l.product_id);if(!p)return `<tr><td>Article indisponible : saisie conservée</td></tr>`;return `<tr data-product="${p.id}"><th>${esc(p.name)}<small>${esc(p.unit)}</small></th><td><div class="sf100-stepper">${button('minus','−',false,`data-id="${p.id}" aria-label="Réduire ${esc(p.name)}"`)}<input inputmode="decimal" aria-label="Quantité comptée ${esc(p.name)}" data-line="stock" data-id="${p.id}" value="${esc(l.stock)}" placeholder="Non compté">${button('plus','+',false,`data-id="${p.id}" aria-label="Augmenter ${esc(p.name)}"`)}</div></td><td class="sf120-count-note"><input data-line="note" data-id="${p.id}" aria-label="Commentaire ${esc(p.name)}" maxlength="400" value="${esc(l.note||'')}"><details><summary>Stock souhaité et besoin</summary><input data-line="target" data-id="${p.id}" inputmode="decimal" value="${esc(l.target)}" aria-label="Stock souhaité ${esc(p.name)}"><span data-need="${p.id}">${M.need(l)===null?'Non compté':M.format(M.need(l))}</span></details></td><td>${button('remove-product','Retirer',false,`data-id="${p.id}"`)}</td></tr>`;}).join('')}</tbody></table></div>${!S.lines.length?'<p>Recherchez puis touchez un article pour commencer.</p>':''}<div class="sf100-actions">${button('save','Enregistrer le brouillon',true,S.lines.length?'':'disabled')}${button('offers','Choisir les fournisseurs',false,S.lines.length?'':'disabled')}${button('new-count','Créer un autre inventaire')}</div><p>Vide signifie non compté. Zéro est une quantité comptée. Aucun fournisseur n’est requis pour sauvegarder.</p>`;}
 function suppliersStep(){return `<p>Choix habituels proposés. Les prix sont comparés uniquement pour la même unité et la même base HT ou TTC.</p>${S.lines.filter(l=>M.need(l)!==0n).map(l=>{const p=product(l.product_id);if(!p)return '';const list=offers(p.id),best=M.cheapest(p,list),choice=list.find(o=>o.id===l.offer_id),buy=choice&&M.purchase(p,choice,l);return `<section class="sf100-offer"><h3>${esc(p.name)} <small>Besoin : ${M.need(l)===null?'à compter':M.format(M.need(l))+' '+esc(p.unit)}</small></h3><label>Offre retenue<select data-offer="${p.id}"><option value="">À définir</option>${list.map(o=>{const v=M.offer(p,o);return `<option value="${o.id}" ${o.id===l.offer_id?'selected':''}>${esc(supplier(o.supplier_id)?.name)} · ${esc(o.pack_quantity??'?')} ${esc(o.pack_unit??'')} · ${esc(o.pack_price??'?')} € ${esc(o.price_basis||'base à préciser')}${best.has(o.id)?' · meilleur prix comparable':''}${v?' · '+v.price.toFixed(2)+' €/'+esc(p.unit):' · à compléter'}</option>`;}).join('')}</select></label>${buy?`<p><b>${buy.packs} conditionnement(s)</b> = ${buy.ordered} ${esc(p.unit)} · besoin ${buy.need} · ${buy.total.toFixed(2)} € ${esc(choice.price_basis)}</p>`:''}</section>`;}).join('')}${S.context.suppliers.filter(s=>S.lines.some(l=>offers(l.product_id).some(o=>o.id===l.offer_id&&o.supplier_id===s.id))).map(s=>`<label>Note pour ${esc(s.name)}<textarea data-vendor-note="${s.id}" maxlength="2000">${esc(S.notes[s.id]||'')}</textarea><small>Destinataire : ${esc(s.order_email||'à compléter dans Fournisseurs')}</small></label>`).join('')}<div class="sf100-actions">${button('count','Retour au comptage')}${button('save','Enregistrer le brouillon')}${button('prepare','Préparer les commandes',true)}</div><p>Cette action prépare des bons Brouillon. Elle n’envoie aucun e-mail et ne valide aucune commande.</p>`;}
 function catalogue(){
 const vendors=S.context.suppliers.filter(v=>v.active!==false);
 if(S.catalogSupplier&&!vendors.some(v=>v.id===S.catalogSupplier))S.catalogSupplier='';
 const C=window.stopflowCentralCatalogue,rows=C.rows(S.context).filter(x=>(S.showRetired||x.product.active)&&(!S.catalogSupplier||x.supplier.id===S.catalogSupplier)&&(!S.catalogUnit||x.unit===S.catalogUnit)&&C.match(x,S.catalogQuery||''));C.sort(rows,S.catalogSort||'az');
 return `<div class="sf100-actions">${allowed('articles.manage')?button('new-product','＋ Ajouter un article',true)+button('show-retired',S.showRetired?'Masquer les articles retirés':'Afficher les articles retirés')+button('legacy-articles','Catalogue historique'):''}</div><div class="sf119-catalog-filters"><label>Rechercher un article<input type="search" data-catalog="catalogQuery" value="${esc(S.catalogQuery||'')}" placeholder="Référence ou intitulé"></label><label>Fournisseur<select data-catalog="catalogSupplier"><option value="">Tous</option>${vendors.map(v=>`<option value="${v.id}" ${S.catalogSupplier===v.id?'selected':''}>${esc(v.name)}</option>`).join('')}</select></label><label>Unité<select data-catalog="catalogUnit"><option value="">Toutes</option>${[...new Set(C.rows(S.context).map(x=>x.unit))].map(u=>`<option ${S.catalogUnit===u?'selected':''}>${esc(u)}</option>`).join('')}</select></label><label>Trier<select data-catalog="catalogSort">${[['az','A–Z'],['price','Prix croissant'],['price-desc','Prix décroissant']].map(([v,t])=>`<option value="${v}" ${S.catalogSort===v?'selected':''}>${t}</option>`).join('')}</select></label></div><div class="sf119-ledger"><table><thead><tr><th>Référence</th><th>Article / Fournisseur</th><th>Dernier prix</th><th></th></tr></thead><tbody>${rows.map(x=>`<tr><td class="sf119-ref">${esc(x.offer?.supplier_reference||'—')}</td><td>${button('article-detail',esc(x.product.name),false,`data-id="${x.product.id}" data-offer="${x.offer?.id||''}"`)}<small>${esc(x.supplier?.name||'Sans offre fournisseur')} · ${origin(x.product.id)}${x.product.active?'':' · Retiré du catalogue'}</small></td><td>${esc(C.price(x.offer))}<small>${x.offer?.price_date?esc(C.date(x.offer.price_date)):'Pas de prix confirmé'}</small></td><td>${button('article-detail','›',false,`data-id="${x.product.id}" data-offer="${x.offer?.id||''}" aria-label="Ouvrir ${esc(x.product.name)}"`)}</td></tr>`).join('')||'<tr><td colspan="4">Aucun article ne correspond.</td></tr>'}</tbody></table></div>`;
 }
 function origin(id){return (S.context.origins?.[id]==='receipt'||S.context.offers.some(o=>o.product_id===id&&o.price_source))?'Issu d’un bon':'Créé manuellement';}
 function articleDetail(){const p=product(S.catalogDetail.product),o=S.context.offers.find(x=>x.id===S.catalogDetail.offer),v=o&&supplier(o.supplier_id),C=window.stopflowCentralCatalogue,review=C.reviewHistory(S.catalogHistory?.history||[],o);const scans=S.catalogHistory&&C.scanPanel(S.catalogHistory,o,(allowed('inventory.use')||allowed('orders.manage'))?id=>button('source-document','Ouvrir le document',false,`data-id="${esc(id)}"`):null,S.catalogDetail.priceYear);return `<section class="sf119-article-detail">${button('catalogue-list','‹ Articles')}<h2>${esc(p.name)}</h2><p class="sf121-origin">${origin(p.id)}${p.active?'':' · Retiré du catalogue'}</p><p>Réf. ${esc(o?.supplier_reference||'à renseigner')} · ${esc(v?.name||'Sans fournisseur')} · ${esc(C.price(o))}</p><p>${esc(o?.characteristics?.receipt_description||'')}${o?.pack_quantity&&o.pack_quantity!==1?' · '+esc(o.pack_quantity+' '+o.pack_unit):''}</p>
${scans||''}
${scans&&!review.sources.length?'':`${scans?'<details><summary>Tous les documents et contrôles de prix</summary>':''}${!S.catalogHistory?'<p role="status">Chargement de l’historique…</p>':S.catalogHistory.error?'<p>Historique indisponible.</p>'+button('reload-price-history','Réessayer'):scans?'':C.chart(S.catalogHistory.history||[],o)}${S.catalogHistory?.history?.length?`<h3>Documents concernés</h3>${review.sources.map(h=>`<p>${esc(C.date(h.price_date))} · N° ${esc(h.document_number||'sans numéro')} · ${esc(C.price({...h,price_basis:h.basis}))}${review.status.has(h)?'<small> · '+esc(review.status.get(h))+'</small>':''}${h.original_accessible?button('source-document','Ouvrir la réception',false,`data-id="${esc(h.document_id)}"`):'<small>Consultation du document selon vos droits</small>'}</p>`).join('')}`:''}${scans?'</details>':''}`}
<div class="sf100-actions">${button('edit-product','Modifier la fiche',false,`data-id="${p.id}"`)}${allowed('articles.manage')?button(p.active?'archive_product':'restore_product',p.active?'Retirer du catalogue':'Restaurer la fiche',false,`data-id="${p.id}"`):''}${button('new-offer','Ajouter une offre',false,`data-id="${p.id}"`)}${o?button('edit-offer','Modifier l’offre',false,`data-id="${o.id}"`):''}${v&&allowed('suppliers.manage')?button('supplier-detail','Voir le fournisseur',false,`data-id="${v.id}"`):''}</div><details><summary>Toutes les offres et fonctions existantes</summary>${offers(p.id).map(x=>`<p>${esc(supplier(x.supplier_id)?.name)} · ${esc(C.price(x))}${button('prefer',p.preferred_offer_id===x.id?'Habituel ✓':'Retenir habituellement',false,`data-id="${x.id}" data-product-id="${p.id}"`)}${button('prices','Prix & équivalences',false,`data-id="${x.id}"`)}</p>`).join('')}</details></section>`;}

 async function catalogHistory(){const detail=S.catalogDetail,actor=S.actor,dep=S.dep;S.catalogHistory=null;render();if(!detail.offer){S.catalogHistory={history:[]};render();return;}try{const out=await supabaseClient.rpc('pilot_documents',{p_action:'history',p_request:null,p_payload:{department:dep,id:detail.offer}});if(out.error)throw out.error;if(actor!==S.actor||dep!==S.dep||S.catalogDetail!==detail)return;if(!Array.isArray(out.data?.history))throw Error('INVALID_HISTORY');S.catalogHistory=out.data;}catch{if(S.catalogDetail===detail)S.catalogHistory={error:true};}render();}
 function vendorList(){return window.stopflow129.vendors(S,button,labels);}
 function orderEditor(){const e=S.documentEdit;return `<section class="sf121-order-edit"><h2>Modifier le brouillon · ${esc(e.order.supplier)}</h2><p>Aucun envoi. Les prix et références du bon restent conservés.</p>${e.snapshot.lines.map(l=>`<label>${esc(l.name)} · réf. ${esc(l.reference||'—')}<span>${esc(l.pack_quantity)} ${esc(l.pack_unit)} par colis</span><input data-order-pack="${esc(l.key)}" inputmode="numeric" value="${esc(e.packs[l.key])}"></label>`).join('')}<label>Note au fournisseur<textarea data-order-note maxlength="2000">${esc(e.note)}</textarea></label><div class="sf100-actions">${button('order-edit-save','Enregistrer le brouillon',true)}${button('order-edit-reload','Relire la version serveur')}${button('order-edit-cancel','Retour aux commandes')}</div></section>`;}
 function documents(){if(S.documentEdit)return orderEditor();return `${button('refresh-documents','Actualiser')}${button('legacy-history','Historique existant')}<p>Les bons restent dans le circuit existant. Préparer un e-mail ouvre un brouillon sans envoyer ni joindre automatiquement le PDF.</p><div class="sf100-document-grid">${S.documents.map(d=>{const o=d.order;return `<section class="sf100-offer"><h3>${esc(o.number||'Bon brouillon')} · ${esc(o.supplier)} <small>${esc(o.status)}</small></h3><time>${new Date(o.inventory_at||o.created_at).toLocaleString('fr-BE',{dateStyle:'short',timeStyle:'short'})}</time>${d.snapshot.lines.map(l=>`<p>${esc(l.name)} · besoin ${l.need} ${esc(l.unit)} → <b>${l.packs} × ${l.pack_quantity} ${esc(l.pack_unit)}</b> = ${l.ordered} ${esc(l.unit)} · ${Number(l.total).toFixed(2)} € ${esc(l.basis)}</p>`).join('')}<p>${esc(o.note)}</p><div class="sf100-actions">${o.status==='Brouillon'&&d.snapshot.format==='inventory-reference-v1'&&(allowed('orders.manage')||o.author_id===actor())?button('order-edit','Modifier le brouillon',false,`data-id="${o.id}"`):''}${button('pdf','PDF : aperçu et téléchargement',false,`data-id="${o.id}"`)}${button('email','Préparer un e-mail',false,`data-id="${o.id}"`)}${o.status==='Brouillon'?button('submit','Transmettre au responsable',true,`data-id="${o.id}"`):''}${o.status==='À valider'&&allowed('orders.manage')?button('validate','Valider le bon',true,`data-id="${o.id}"`):''}${o.status==='Validé'&&allowed('orders.manage')?button('ordered','Marquer commandé manuellement',false,`data-id="${o.id}"`):''}${o.status!=='Annulé'&&allowed('orders.manage')?button('cancel','Annuler le bon',false,`data-id="${o.id}"`):''}</div></section>`;}).join('')||'<p>Aucun nouveau bon pour ce département.</p>'}</div>`;}
 function field(label,name,value='',type='text',required=true){return `<label><span class="sf100-field-caption">${label}${required?'<span class="sf100-required" aria-hidden="true"> *</span>':''}</span><input name="${name}" value="${esc(value)}" type="${type}" ${required?'required':''} ${type==='number'?'min="0" step="0.001"':''}></label>`;}
 function form(){const f=S.form,p=f.data;return `<form id="sf100Edit"><h2 class="sf101-route-title">${{product:'Fiche article',offer:'Offre fournisseur',supplier:'Fournisseur'}[f.kind]}</h2>${f.kind==='product'?field('Nom','name',p.name)+field('Catégorie','category',p.category,'text',false)+field('Unité de stock','unit',p.unit)+field('Stock souhaité','target',p.target??0,'number'):f.kind==='supplier'?field('Nom','name',p.name)+field('E-mail de commande','order_email',p.order_email,'email',false)+`<fieldset><legend>Départements desservis</legend>${Object.entries(labels).map(([d,t])=>`<label class="sf102-check"><input type="checkbox" name="departments" value="${d}" ${(p.departments||[S.dep]).includes(d)?'checked':''} ${d===S.dep?'aria-description="Département de cette fiche"':''}> ${esc(t)}</label>`).join('')}</fieldset><p>Une seule identité. Les rattachements ne donnent aucun droit et ne déplacent aucun stock.</p>`:`<label><span>Fournisseur<span class="sf100-required"> *</span></span><select name="supplier_id" required><option value="">Choisir</option>${S.context.suppliers.filter(s=>s.active).map(s=>`<option value="${s.id}" ${s.id===p.supplier_id?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label>${field('Référence fournisseur','supplier_reference',p.supplier_reference,'text',false)}${field('Quantité du conditionnement','pack_quantity',p.pack_quantity,'number')}${field('Unité du conditionnement','pack_unit',p.pack_unit)}${field('Prix du conditionnement (€)','pack_price',p.pack_price,'number')}<label><span>Base du prix<span class="sf100-required"> *</span></span><select name="price_basis" required><option value="">Choisir explicitement</option><option ${p.price_basis==='HT'?'selected':''}>HT</option><option ${p.price_basis==='TTC'?'selected':''}>TTC</option></select></label>`}<div class="sf100-actions"><button class="btn primary" type="submit">Enregistrer</button>${button('cancel-form','Annuler')}</div></form>`;}
 function formWorkspace(){const f=S.form;if(f.kind!=='product')return form();const p=product(f.data.id);if(!p)return form()+'<p>Enregistrez la fiche pour ajouter ses offres fournisseurs.</p>';const list=offers(p.id),best=M.cheapest(p,list),retained=list.find(o=>o.id===p.preferred_offer_id),v=retained&&supplier(retained.supplier_id);return `<div class="sf100-article-workspace"><div>${form()}<section class="sf100-offer"><h2>Offres fournisseurs</h2><p>Un produit, plusieurs offres. Le choix habituel reste explicite.</p><div class="sf100-scroll"><table data-sf73-keep-table="1"><thead><tr><th>Fournisseur</th><th>Conditionnement</th><th>Prix</th><th>Comparable</th><th>Choix</th></tr></thead><tbody>${list.map(o=>{const c=M.offer(p,o);return `<tr><th>${esc(supplier(o.supplier_id)?.name)}${best.has(o.id)?'<small>Meilleur prix comparable</small>':''}</th><td>${esc(o.pack_quantity??'?')} ${esc(o.pack_unit||'')}</td><td>${esc(o.pack_price??'?')} € ${esc(o.price_basis||'base inconnue')}</td><td>${c?c.price.toFixed(2)+' €/'+esc(p.unit):'Non comparable'}</td><td>${button('prefer',retained?.id===o.id?'Retenu ✓':'Retenir',false,`data-id="${o.id}" data-product-id="${p.id}"`)}${button('prices','Prix & équivalences',false,`data-id="${o.id}"`)}${button('edit-offer','Modifier',false,`data-id="${o.id}"`)}</td></tr>`;}).join('')}</tbody></table></div>${button('new-offer','+ Ajouter une offre',false,`data-id="${p.id}"`)}</section></div><aside class="sf100-offer"><h2>Fiche fournisseur</h2>${v?`<h3>${esc(v.name)}</h3><p>E-mail des commandes</p><p>${esc(v.order_email||'À compléter')}</p>${allowed('suppliers.manage')?button('edit-supplier','Modifier le fournisseur',false,`data-id="${v.id}"`):''}`:'<p>Retenez une offre pour consulter son fournisseur.</p>'}<p>L’adresse de commande appartient à la fiche fournisseur.</p></aside></div>`;}
 let catalogueMark=null;
 function markCatalogue(b){
  const scroll=[];
  for(let n=node();n;n=n.parentElement)scroll.push([n,n.scrollTop,n.scrollLeft]);
  catalogueMark={scroll,id:b.dataset.id,offer:b.dataset.offer,token:navigation};
 }
 function restoreCatalogue(){
  const m=catalogueMark;catalogueMark=null;
  if(!m||m.token!==navigation||S.actor!==actor())return;
  const target=[...node().querySelectorAll('[data-op="article-detail"]')].find(x=>x.dataset.id===m.id&&x.dataset.offer===m.offer);
  target?.focus({preventScroll:true});
  for(const [n,y,x] of m.scroll)if(n.isConnected){n.scrollTop=y;n.scrollLeft=x;}
 }
 function render(){
  const n=node();
  purchases?.unmount();
  const useBook=purchases?.prepare();
  const controls=useBook?'<details class="sf136-operations" style="margin:8px 0 12px"><summary style="cursor:pointer;color:#27497b;padding:8px 0;font-weight:650">Inventaire, commandes et historique</summary>':'';
  n.innerHTML=`<header class="sf100-heading"><button class="btn ghost" type="button" data-op="back">← ${S.returnInventory?'Inventaire':esc(labels[S.dep])}</button><h1>${esc(S.form?({product:'Fiche article',offer:'Offre fournisseur',supplier:'Fournisseur'})[S.form.kind]:{count:'Inventaire',offers:'Choisir les fournisseurs',articles:'Articles',suppliers:'Fournisseurs',documents:'Commandes & validations'}[S.tab])}</h1><span>${esc(labels[S.dep])}</span></header>${controls}${useBook?'':button('menu','Menu inventaire',false,'aria-controls="sf142Tabs" aria-expanded="false"')}<nav id="sf142Tabs" class="sf100-tabs" aria-label="Parcours inventaire">${allowed('inventory.use')?button('count','Compter les articles')+button('offers','Choisir les fournisseurs'):''}${button('documents','Commandes')}${allowed('articles.manage')?button('articles','Articles'):''}${allowed('suppliers.manage')?button('suppliers','Fournisseurs'):''}${button('legacy-history','Historique')}</nav>${useBook?'</details>':(purchases?.failed||purchases?.basic)&&['articles','suppliers'].includes(S.tab)&&!S.form?(purchases.failed?'<p role="status">Analyse indisponible. Le catalogue classique reste accessible.</p>':'')+button('purchase-reopen',purchases.failed?'Réessayer l’analyse':'Retour aux achats'):''}<p data-op-status role="status" class="${S.error?'error':''}">${esc(S.message)}</p>${S.error&&!S.intent?.current?button('reload-current','Relire la version serveur'):''}${S.intent?.current?`<div class="sf100-alert">Un envoi doit être réconcilié. Les nouvelles saisies sont conservées. ${button('reconcile','Vérifier l’envoi')} ${button('retry','Reprendre le même envoi')}</div>`:''}${S.run?.phase==='prepared'&&['count','offers'].includes(S.tab)&&!S.form?'<p>Bons préparés. Utilisez Nouveau comptage pour recommencer.</p>':''}${S.dirty?'<p class="sf100-draft">Inventaire en cours · Modifications non enregistrées sur le serveur</p>':''}${useBook?'<div id="sf136-host" style="display:block;min-width:0"><p role="status">Lecture des prix et des factures…</p></div>':S.context?(S.form?formWorkspace():S.catalogDetail&&S.tab==='articles'?articleDetail():({count,offers:suppliersStep,articles:catalogue,suppliers:vendorList,documents})[S.tab]()):'<p>Chargement du catalogue…</p>'}`;if(useBook)purchases.mount(n.querySelector('#sf136-host'));
  if(!useBook&&S.catalogDetail&&S.tab==='articles'&&!S.form){
  window.stopflowCentralCatalogue.bindPriceCharts(n);
  const year=n.querySelector('[data-sf119-year]');
  if(year)year.onchange=()=>{S.catalogDetail.priceYear=year.value;render();n.querySelector('[data-sf119-year]')?.focus({preventScroll:true});};
 }n.querySelectorAll('[data-op]').forEach(b=>{b.onclick=()=>action(b.dataset.op,b);if(['count','offers','documents'].includes(b.dataset.op)&&b.dataset.op===S.tab)b.setAttribute('aria-current','step');});n.querySelectorAll('[data-catalog]').forEach(i=>i.oninput=()=>{const pos=i.selectionStart;S[i.dataset.catalog]=i.value;render();const next=n.querySelector('[data-catalog="'+i.dataset.catalog+'"]');next?.focus({preventScroll:true});try{next.setSelectionRange(pos,pos);}catch{}});n.querySelectorAll('[data-line]').forEach(i=>i.oninput=()=>{const l=S.lines.find(l=>l.product_id===i.dataset.id);l[i.dataset.line]=i.value;touched();});n.querySelectorAll('[data-offer]').forEach(i=>i.onchange=()=>{S.lines.find(l=>l.product_id===i.dataset.offer).offer_id=i.value||null;touched();render();});n.querySelectorAll('[data-vendor-note]').forEach(i=>i.oninput=()=>{S.notes[i.dataset.vendorNote]=i.value;touched();});n.querySelectorAll('[data-filter]').forEach(i=>i.onchange=()=>{S[i.dataset.filter]=i.value;render();});const search=n.querySelector('[data-count-search]');if(search)search.oninput=()=>{const pos=search.selectionStart;S.search=search.value;render();const next=node().querySelector('[data-count-search]');next?.focus({preventScroll:true});try{next.setSelectionRange(pos,pos);}catch{}};n.querySelectorAll('[data-order-pack]').forEach(i=>i.oninput=()=>{S.documentEdit.packs[i.dataset.orderPack]=i.value;S.documentEdit.epoch++;localStorage.setItem('stopflow-order-edit:'+S.actor+':'+S.documentEdit.order.id,JSON.stringify(S.documentEdit));});const on=n.querySelector('[data-order-note]');if(on)on.oninput=()=>{S.documentEdit.note=on.value;S.documentEdit.epoch++;localStorage.setItem('stopflow-order-edit:'+S.actor+':'+S.documentEdit.order.id,JSON.stringify(S.documentEdit));};const resume=n.querySelector('[data-resume]');if(resume)resume.onchange=()=>resumeRun(resume.value);if(!useBook&&S.tab==='suppliers'&&S.context&&!S.form)window.stopflow129.bindVendors(n,S,actor);const edit=n.querySelector('#sf100Edit');if(edit){edit.onsubmit=saveForm;edit.oninput=()=>{const fd=new FormData(edit);Object.assign(S.form.data,Object.fromEntries(fd));if(S.form.kind==='supplier')S.form.data.departments=fd.getAll('departments');try{localStorage.setItem('stopflow-catalog-draft:'+S.actor+':'+S.dep,JSON.stringify(S.form));}catch{showMessage('Le secours local est indisponible. Gardez ce formulaire ouvert.',true);}};}}
 function updateNeed(){for(const l of S.lines){const n=node().querySelector(`[data-need="${l.product_id}"]`);if(n)n.textContent=M.need(l)===null?'Non compté':M.format(M.need(l));}}
 function versions(){return Object.fromEntries([...S.context.products,...S.context.offers,...S.context.suppliers].map(x=>[x.id,x.version]));}
 function inventoryPayload(){return {id:S.run?.id||crypto.randomUUID(),version:S.run?.revision??null,lines:structuredClone(S.lines),notes:structuredClone(S.notes),versions:versions()};}
 async function write(kind,payload){if(S.busy)throw Error('BUSY');S.busy=true;const generation=S.editEpoch,who=S.actor,scope=S.dep,receipt=S.intent;let intent;
  try{
   showMessage('Enregistrement en cours…');
   intent=receipt.begin(kind,{department:S.dep,...payload},crypto.randomUUID());
   const same=()=>who===actor()&&scope===S.dep&&receipt===S.intent;
   const result=await rpc(kind,intent.payload,intent.id);
   if(!same())return null;
   // Après l’accusé de réception, un échec de relecture ne justifie jamais un nouvel identifiant.
   intent.uncertain=true;receipt.save();
   const inventory=['inventory_save','prepare'].includes(kind);
   if(inventory){
    const read=await rpc('inventory_read',{id:result.id});
    if(!same())return null;
    if(read.revision!==result.revision||JSON.stringify(read.payload)!==JSON.stringify(result.payload))throw Error('READ_NOT_CONFIRMED');
    S.run=read;
    if(generation===S.editEpoch){localStorage.removeItem(key());S.dirty=false;}else touched();
   }
   await load();if(!same())return null;
   receipt.clear();
   showMessage(inventory&&generation!==S.editEpoch?'Version envoyée confirmée. Enregistrez aussi vos dernières modifications.':'Enregistrement confirmé et relu sur le serveur.');
   return result;
  }catch(e){if(intent)receipt.fail(e);if(who===actor()&&scope===S.dep){showMessage(errorText(e),true);render();}throw e;}finally{S.busy=false;}}
 async function resumeRun(id){if(!id)return;if(S.dirty&&!await stopflowDialogs.confirm('Relire ce brouillon serveur ? Les saisies actuelles restent dans le secours local.'))return;try{const r=await rpc('inventory_read',{id});S.run=r;S.lines=r.payload.lines;S.notes=r.payload.notes||{};S.dirty=false;render();}catch(e){showMessage(errorText(e),true);}}
 async function saveForm(e){e.preventDefault();if(S.busy)return;const fd=new FormData(e.target),data=Object.fromEntries(fd),f=S.form;if(f.kind==='supplier')data.departments=fd.getAll('departments');try{await write(f.kind,{...f.data,...data});localStorage.removeItem('stopflow-catalog-draft:'+S.actor+':'+S.dep);S.form=null;render();}catch{}}
 async function action(kind,b={dataset:{}}){if(S.busy)return;try{
  if(kind==='menu'){
   const expanded=b.getAttribute('aria-expanded')!=='true';
   b.setAttribute('aria-expanded',String(expanded));
   b.textContent=expanded?'Masquer le menu':'Menu inventaire';return;
  }
  if(kind==='purchase-reopen'||kind==='purchase-reload'){
   if(S.intent?.current||S.form||S.busy)return showMessage('Terminez la saisie ou la vérification en cours.',true);
   navigation++;contextRequest=null;S.context=null;
   S.catalogDetail=null;S.catalogHistory=null;purchases?.reset(true);render();return;
  }
  if(kind==='reload-current'){if(S.intent?.current)return showMessage('Vérifiez d’abord l’envoi en attente.',true);if(S.form){if(!await stopflowDialogs.confirm('Relire la fiche serveur et remplacer les champs affichés ? Aucun enregistrement ne sera effectué.'))return;await load();const f=S.form;const value=f.kind==='product'?product(f.data.id):f.kind==='supplier'?supplier(f.data.id):S.context.offers.find(o=>o.id===f.data.id);if(!value)return showMessage('Cette fiche n’est plus accessible. Le brouillon est conservé.',true);S.form.data=structuredClone(value);localStorage.removeItem('stopflow-catalog-draft:'+S.actor+':'+S.dep);showMessage('Version serveur relue. Vous pouvez corriger puis enregistrer.');render();}else if(S.run?.phase==='draft')await resumeRun(S.run.id);else{await load();render();}return;}
  if(kind==='article-detail'){markCatalogue(b);S.catalogDetail={product:b.dataset.id,offer:b.dataset.offer};await catalogHistory();return;}
  if(kind==='reload-price-history'){await catalogHistory();return;}
  if(kind==='catalogue-list'){S.catalogDetail=null;S.catalogHistory=null;render();restoreCatalogue();return;}
  if(kind==='supplier-detail'){if(!allowed('suppliers.manage'))return;S.tab='suppliers';S.vendorDetail=b.dataset.id;render();return;}
  if(kind==='supplier-list'){S.vendorDetail=null;render();return;}
  if(kind==='supplier-articles'){if(!allowed('articles.manage'))return;S.catalogSupplier=b.dataset.id;S.catalogQuery='';S.catalogUnit='';S.showRetired=false;S.tab='articles';S.catalogDetail=null;render();return;}
  if(kind==='source-document'){if(!allowed('inventory.use')&&!allowed('orders.manage'))return;await stopflowReceipts.open(S.dep,'receipt');await stopflowReceiptReading.resume(b.dataset.id);return;}
  if(kind==='prices'){return window.stopflowReceipts.open(S.dep,'prices',b.dataset.id);}
  if(kind==='back'&&S.returnInventory){if(S.form&&!await stopflowDialogs.confirm('Quitter la fiche ? Les champs restent dans le secours local.'))return;S.returnInventory=false;return stopflowInventory.resume();}
  if(kind==='show-retired'){S.showRetired=!S.showRetired;render();return;}
  if(kind==='archive_product'||kind==='restore_product'){if(!allowed('articles.manage'))return;const p=product(b.dataset.id);if(!p)return;if(!await stopflowDialogs.confirm(kind==='archive_product'?'Retirer '+p.name+' du catalogue courant ? Ses bons, inventaires et prix sont conservés.':'Restaurer cette fiche dans le catalogue ?'))return;await write(kind,{id:p.id,version:p.version});S.catalogDetail=null;S.catalogHistory=null;render();return;}
  if(kind==='order-edit'){const d=S.documents.find(d=>d.order.id===b.dataset.id);if(!d)return;const saved=JSON.parse(localStorage.getItem('stopflow-order-edit:'+S.actor+':'+d.order.id)||'null');S.documentEdit=saved||{...structuredClone(d),packs:Object.fromEntries(d.snapshot.lines.map(l=>[l.key,String(l.packs)])),note:d.order.note,epoch:0};render();return;}
  if(kind==='order-edit-cancel'){if(S.intent?.current)return showMessage('Vérifiez d’abord l’envoi précédent. Vos modifications restent disponibles.',true);S.documentEdit=null;render();return;}
  if(kind==='order-edit-reload'){if(!await stopflowDialogs.confirm('Relire le brouillon serveur et remplacer les champs affichés ?'))return;const id=S.documentEdit.order.id;S.documents=await rpc('documents');localStorage.removeItem('stopflow-order-edit:'+S.actor+':'+id);const d=S.documents.find(d=>d.order.id===id);S.documentEdit={...structuredClone(d),packs:Object.fromEntries(d.snapshot.lines.map(l=>[l.key,String(l.packs)])),note:d.order.note,epoch:0};render();return;}
  if(kind==='order-edit-save'){const e=S.documentEdit,epoch=e.epoch;const out=await write('order_update',{id:e.order.id,version:e.order.revision,lines:Object.entries(e.packs).map(([key,packs])=>({key,packs})),note:e.note});if(!out)return;S.documents=await rpc('documents');if(e.epoch===epoch){localStorage.removeItem('stopflow-order-edit:'+S.actor+':'+e.order.id);S.documentEdit=null;}else{e.order.revision=out.revision;localStorage.setItem('stopflow-order-edit:'+S.actor+':'+e.order.id,JSON.stringify(e));showMessage('Enregistrement confirmé ; vos modifications récentes restent à enregistrer.');}render();return;}
  if(kind==='back'){if((S.dirty||S.form)&&!await stopflowDialogs.confirm('Quitter le comptage ? Votre secours local sera conservé.'))return;return stopflow070CardNavigation.openZone(S.tab==='count'||S.tab==='offers'?S.dep:'general');}
  if(['count','offers'].includes(kind)&&!S.legacyMode&&window.stopflowInventory?.active){return stopflowInventory.open(S.dep,true);}
  if(['count','offers','articles','suppliers','documents'].includes(kind)){if(kind==='count'||kind==='offers'){if(!allowed('inventory.use'))return;}if(kind==='articles'&&!allowed('articles.manage'))return;if(kind==='suppliers'&&!allowed('suppliers.manage'))return;if(S.form&&!await stopflowDialogs.confirm('Quitter cette fiche ? Les champs restent dans le brouillon local.'))return;
   if(!S.context||kind==='articles'||kind==='suppliers')return open(S.dep,kind);
   const token=++navigation;contextRequest=null;purchases?.reset();
   if(kind!==S.tab&&!S.intent?.current){S.message='';S.error=false;}S.tab=kind;S.catalogDetail=null;S.vendorDetail=null;S.form=null;
   if(kind==='documents'){
    const docs=await rpc('documents');
    if(token!==navigation||S.actor!==actor())return;
    S.documents=docs;
   }
   render();return;}
  if(kind==='select-product'){const p=product(b.dataset.id);if(!p||!p.active||!allowed('inventory.use'))return;if(!S.lines.some(l=>l.product_id===p.id)){S.lines.push({product_id:p.id,stock:'',target:String(p.target),offer_id:p.preferred_offer_id||null,note:''});touched();render();}const row=node().querySelector('[data-product="'+p.id+'"]');row?.scrollIntoView({block:'center',behavior:'smooth'});row?.classList.add('sf120-selected-line');row?.querySelector('[data-line=stock]')?.focus({preventScroll:true});setTimeout(()=>row?.classList.remove('sf120-selected-line'),1800);return;}
  if(kind==='remove-product'){S.lines=S.lines.filter(l=>l.product_id!==b.dataset.id);touched();render();return;}
  if(kind==='plus'||kind==='minus'){const l=S.lines.find(l=>l.product_id===b.dataset.id),v=M.number(l.stock);if(v===null&&l.stock!=='')return showMessage('Corrigez la quantité avant de l’ajuster.',true);l.stock=String(Math.max(0,Number(v||0n)/1000+(kind==='plus'?1:-1)));touched();render();return;}
  if(kind==='zero'){if(await stopflowDialogs.confirm('Renseigner un stock nul pour tous les produits de ce comptage ?')){S.lines.forEach(l=>l.stock='0');touched();render();}return;}
  if(kind==='new-count'){if(S.dirty&&!await stopflowDialogs.confirm('Commencer un nouveau comptage ? Enregistrez d’abord le brouillon à conserver.'))return;S.run=null;S.notes={};initLines();S.countStarted=true;S.search='';touched();render();return;}
  if(kind==='save'){await write('inventory_save',inventoryPayload());render();return;}
  if(kind==='prepare'){
   if(!S.run||S.dirty){
    if(!await write('inventory_save',inventoryPayload())||S.dirty)return;
   }
   if(!await write('prepare',inventoryPayload()))return;
   const token=navigation,docs=await rpc('documents');
   if(token!==navigation||S.actor!==actor())return;
   S.documents=docs;S.tab='documents';render();return;
  }
  if(kind==='refresh-documents'){S.documents=await rpc('documents');render();return;}
  if(kind==='legacy-suppliers'&&allowed('suppliers.manage')){SF54.state.department=S.dep;page('suppliers');return;}
  if(kind==='legacy-articles'&&allowed('articles.manage')){SF54.state.department=S.dep;page('articles');return;}
  if(kind==='legacy-history'){SF54.state.history=S.dep;page('history');return;}
  if(kind==='cancel-form'){if(S.intent?.current)return showMessage('Vérifiez d’abord l’envoi incertain. Le reçu et les champs sont conservés.',true);localStorage.removeItem('stopflow-catalog-draft:'+S.actor+':'+S.dep);S.form=null;render();return;}
  if(['new-product','edit-product','new-offer','edit-offer','new-supplier','edit-supplier'].includes(kind)){if(S.form?.kind==='product'&&kind.split('-')[1]!=='product'){const original=product(S.form.data.id);if(original&&['name','category','unit','target'].some(k=>String(S.form.data[k]??'')!==String(original[k]??'')))return showMessage('Enregistrez ou annulez la fiche avant de modifier une offre. Vos champs sont conservés.',true);}const type=kind.split('-')[1],old=kind.startsWith('edit')?(type==='product'?product(b.dataset.id):type==='supplier'?supplier(b.dataset.id):S.context.offers.find(o=>o.id===b.dataset.id)):null;S.form={kind:type,data:old?structuredClone(old):{id:crypto.randomUUID(),version:null,...(type==='offer'?{product_id:b.dataset.id}:{})}};render();return;}
  if(kind==='prefer'){const p=product(b.dataset.productId);await write('preference',{id:b.dataset.id,product_id:p.id,version:p.version});if(S.form?.kind==='product'&&S.form.data.id===p.id)S.form.data.version=product(p.id).version;render();return;}
  if(kind==='reconcile'||kind==='retry'){
   const receipt=S.intent,i=receipt.current,who=S.actor,dep=S.dep;
   if(!i)return;
   const same=()=>who===actor()&&dep===S.dep&&receipt===S.intent;
   S.busy=true;showMessage('Vérification de l’envoi…');
   try{
    const r=kind==='reconcile'?await rpc('receipt',{},i.id):await rpc(i.action,i.payload,i.id);
    if(!same())return;
    if(kind==='reconcile'&&!r.found){showMessage('Aucun reçu visible. Reprenez le même envoi pour garder son identifiant et son contenu.');return;}
    const out=kind==='reconcile'?r.result:r;
    if(['inventory_save','prepare'].includes(i.action)){
     const read=await rpc('inventory_read',{id:out.id});
     if(!same())return;
     if(read.revision!==out.revision||JSON.stringify(read.payload)!==JSON.stringify(out.payload))throw Error('READ_NOT_CONFIRMED');
     if(!S.run||S.run.id===read.id)S.run=read;
    }
    await load();if(!same())return;
    receipt.clear();showMessage('Envoi initial confirmé. Les saisies récentes sont conservées.');render();
   }catch(e){if(same()){receipt.fail(e);showMessage(errorText(e),true);render();}}
   finally{S.busy=false;}
   return;
  }
  const d=S.documents.find(d=>d.order.id===b.dataset.id);if(!d)return;
  if(kind==='pdf'){const blob=window.stopflowOperationsPdf.create(d),url=URL.createObjectURL(blob),win=window.open(url,'_blank');const a=document.createElement('a');a.href=url;a.download=(d.order.number||'Bon-brouillon')+'.pdf';a.textContent='Télécharger le PDF';a.className='btn primary';node().querySelector('[data-op-status]').replaceChildren(document.createTextNode(win?'PDF créé. ':'Aperçu bloqué ; le téléchargement reste disponible. '),a);setTimeout(()=>URL.revokeObjectURL(url),120000);return;}
  if(kind==='email'){const to=d.snapshot.lines[0]?.email;if(!to)return showMessage('Complétez l’adresse dans Fournisseurs avant de préparer un e-mail.',true);location.href='mailto:'+encodeURIComponent(to)+'?subject='+encodeURIComponent('Bon '+(d.order.number||'brouillon'))+'&body='+encodeURIComponent(d.order.note+'\n\n'+d.snapshot.lines.map(l=>`${l.name} : ${l.packs} × ${l.pack_quantity} ${l.pack_unit}`).join('\n')+'\n\nJoignez le PDF téléchargé.');showMessage('Brouillon demandé au logiciel de messagerie. Aucun envoi ni pièce jointe automatique n’est confirmé.');return;}
  if(['submit','validate','ordered','cancel'].includes(kind)){if(!await stopflowDialogs.confirm(({submit:'Transmettre ce bon au responsable ?',validate:'Valider ce bon ?',ordered:'Marquer ce bon commandé ? Cette action n’envoie aucun e-mail.',cancel:'Annuler ce bon ?'})[kind]))return;await write('transition',{id:d.order.id,version:d.order.revision,transition:kind});S.documents=await rpc('documents');render();}
 }catch(e){if(!S.message)showMessage(errorText(e),true);}}
 window.addEventListener('beforeunload',e=>{if(visible()&&(S.dirty||S.intent?.current||S.form)){e.preventDefault();e.returnValue='';}});
 window.stopflowOperations={active:true,open,openLegacy:async(dep,tab='count')=>{S.legacyMode=true;return open(dep,tab);},resumeRun,refresh:render,hasDraft:()=>visible()&&(S.dirty||!!S.intent?.current||!!S.form||!!S.documentEdit),state:S,async openSupplier(dep,id){await open(dep,'suppliers');if(S.dep===dep&&S.tab==='suppliers'&&S.actor===actor()&&(supplier(id)||purchases?.enabled())&&allowed('suppliers.manage')){S.vendorDetail=id;render();}}};
})();
