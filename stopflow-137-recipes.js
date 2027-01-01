/* StopFlow • Recettes. Aucune donnée de fiche dans le stockage du navigateur. */
(function(root){
 'use strict';
 const M=root.stopflowRecipeModel, nav=()=>root.stopflow070CardNavigation;
 const actor=()=>typeof session!=='undefined'&&session?.id||'';
 const has=k=>!!actor()&&nav()?.hasPermission(k,'global')===true;
 const esc=x=>String(x??'').replace(/[<>"'&]/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
 const fmt=new Intl.NumberFormat('fr-BE',{maximumFractionDigits:4});
 const currency=new Intl.NumberFormat('fr-BE',{style:'currency',currency:'EUR'});
 const money=x=>x==null||!Number.isFinite(x)?'—':currency.format(x);
 const quantity=x=>!Number.isFinite(x)?'—':fmt.format(x);
 const date=x=>x?x.split('-').reverse().join('/'):'';
 const names={portion:'portion',piece:'pièce',barquette:'barquette'};
 const unit=u=>Object.hasOwn(names,u)?names[u]:u;
 const plural=(u,n)=>unit(u)+(Number(n)>1&&Object.hasOwn(names,u)?'s':'');
 const btn=(act,text,style='',attrs='')=>`<button type="button" class="${style}" data-rec="${act}" ${attrs}>${text}</button>`;
 const num=(key,val,label,attrs='')=>`<label>${esc(label)}<input type="text" inputmode="decimal" autocomplete="off" maxlength="16" data-rfield="${key}" value="${esc(val)}" ${attrs}></label>`;
 const select=(key,val,label,items)=>`<label>${label}<select data-rfield="${key}">${items.map(u=>`<option value="${u}" ${val===u?'selected':''}>${unit(u)}</option>`).join('')}</select></label>`;
 const dim=u=>Object.keys(M.units).filter(x=>M.kind(x)===M.kind(u));
 const pack=o=>o?.pack&&o.unit?quantity(+o.pack)+' '+plural(o.unit,o.pack):'format inconnu';
 const desc=(o,i)=>[o?.vendor,o?.ref,i&&M.number(i.content)>0&&!M.formatChanged(i,o)
   ?quantity(M.number(i.content))+' '+plural(i.contentUnit,M.number(i.content))+' par colis':pack(o)].filter(Boolean).join(' · ');
 const by=id=>document.getElementById(id);
 const node=()=>by('sf137Recipes');
 const visible=()=>node()&&!node().classList.contains('hidden')&&!by('app')?.classList.contains('hidden');
 let S=null, seq=0,watch;
 const alive=s=>S===s&&actor()===s.actor&&!!s.actor&&visible();
 const hasDraft=()=>!!(S&&visible()&&(S.busy||S.dirty));
 const title=()=>S?.view==='brand'?'Cha-Croque':'Recettes';
 const parent=()=>S?.view==='brand'?'Accueil':S?.view==='edit'||S?.view==='detail'?'Recettes':S?.source==='chacroque'?'Cha-Croque':'Cuisine';
 function wipe(){
   S=null;seq++;if(node())node().replaceChildren();
 }
 async function leave(){
   if(!hasDraft())return true;
   if(S.busy)return false;
   const s=S;
   if(!await root.stopflowDialogs.confirm('Quitter la fiche et abandonner les modifications non enregistrées ?')||!alive(s))return false;
   s.dirty=false;return true;
 }
 function init(){
   if(node())return;
   const box=document.createElement('section');box.id='sf137Recipes';box.className='page hidden';
   document.querySelector('#app main.main').append(box);
   try{STOPFLOW_STABLE_PAGES.add(box.id);}catch{}
   box.addEventListener('click',e=>{const b=e.target.closest('button[data-rec]');if(b&&!b.disabled)void action(b.dataset.rec,b);});
   box.addEventListener('input',input);
   box.addEventListener('change',e=>{if(e.target.tagName==='SELECT')input(e);});
   box.addEventListener('keydown',e=>{if(e.key==='Escape'&&box.querySelector('[data-results]'))closeResults();});
   watch=new MutationObserver(()=>{if(S&&!alive(S))wipe();});
   for(const n of [box,by('app')])watch.observe(n,{attributes:true,attributeFilter:['class']});
 }
 function message(text,error=false){
   const el=node()?.querySelector('[data-message]');if(!el)return;
   el.textContent=text;el.classList.toggle('warn',error);el.hidden=!text;
 }
 function shell(html,info='',error=false){
   node().innerHTML=`<button type="button" data-stopflow-back data-rec="back" class="sf137-back">Retour</button>
     <div class="r-shell"><div data-message role="status" aria-live="polite" hidden></div>${html}</div>`;
   if(by('pageTitle'))by('pageTitle').textContent=title();
   message(info,error);root.stopflowHarmony?.refresh?.();
 }
 function top(){for(let el=node();el;el=el.parentElement)el.scrollTop=0;}
 function brand(){
   if(!has('chacroque.view'))return nav().openHome();
   S.view='brand';S.r=null;S.book=null;S.offers=null;S.dirty=false;seq++;
   shell(`<header class="r-hero"><div><small>Cha-Croque</small><h2>Atelier de croquettes</h2></div><b class="r-badge">En travaux</b></header>
   ${has('recipes.view')?`<section class="r-panel r-row"><div><h3>Recettes</h3><p>Retrouvez les fiches de Cuisine et adaptez les quantités à la production.</p></div>${btn('list','Ouvrir les recettes','primary')}</section>`:''}
   <section class="r-panel"><h3>À venir</h3><div class="r-plans">${[['Ventes','Clients, tarifs et bons de commande'],['Production','Quantités à fabriquer, lots et allergènes'],['Livraisons','Bons de livraison et suivi des quantités'],['Facturation','Préparation des factures pour Octopus'],['Réseaux sociaux','Publications, stories et commentaires'],['Tableau de bord','Commandes et rentabilité']].map(([a,b])=>`<div><b>${a}</b><p>${b}</p></div>`).join('')}</div></section>`);top();
 }
 function open(source){
   if(!has(source==='chacroque'?'chacroque.view':'recipes.view'))return;
   if(hasDraft())return;
   init();wipe();
   S={actor:actor(),source,view:'loading',dirty:false,busy:false,filter:''};
   nav().runtime.currentZone=source==='chacroque'?'home':'cuisine';
   page('sf137Recipes');
   if(source==='chacroque')brand();else void load();
 }
 function denied(){
   seq++;S.book=null;S.offers=null;S.r=null;S.dirty=false;S.busy=false;S.view='denied';
   shell('<h2>Accès indisponible</h2><p>Demandez à la direction de vérifier vos droits.</p>');top();
 }
 async function rpc(name,args={}){
    const res=await supabaseClient.rpc(name,args);
    if(res.error)throw res.error;
    if(!res.data)throw Error('EMPTY_RESPONSE');
    return res.data;
 }
 async function load(id=null,notice='',quiet=false){
   const s=S;if(!s||s.busy||s.dirty)return;
   const token=++seq,oldTarget=s.target;
   if(!quiet){s.view='loading';shell('<p>Lecture des fiches et des derniers achats…</p>');}
   try{
     const book=await rpc('pilot_recipe_book');
     if(!alive(s)||seq!==token)return;
     if(quiet&&node().contains(document.activeElement)&&document.activeElement.matches('input,textarea,select'))return;
     if(!book.rights||!Array.isArray(book.recipes)||!Array.isArray(book.offers))throw Error('BOOK');
     if(s.source==='chacroque'&&!book.rights.brand)return denied();
     s.book=book;s.offers=new Map(book.offers.map(o=>[o.id,o]));
     s.r=id?book.recipes.find(r=>r.id===id):null;
     s.view=s.r?'detail':'list';
     s.target=s.r?(quiet?oldTarget:s.r.servings):null;
     if(s.r)showRecipe();else list();
     if(!quiet)top();
     if(notice)message(notice);
   }catch(e){
     if(!alive(s)||seq!==token)return;
     if(e?.code==='42501')return denied();
     s.view='error';s.book=null;s.offers=null;s.r=null;
     shell(btn('list','Réessayer','primary'),(notice?notice+' ':'')+'Lecture des recettes impossible. Vérifiez la connexion.',true);
   }
 }
 const countLabel=r=>quantity(+r.servings)+' '+plural(r.unit,r.servings);
 function list(){
   const {recipes,rights}=S.book;
   shell(`<header class="r-hero"><div><small>Cuisine · Cha-Croque</small><h2>Fiches recettes</h2></div>
        <div class="r-tools">${btn('refresh','Actualiser')}${rights.edit?btn('new','+ Nouvelle recette','primary'):''}</div></header>
        <section class="r-panel"><div class="r-row"><h3>${recipes.length} fiche${recipes.length>1?'s':''}</h3>
        <input type="search" data-filter aria-label="Rechercher une recette" placeholder="Rechercher une recette" value="${esc(S.filter)}"></div>
        <div data-list></div></section>`);
   rows();
 }
 function rows(){
   const {recipes,rights}=S.book;
   const found=recipes.filter(r=>M.fold(r.title).includes(M.fold(S.filter.trim())));
   node().querySelector('[data-list]').innerHTML=found.map(r=>{
     const x=rights.cost?M.summary(r,S.offers):null;
     return btn('detail',`<span><b>${esc(r.title)}</b><small>${countLabel(r)} · ${r.items.length} ingrédient${r.items.length>1?'s':''}</small></span>${x?`<span class="r-right">${x.per===null?'<em>À vérifier</em>':`<b>${money(x.per)}</b><small>par ${unit(r.unit)} HTVA</small>`}</span>`:''}<strong aria-hidden="true">›</strong>`,'r-record',`data-id="${esc(r.id)}"`);
   }).join('')||`<p class="r-empty">${recipes.length?'Aucune fiche pour cette recherche.':rights.edit?'Ajoutez une première recette à partir des articles du catalogue.':'Aucune fiche enregistrée pour le moment.'}</p>`;
 }
 function edit(isNew){
   seq++;
   const s=S;
   s.r=isNew?{id:crypto.randomUUID(),revision:0,title:'',servings:1,unit:s.source==='chacroque'?'piece':'portion',items:[],notes:'',extra:0,sale:null}:structuredClone(s.r);
   s.view='edit';s.dirty=false;s.target=s.r.servings;s.original=JSON.stringify(s.r);
   showRecipe();top();if(isNew)node().querySelector('[data-rfield=title]')?.focus({preventScroll:true});
 }
 function itemRow(i,k){
   const o=S.offers.get(i.offer),rights=S.book.rights,edit=S.view==='edit'&&rights.edit;
   const changed=M.formatChanged(i,o);
   const fields=edit&&o?.active&&!changed?
    `<div class="r-pair">${num('qty',i.qty,'Quantité')}${select('unit',i.unit,'Unité',dim(M.automatic(o)?o.unit:i.contentUnit))}</div>`:'<b data-amount></b>';
   const manual=edit&&o?.active&&!M.automatic(o)&&!changed;
   return `<article class="r-item" data-line="${k}">
    <div class="r-row"><div class="r-name"><b>${esc(o?.label||'Article introuvable')}</b>
      ${rights.edit||rights.cost?`<small>${esc(desc(o,i))}</small>`:''}
      ${rights.cost&&o?.cost!=null?`<small>${money(o.cost)} le colis · ${date(o.day)}</small>`:''}</div>
    ${fields}${rights.cost?'<b class="r-right" data-value></b>':''}
    ${edit?btn('remove','Retirer','r-remove',`aria-label="Retirer ${esc(o?.label)}"`):''}</div>
    ${manual?`<div class="r-format"><span>Contenu total du colis facturé<small>Par exemple, 2,5 kg par sachet ou 30 pièces par boîte.</small></span><div class="r-pair">${num('content',i.content,'Contenu')}${select('contentUnit',i.contentUnit,'Unité du colis',Object.keys(M.units))}</div></div>`:''}
    ${edit&&changed&&o?.active?btn('reset-pack','Revoir le conditionnement'):''}
    <small data-issue class="r-alert"></small></article>`;
 }
 function showRecipe(){
   const r=S.r, rights=S.book.rights,editing=S.view==='edit',write=editing&&rights.edit;
   const heading=editing?(r.revision?'Modifier la fiche':'Nouvelle recette'):esc(r.title);
   const technical=write?`<div class="r-identity"><label>Nom de la recette<input maxlength="120" data-rfield="title" value="${esc(r.title)}" placeholder="Ex. Mousse au chocolat"></label>
     ${num('servings',r.servings,'Rendement réel')}${select('unit',r.unit,'Unité produite',Object.keys(names))}</div>`:
     `<div class="r-row"><div><small>Rendement de la recette</small><b>${countLabel(r)}</b></div>${num('target',S.target,'Quantité à préparer')}</div>`;
   const editableNotes=write?`<label>Préparation<textarea rows="5" data-rfield="notes" maxlength="8000" placeholder="Étapes, cuisson et dressage">${esc(r.notes)}</textarea></label>`:
     r.notes?`<h3>Préparation</h3><p class="r-notes">${esc(r.notes)}</p>`:'';
   const controls=editing?btn('cancel','Annuler')+btn('save','Enregistrer','primary'):btn('refresh','Actualiser')+
      (rights.edit||rights.sale?btn('edit',rights.edit?'Modifier':'Modifier le prix','primary'):'');
   shell(`<header class="r-hero"><div><small>Fiche technique</small><h2>${heading}</h2></div><div class="r-tools">${controls}</div></header>
   <div class="r-layout ${!rights.cost&&!rights.sale?'no-money':''}">
   <div class="r-main"><section class="r-panel">${technical}<small class="r-alert" data-count-error></small></section>
   <section class="r-panel"><div class="r-row"><h3>Ingrédients</h3>${write?btn('pick','+ Ajouter un article'):''}</div>
     <div data-picker></div><div data-lines>${r.items.map(itemRow).join('')||'<p class="r-empty">Choisissez les ingrédients dans Articles.</p>'}</div>
   </section>${editableNotes?`<section class="r-panel">${editableNotes}</section>`:''}</div>
   ${rights.cost||rights.sale?`<aside class="r-panel"><h3>Montants HTVA</h3>${write&&rights.cost?num('extra',r.extra,'Autres frais du lot (€)')+'<small>Emballage, énergie et main-d’œuvre du lot entier.</small>':''}
   ${editing&&rights.sale?num('sale',r.sale,'Prix de vente unitaire (€)'):''}
   <div data-totals aria-live="polite"></div></aside>`:''}</div>
   ${editing?`<footer class="r-tools">${controls}</footer>`:''}`);
   totals();
 }
 function totals(){
   const r=S.r, rights=S.book.rights,edit=S.view==='edit';
   const x=M.summary(r,S.offers,edit?r.servings:S.target);
   node().querySelector('[data-count-error]').textContent=x.scale===null?'Saisissez un nombre entier de 1 à 100 000.':'';
   node().querySelectorAll('[data-line]').forEach((el,k)=>{
     const i=r.items[k],v=x.lines[k],a=el.querySelector('[data-amount]'),price=el.querySelector('[data-value]');
     if(a)a.textContent=x.scale===null?'—':quantity(v.amount)+' '+plural(i.unit,v.amount);
     if(price)price.textContent=money(x.scale===null?null:v.cost);
     el.querySelector('[data-issue]').textContent=rights.cost||['archived','changed','pack','qty','unit'].includes(v.key)?v.error||'':'';
   });
   const box=node().querySelector('[data-totals]');if(!box)return;
   const kv=(k,v,cls='')=>`<div class="r-stat ${cls}"><span>${k}</span><b>${v}</b></div>`;
   box.innerHTML=(rights.cost?
    kv('Matières premières',money(x.material))+kv('Autres frais',money(x.extra))+
    kv('Coût total',money(x.total),'r-total')+kv('Par '+unit(r.unit),money(x.per),'r-unit')+
    (x.total===null?'<p class="r-alert">Coût incomplet. Vérifiez le rendement, les ingrédients et les frais.</p>':''):'')+
    ((rights.margin||rights.sale)&&!(edit&&rights.sale)?kv('Vente par '+unit(r.unit),money(x.sale)):'')+
    (rights.margin?kv('Ratio matière',x.ratio==null?'—':quantity(Number(x.ratio.toFixed(2)))+' %')+
    kv('Marge par '+unit(r.unit),money(x.margin),x.margin<0?'r-alert':'')+
    '<small>Marge sur les coûts renseignés. Le ratio compare les matières premières au prix de vente.</small>':'')+
    (rights.cost?'<small>Derniers achats validés, remises incluses. Les frais du lot varient avec la quantité à préparer.</small>':'');
 }
 function closeResults(){const p=node().querySelector('[data-picker]');if(p)p.replaceChildren();}
 function results(q){
   const el=node().querySelector('[data-results]');if(!el)return;
   const found=M.search(S.book.offers,q);
   el.innerHTML=found.map(o=>btn('add',`<span><b>${esc(o.label)}</b><small>${esc(desc(o))}</small></span><strong aria-hidden="true">+</strong>`,'r-record',`data-id="${esc(o.id)}"`)).join('')||'<p>Aucune référence active trouvée.</p>';
 }
 function pick(){
   const p=node().querySelector('[data-picker]');
   p.innerHTML=`<div class="r-pick"><div class="r-row"><input type="search" data-query placeholder="Article, fournisseur, référence" aria-label="Rechercher un ingrédient">${btn('close','Fermer')}</div><div data-results></div></div>`;
   results('');p.querySelector('input').focus();
 }
 function track(){S.dirty=JSON.stringify(S.r)!==S.original;}
 function input(e){
   if(!S||!alive(S)||S.busy)return;
   const el=e.target;
   if(el.matches('[data-filter]')){S.filter=el.value;rows();return;}
   if(el.matches('[data-query]')){results(el.value);return;}
   const name=el.dataset.rfield;if(!name||!S.r)return;
   if(name==='target'){S.target=el.value;totals();return;}
   if(S.view!=='edit')return;
   const row=el.closest('[data-line]'),i=row?S.r.items[+row.dataset.line]:S.r;
   if(!Object.hasOwn(i,name))return;
   i[name]=el.value;
   if(name==='contentUnit'){
     if(M.kind(i.unit)!==M.kind(el.value))i.unit=({mass:'g',volume:'ml',count:'piece'})[M.kind(el.value)];
     const u=row.querySelector('[data-rfield=unit]');
     u.innerHTML=dim(i.contentUnit).map(k=>`<option value="${k}">${unit(k)}</option>`).join('');
     u.value=i.unit;
   }
   track();totals();message('');
 }
 function busy(flag){
   S.busy=flag;
   node().querySelectorAll('button,input,textarea,select').forEach(el=>{el.disabled=flag;});
 }
 async function save(){
   const s=S,r=s.r;
   let changes;
   try{changes=M.payload(r,s.offers,s.book.rights);}
   catch(e){message(e.message,true);top();return;}
   busy(true);message('Enregistrement…');
   try{
     const ack=await rpc('pilot_recipe_save',{p_id:r.id,p_revision:r.revision,p_changes:changes});
     if(!alive(s))return;
     if(ack.id!==r.id||ack.revision!==r.revision+1)throw Error('NOT_CONFIRMED');
     busy(false);s.dirty=false;await load(r.id,'Fiche enregistrée.');
   }catch(e){
     if(!alive(s))return;
     busy(false);
     if(e?.code==='42501')return denied();
     if(e?.code==='40001')message('La fiche a déjà été enregistrée ou modifiée ailleurs. Copiez vos changements, puis annulez et relisez la fiche.',true);
     else if(['22023','23514'].includes(e?.code))message('Vérifiez les unités et les articles. Un conditionnement peut avoir changé depuis l’ouverture.',true);
     else message('Enregistrement non confirmé. Gardez cette fiche ouverte et réessayez avec une connexion active.',true);
     top();
   }
 }
 async function action(a,b){
   const s=S;if(!s||!alive(s)||s.busy)return;
   if(a==='back'||a==='cancel'){
      if(!await leave()||!alive(s))return;
      if(s.view==='edit')return load(s.r.revision?s.r.id:null);
      if(s.view==='detail')return load();
      if(s.view==='brand'||s.view==='denied')return nav().openHome();
      return s.source==='chacroque'?brand():nav().openZone('cuisine');
   }
   if(a==='list')return load();
   if(a==='refresh')return load(s.r?.id,'',s.view==='detail');
   if(a==='detail')return load(b.dataset.id);
   if(a==='new'&&s.book.rights.edit)return edit(true);
   if(a==='edit'&&(s.book.rights.edit||s.book.rights.sale))return edit(false);
   if(s.view!=='edit')return;
   if(a==='save')return save();
   if(!s.book.rights.edit)return;
   if(a==='pick')return pick();
   if(a==='close')return closeResults();
   const k=Number(b.closest('[data-line]')?.dataset.line);
   const items=s.r.items;
   if(a==='add'){
      if(items.length>=100){message('Une fiche peut contenir 100 ingrédients.',true);top();return;}
      const o=s.offers.get(b.dataset.id);if(!o?.active)return;
      items.push(M.makeLine(o));
   }else if(a==='remove')items.splice(k,1);
   else if(a==='reset-pack')items[k]=M.makeLine(s.offers.get(items[k].offer));
   else return;
   track();showRecipe();
   if(a==='add'||a==='reset-pack'){
     const row=node().querySelector(`[data-line="${a==='add'?items.length-1:k}"]`);
     row?.scrollIntoView({block:'center'});row?.querySelector('[data-rfield=qty]')?.focus({preventScroll:true});
   }
 }
 function update(){
   if(!S)return;
   if(!alive(S))return wipe();
   if(document.hidden||S.busy||S.dirty||!['list','detail'].includes(S.view))return;
   if(node().contains(document.activeElement)&&document.activeElement.matches('input,textarea,select'))return;
   void load(S.r?.id,'',true);
 }
 root.addEventListener('beforeunload',e=>{if(hasDraft()){e.preventDefault();e.returnValue='';}});
 root.addEventListener('pagehide',()=>{if(S&&!hasDraft())wipe();});
 root.addEventListener('pageshow',e=>{if(e.persisted&&!S&&visible())nav()?.openHome();});
 root.addEventListener('focus',update);
 document.addEventListener('visibilitychange',update);
 root.setInterval(update,60000);
 root.stopflowRecipes=Object.freeze({open,hasDraft,leave,title,parent});
})(window);
