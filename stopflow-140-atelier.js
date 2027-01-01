/* Atelier Cha-Croque. Accès direction contrôlé par le serveur à chaque lecture et écriture. */
(function(root){
'use strict';
const tools=[
 ['orders','Ventes','Clients, tarifs et bons de commande','M3 5h3l3 11h10l2-8H7M10 20h1m6 0h1'],
 ['batch','Production','Besoins par variété, quantités et lots','M4 20V9l6 4V9l6 4 1-9h3v16H4zm4-3h1m3 0h1m3 0h1'],
 ['delivery','Livraisons','Barquettes prêtes et bons de livraison','M3 17V6h11v11H9m5-7h4l3 4v3h-1M4 17h1m9 0h2M5 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0m11 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
 ['billing','Facturation','Préparation des pièces pour Octopus','M5 3h10l4 4v14H5zM9 8h3m-3 5h6m-6 4h6'],
 ['social','Réseaux sociaux','Calendrier, publications, stories et réponses','M3 5h18v12H9l-5 4V5m4 5h8m-8 3h5'],
 ['dashboard','Tableau de bord','Commandes, ventes et marges estimées','M4 4v16h16M8 16v-5m5 5V6m5 10V9']
];
const tiers={retail:'Particulier',pro:'Professionnel',reseller:'Revendeur'};
const home=()=>`<section class="r-panel"><div class="r-row"><h3>Outils de l’atelier</h3><small>Accès direction</small></div>
<div class="cc-grid">${tools.map(([k,a,b,svg])=>`<button type="button" class="cc-tool" data-rec="work" data-work="${k}"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${svg}"/></svg><span><b>${a}</b><small>${b}</small></span><strong aria-hidden="true">›</strong></button>`).join('')}</div>
<small>Les saisies sont enregistrées dans StopFlow. Aucun envoi vers les réseaux sociaux, les clients ou Octopus.</small></section>`;
const sum=(list,f)=>list.reduce((a,x)=>a+f(x),0);
const amount=(qty,l)=>qty*Math.round(l.price*100)/100;
function reconcile(rows){
 const of=k=>rows.filter(r=>r.kind===k),buyers=of('client'),products=of('product'),orders=of('order'),batches=of('batch'),deliveries=of('delivery'),billing=of('billing');
 const work=[],lots=[],slips=[];
 for(const o of orders){
   if(o.data.cancelled)continue;
   for(const l of o.data.lines){
     const key=o.id+'/'+l.product;
     const runs=batches.filter(b=>b.data.parent===o.id&&b.data.product===l.product);
     const left=l.qty-sum(runs,b=>+b.data.qty);
     work.push({o,l,left,key});
     for(const b of runs){
       const shipped=deliveries.filter(d=>d.data.parent===b.id);
       lots.push({b,o,l,left:+b.data.qty-sum(shipped,d=>+d.data.qty)});
       for(const d of shipped)slips.push({d,b,o,l,value:amount(+d.data.qty,l),bill:billing.find(i=>i.data.parent===d.id)});
     }
   }
 }
 work.sort((a,b)=>a.o.data.date.localeCompare(b.o.data.date));
 slips.sort((a,b)=>b.d.seq-a.d.seq);
 return {buyers,products,orders,work,lots,slips};
}
if(typeof module==='object'&&module.exports){module.exports={reconcile,amount};return;}
function start(env,first){
 const {rpc,shell,top,esc:e,btn,money,date,message,leave,dirty,busy,live}=env;
 const M=root.stopflowRecipeModel,el=()=>document.querySelector('#sf137Recipes .cc-space');
 let page=first,rows=[],today,book,offers,db,doc=null,print=null,loading=false,selectedDate='';
 const B=(a,t,id='',main=false)=>btn(a,t,main?'primary':'',`data-id="${e(id)}"`);
 const label=k=>({clients:'Clients et tarifs',...Object.fromEntries(tools)}[k]||'Atelier');
 const ref=o=>({order:'BC',delivery:'BL',billing:'PF',batch:'LOT'}[o.kind]||'N°')+'-'+String(o.seq).padStart(4,'0');
 const block=(title,body,buttons='')=>`<section class="r-panel"><div class="r-row"><h3>${title}</h3><div class="r-tools">${buttons}</div></div>${body}</section>`;
 const row=(t,sub,buttons='',extra='')=>`<div class="cc-line"><div class="r-row"><div><b>${t}</b><small>${sub}</small></div><div class="r-tools">${buttons}</div></div>${extra}</div>`;
 const empty=t=>`<p class="cc-empty">${t}</p>`;
 const stats=a=>`<div class="cc-grid">${a.map(([name,value])=>`<div class="cc-stat"><small>${name}</small><b>${value}</b></div>`).join('')}</div>`;
 const target=(o,l)=>e(o.data.buyer.name)+' · '+ref(o)+' · '+e(l.name);
 const heading=()=>`<header class="r-hero"><div><small>Cha-Croque · Direction</small><h2>${label(page)}</h2></div>${B('sync','Actualiser')}</header>
   <div class="cc-tabs">${tools.map(([k,name])=>B('section',name,k,k===page||page==='clients'&&k==='orders')).join('')}</div>`;
 function render(info='',error=false){
   if(!live())return;
   shell(heading()+`<div class="cc-space">${print?paper():doc?form():({orders,clients,batch,delivery,billing,social,dashboard})[page]()}</div>`,info,error);
   top();
   if(doc){
    const f=el().querySelector('form');
    f.onsubmit=ev=>{ev.preventDefault();void save(f);};
    f.oninput=()=>{dirty(true);if(doc.kind==='order')billPreview(f);};
    if(doc.kind==='order')billPreview(f);
   }
 }
 const call=(kind,id=null,data={},rev=0)=>rpc('pilot_atelier',{p_action:kind,p_id:id,p_data:data,p_revision:rev});
 async function load(info=''){
   if(!live()||loading)return;
   loading=true;busy(true);
   shell('<p>Ouverture de l’atelier…</p>');
   try{
    const [res,recipes]=await Promise.all([call('read'),rpc('pilot_recipe_book').catch(()=>null)]);
    if(!live())return;
    today=res.today;rows=res.rows;db=reconcile(rows);book=recipes;offers=book?M.index(book):null;
    render(info);
   }catch(err){
    if(live())shell(`<h2>Atelier Cha-Croque</h2>${B('sync','Réessayer')}`,err.code==='42501'?'Accès réservé à la direction.':'Lecture indisponible. Actualisez pour vérifier les données.',true);
   }finally{loading=false;busy(false);}
 }
 function orders(){
   const list=db.orders.map(o=>{
    const d=o.data,started=db.lots.some(x=>x.o.id===o.id);
    const total=sum(d.lines,l=>amount(l.qty,l)),qty=sum(d.lines,l=>l.qty);
    const done=sum(db.slips.filter(x=>x.o.id===o.id),x=>+x.d.data.qty);
    const sub=date(d.date)+' · '+e(tiers[d.buyer.tier])+' · '+(d.cancelled?'Annulé':done+' / '+qty+' barquettes livrées');
    return row(ref(o)+' · '+e(d.buyer.name),sub,`<b>${money(total)} HTVA</b>`+(d.cancelled?'':B('paper','Bon',o.id)+(started?'':B('edit','Modifier',o.id)+B('void','Annuler',o.id))),
       `<p>${d.lines.map(l=>l.qty+' × '+e(l.name)).join(' · ')}</p>`);
   }).join('');
   return block('Bons de commande',list||empty('Aucun bon de commande. Créez un client et une variété pour commencer.'),
    B('section','Clients et tarifs','clients')+(db.buyers.length&&db.products.length?B('new','+ Commande','order',true):''))+
    (db.orders.length?block('Prochaine étape',`<p>Les tarifs sont fixés à l’enregistrement du bon. Une fois la production lancée, le bon est verrouillé.</p>`,B('section','Voir la production','batch')):'');
 }
 function clients(){
   return block('Clients',db.buyers.map(x=>row(e(x.data.name),e([tiers[x.data.tier],x.data.contact,x.data.address].filter(Boolean).join(' · ')),B('edit','Modifier',x.id))).join('')||empty('Particuliers, professionnels et revendeurs.'),B('new','+ Client','client',true))+
   block('Variétés et prix HTVA par barquette',db.products.map(x=>row(e(x.data.name)+' · '+x.data.size+' pièces',Object.entries(tiers).map(([k,t])=>t+' '+money(+x.data[k])).join(' · '),B('edit','Modifier',x.id))).join('')||empty('Enregistrez les trois tarifs et le conditionnement.'),B('new','+ Variété','product',true))+
   B('section','Retour aux commandes','orders');
 }
 function calc(l,n){
   const rec=offers?.recipes.get(l.recipe);
   if(!rec||!['piece','barquette'].includes(rec.unit))return null;
   const target=n*(rec.unit==='piece'?l.size:1);
   const costs=M.summary(rec,offers,target);
   return {rec,costs,target};
 }
 function batch(){
   const todo=db.work.filter(w=>w.left>0),dates=[...new Set(todo.map(w=>w.o.data.date))];
   if(!dates.includes(selectedDate))selectedDate=dates[0];
   const plan=todo.filter(x=>x.o.data.date===selectedDate);
   const grouped=new Map();
   for(const w of plan){
     const key=[w.l.product,w.l.size,w.l.recipe,w.l.name].join('|');
     if(!grouped.has(key))grouped.set(key,{l:w.l,n:0});
     grouped.get(key).n+=w.left;
   }
   const totals=[...grouped.values()].map(({l,n})=>{
     const x=calc(l,n);
     const ingredients=x&&x.costs.scale!==null?x.rec.items.map((i,k)=>{
       const name=i.recipe?offers.recipes.get(i.recipe)?.title:offers.get(i.offer)?.label;
       return e(name||'Inconnu')+' · '+Number(x.costs.lines[k].amount.toFixed(4)).toLocaleString('fr-BE',{maximumFractionDigits:4})+' '+e(({piece:'pièce(s)'})[i.unit]||i.unit);
     }).join('<br>'):'Associez une fiche en pièces ou en barquettes dans Clients et tarifs, avant la commande.';
     return row(e(l.name),n+' barquettes de '+l.size,`<b>${n*l.size} pièces</b>`,`<details><summary>Besoins pour ce lot</summary><p>${ingredients}</p></details>`);
   }).join('');
   return block('À fabriquer',`<div class="cc-tabs">${dates.map(dt=>B('day',date(dt),dt,dt===selectedDate)).join('')}</div>${totals||empty('Aucune quantité restante à fabriquer.')}`)+
    (plan.length?block('Enregistrer la production par commande',plan.map(w=>row(target(w.o,w.l),w.left+' barquettes restantes',B('batch','Saisir un lot',w.key,true))).join('')):'')+
    block('Lots fabriqués',db.lots.map(({o,l,b})=>row('Lot '+e(b.data.lot)+' · '+target(o,l),date(b.data.date)+' · '+b.data.qty+' barquettes · Allergènes déclarés · '+e(b.data.allergens)+' · '+e(b.data.note))).join('')||empty('Aucun lot enregistré.'));
 }
 function delivery(){
   return block('Prêt à livrer',db.lots.filter(w=>w.left>0).map(w=>row(target(w.o,w.l),'Lot '+e(w.b.data.lot)+' · '+w.left+' barquettes restantes',B('deliver','Livrer',w.b.id,true))).join('')||empty('Aucun lot en attente de livraison.'))+
    block('Bons de livraison',db.slips.map(x=>row(ref(x.d)+' · '+target(x.o,x.l),date(x.d.data.date)+' · '+x.d.data.qty+' barquettes · '+e(x.b.data.lot),B('paper','Voir le bon',x.d.id))).join('')||empty('Aucun bon de livraison.'));
 }
 function billing(){
   return block('Livraisons à facturer',`<p>Préparations internes HTVA uniquement. Aucun numéro de facture, aucun envoi à Octopus. Vérifiez la TVA et les coordonnées avant facturation.</p>`+
    (db.slips.map(x=>row(target(x.o,x.l),ref(x.d)+' · '+date(x.d.data.date)+' · '+money(x.value)+' HTVA',x.bill?B('paper','Voir '+ref(x.bill),x.bill.id):B('bill','Préparer',x.d.id,true))).join('')||empty('Les livraisons apparaîtront ici.')));
 }
 function paper(){
   const x=db.slips.find(x=>x.d.id===print.id||x.bill?.id===print.id),o=x?x.o:print;
   const invoice=print.kind==='billing',buyer=o.data.buyer;
   const title=x?(invoice?'Préparation de facture · Non valable comme facture':'Bon de livraison'):'Bon de commande';
   const lines=x?[{...x.l,qty:+x.d.data.qty}]:o.data.lines;
   return `<div class="r-tools cc-noprint">${B('close','Fermer')}${B('print','Imprimer / PDF','',true)}</div>
   <section class="r-panel cc-paper"><small>CHA-CROQUE · ${ref(print)}</small><h2>${title}</h2>
   <p>${date(print.day)} · ${x?ref(o)+' · Livraison du '+date(x.d.data.date)+' · '+ref(x.d):'Livraison prévue le '+date(o.data.date)}</p>
   <h3>${e(buyer.name)}</h3><p>${[buyer.address,buyer.vat,buyer.contact].filter(Boolean).map(e).join('<br>')}</p>
   ${lines.map(l=>row(e(l.name),l.qty+' barquettes de '+l.size+' pièces'+(x&&!invoice?'':' × '+money(l.price)),x&&!invoice?'':money(amount(l.qty,l)))).join('')}
   ${x&&!invoice?'':`<h3>Total HTVA · ${money(sum(lines,l=>amount(l.qty,l)))}</h3>`}
   ${x?`<p>Lot ${e(x.b.data.lot)} · Production du ${date(x.b.data.date)}<br>Allergènes déclarés · ${e(x.b.data.allergens)}</p>`:''}
   <p>${e(x?x.d.data.note:o.data.note)}</p><p>${invoice?'Document de travail · Aucune transmission à Octopus.':'Signature du client'}</p></section>`;
 }
 function social(){
   const posts=rows.filter(x=>x.kind==='post').sort((a,b)=>(a.data.date+a.data.time).localeCompare(b.data.date+b.data.time));
   return block('Calendrier éditorial','<p>Brouillons internes uniquement. Les dates servent à organiser les publications. Aucun envoi automatique.</p>'+
    (posts.map(x=>row(date(x.data.date)+' · '+e(x.data.time)+' · '+e(x.data.channel)+' / '+e(x.data.format),e(x.data.body),B('edit','Modifier',x.id))).join('')||empty('Aucun brouillon planifié.')),B('new','+ Publication ou story','post',true))+
    block('Commentaires et projets de réponse','<p>Recopiez le commentaire sans coordonnées privées. La réponse reste dans StopFlow.</p>'+
     (rows.filter(x=>x.kind==='comment').map(x=>row(e(x.data.channel)+' · '+e(x.data.body),e(x.data.reply||'Réponse à préparer'),B('edit','Répondre / modifier',x.id))).join('')||empty('Aucun commentaire saisi.')),B('new','+ Commentaire','comment'));
 }
 function dashboard(){
   const {orders,work,lots,slips}=db;
   const revenue=sum(slips,x=>x.value);
   const costs=slips.map(x=>calc(x.l,+x.d.data.qty)?.costs.total);
   const full=costs.length&&costs.every(x=>Number.isFinite(x));
   return stats([['Commandes non annulées',orders.filter(o=>!o.data.cancelled).length],['Croquettes à produire',sum(work,w=>w.left*w.l.size)],['Barquettes à livrer',sum(lots,w=>w.left)],['Livré HTVA',money(revenue)],['Sans préparation de facture',money(sum(slips.filter(s=>!s.bill),x=>x.value))],['Marge estimée sur livraisons',full?money(revenue-sum(costs,n=>n)):'À compléter']])+
    block('Activité cumulée',`<p>Les montants livrés correspondent aux bons de livraison émis. La marge utilise les coûts actuels des recettes associées, avec les frais saisis. Elle reste vide si un coût manque.</p>`+
    (work.filter(w=>w.left).map(w=>row(target(w.o,w.l),date(w.o.data.date),w.left+' à produire')).join('')||empty('Aucune production en attente.')),B('section','Voir les commandes','orders'));
 }
 const field=(k,title,val='',attr='required',type='text')=>`<label>${title}<input type="${type}" name="${k}" maxlength="140" value="${e(val)}" ${attr}></label>`;
 const choice=(k,title,val,pairs)=>`<label>${title}<select name="${k}" required>${pairs.map(([v,t])=>`<option value="${e(v)}" ${val===v?'selected':''}>${e(t)}</option>`).join('')}</select></label>`;
 const note=(k,title,val='',required=false)=>`<label class="cc-wide">${title}<textarea name="${k}" maxlength="${k==='reply'||k==='body'?4500:600}" ${required?'required':''}>${e(val)}</textarea></label>`;
 const pickDay=(d,attr='')=>field('date','Date',d.date||today,'required '+attr,'date');
 const count=(d,n)=>field('qty','Barquettes',d.qty??n,`min="1" max="${n}" step="1" required`,'number');
 const channel=d=>choice('channel','Réseau',d.channel,['Instagram','Facebook'].map(c=>[c,c]));
 function form(){
   const {kind:k,data:d,meta:w}=doc;
   let title='',html='';
   if(k==='client'){
     title='Fiche client';html=field('name','Nom ou société',d.name)+choice('tier','Grille tarifaire',d.tier,Object.entries(tiers))+field('contact','Contact',d.contact,'')+field('vat','TVA',d.vat,'')+note('address','Adresse de livraison',d.address);
   }else if(k==='product'){
     title='Variété et tarifs HTVA par barquette';
     html=field('name','Variété',d.name)+field('size','Pièces par barquette',d.size??8,'required min="1" max="9999" step="1"','number')+
     Object.entries(tiers).map(([key,t])=>field(key,t+' (€)',d[key],'required inputmode="decimal"')).join('')+
     `<label>Fiche de fabrication<select name="recipe"><option value="">Sans recette</option>${(book?.recipes||[]).filter(r=>r.unit!=='portion').map(r=>`<option value="${r.id}" ${d.recipe===r.id?'selected':''}>${e(r.title)} · ${r.unit==='piece'?'pièce':'barquette'}</option>`).join('')}</select></label>`+
     note('allergens','Allergènes à confirmer à la fabrication',d.allergens);
     if(!book&&d.recipe)html+='<p>Recettes indisponibles. Actualisez avant de modifier cette variété.</p>';
   }else if(k==='order'){
     title='Bon de commande';
     html=choice('client','Client',d.client,db.buyers.map(x=>[x.id,x.data.name+' · '+tiers[x.data.tier]]))+pickDay(d)+
      '<small class="cc-wide">Livraison à la date indiquée. Utilisez les tarifs actuels du client pour toutes les lignes. Laissez vide si la variété n’est pas commandée.</small>'+
      db.products.map(x=>field('p'+x.id,e(x.data.name)+' · '+x.data.size+' pièces',d.lines?.find(l=>l.product===x.id)?.qty??'','min="0" max="99999" step="1"','number')).join('')+
      '<div class="cc-wide" data-total aria-live="polite"></div>'+note('note','Indications pour la commande',d.note);
   }else if(k==='batch'){
     title='Fabrication · '+target(w.o,w.l);
     html=count(d,w.left)+pickDay(d,`max="${today}"`)+field('lot','Numéro de lot')+note('allergens','Allergènes vérifiés pour ce lot',w.l.allergens,true)+note('note','Lots des ingrédients et notes');
   }else if(k==='delivery'){
     title='Livraison · '+target(w.o,w.l);
     html=`<p class="cc-wide">Lot ${e(w.b.data.lot)} · ${w.left} barquettes disponibles. Réduisez la quantité pour une livraison partielle.</p>`+
       count(d,w.left)+pickDay(d,`min="${w.b.data.date}" max="${today}"`)+note('note','Note de livraison');
   }else if(k==='post'){
     title='Brouillon de publication';
     html=channel(d)+choice('format','Format',d.format,[['Publication','Publication'],['Story','Story']])+pickDay(d)+field('time','Heure indicative',d.time||'12:00','required','time')+note('body','Texte et idées de visuel',d.body,true);
   }else{
     title='Suivi d’un commentaire';html=channel(d)+note('body','Commentaire',d.body,true)+note('reply','Projet de réponse',d.reply);
   }
   return block(title,`<form class="cc-form" autocomplete="off">${html}<div class="r-tools cc-wide">${B('close','Annuler')}${B('save',k==='delivery'?'Enregistrer la livraison':'Enregistrer','',true)}</div></form>`);
 }
 function orderLines(f){
   const buyer=db.buyers.find(b=>b.id===f.elements.client.value);
   return db.products.map(x=>({product:x.id,version:x.rev,qty:+f.elements['p'+x.id].value,price:x.data[buyer.data.tier]})).filter(l=>l.qty>0);
 }
 function billPreview(f){
   const a=orderLines(f);
   f.querySelector('[data-total]').innerHTML=`<b>${sum(a,l=>l.qty)} barquettes · ${money(sum(a,l=>amount(l.qty,l)))} HTVA</b>${a.map(l=>`<small>${e(db.products.find(x=>x.id===l.product).data.name)} · ${l.qty} × ${money(+l.price)}</small>`).join('')}`;
 }
 async function commit(k,id,v,rev,notice){
   if(!live()||loading)return;
   loading=true;busy(true);
   const f=el()?.querySelector('form');
   if(f)for(const field of f.elements)field.disabled=true;
   try{
    const reply=await call(k,id,v,rev);
    if(!live())return;
    if(reply.id!==id||reply.rev!==rev+1)throw Error();
    dirty(false);doc=null;loading=false;
    await load(notice);
   }catch(err){
    if(!live())return;
    if(f)for(const field of f.elements)field.disabled=false;
    loading=false;busy(false);
    if(err.code==='42501'){dirty(false);doc=null;rows=[];db=null;return shell('<p>Accès indisponible.</p>');}
    const bad={ATELIER_LIMIT:'La quantité restante a changé. Actualisez avant de poursuivre.',ATELIER_DUPLICATE:'Cette fiche ou cette préparation existe déjà.',ATELIER_CONFLICT:'Cette fiche a changé. Vérifiez la liste avant de recommencer.',ATELIER_RATE_CHANGED:'Tarif ou variété modifié. Actualisez les données.',ATELIER_STARTED:'Production commencée. Ce bon est verrouillé.',ATELIER_PRICE:'Indiquez trois prix positifs avec deux décimales au maximum.'};
    message(bad[err.message]||'Enregistrement non confirmé. Vérifiez les champs ou actualisez la liste avant de réessayer.',true);top();
   }
 }
 async function save(f){
   if(!f.reportValidity())return;
   const v=Object.fromEntries([...new FormData(f)].map(([k,v])=>[k,v.trim()]));
   const {kind:k,id,rev,meta:w}=doc;
   if(k==='order'){
     v.lines=orderLines(f);
     for(const x of db.products)delete v['p'+x.id];
     if(!v.lines.length){message('Indiquez au moins une quantité.',true);top();return;}
   }
   if(k==='product'){
     if(!book&&doc.data.recipe)return;
     for(const key in tiers)v[key]=v[key].replace(',','.');
   }
   if(k==='batch'){v.parent=w.o.id;v.product=w.l.product;}
   if(k==='delivery')v.parent=w.b.id;
   await commit(k,id,v,rev,'Enregistrement confirmé dans StopFlow.');
 }
 async function act(a,b){
   if(!live()||loading)return;
   const id=b.dataset.id;
   if(a==='save'&&doc)return save(el().querySelector('form'));
   if(a==='print'&&print)return root.print();
   if(!await leave()||!live())return;
   const x=rows.find(x=>x.id===id);
   if(a==='void'||a==='bill'){
    const cancel=a==='void';
    if(!x||!await root.stopflowDialogs.confirm(cancel?'Annuler définitivement ce bon non démarré ?':'Préparer les montants HTVA de ce bon de livraison dans StopFlow ? Aucun envoi à Octopus.'))return;
    return commit(cancel?'cancel':'billing',cancel?id:crypto.randomUUID(),cancel?{}:{parent:id},cancel?x.rev:0,cancel?'Commande annulée.':'Préparation enregistrée.');
   }
   doc=null;print=null;dirty(false);
   if(a==='sync')return load();
   if(a==='section')page=id;
   if(a==='day')selectedDate=id;
   if(a==='new'||a==='batch'||a==='deliver')doc={kind:a==='new'?id:a==='batch'?'batch':'delivery',id:crypto.randomUUID(),rev:0,data:{},meta:a==='batch'?db.work.find(w=>w.key===id):db.lots.find(w=>w.b.id===id)};
   if(a==='edit')doc=x;
   if(a==='paper')print=x;
   render();
 }
 void load();
 return {act};
}
root.stopflowAtelier={home,start};
})(globalThis);
