/* One central catalogue, one point per source receipt, chronological price history. */
(function(root){'use strict';const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=n=>Number(n).toLocaleString('fr-BE',{minimumFractionDigits:2,maximumFractionDigits:4}),unit=u=>({piece:'pièce',l:'L'})[u]||u||'unité à vérifier',date=d=>/^\d{4}-\d{2}-\d{2}/.test(d||'')?d.slice(0,10).split('-').reverse().join('/'):'Date à vérifier';
function price(o){if(!o||o.pack_price==null||!String(o.pack_price).trim()||!Number.isFinite(+o.pack_price)||+o.pack_price<0||!(+o.pack_quantity>0)||!Number.isFinite(+o.pack_quantity)||!o.pack_unit||o.currency&&o.currency!=='EUR')return 'Prix à renseigner';const q=Number(o.pack_quantity),p=Number(o.pack_price)/q;return num(p)+' €/'+unit(o.pack_unit)+(o.price_basis||o.basis?' '+(o.price_basis||o.basis):' · base à vérifier');}
function rows(c){return c.products.flatMap(p=>{const offers=c.offers.filter(o=>o.product_id===p.id&&o.active);return offers.length?offers.map(o=>({product:p,offer:o,supplier:c.suppliers.find(s=>s.id===o.supplier_id)||{},unit:o.pack_unit||p.unit})): [{product:p,offer:null,supplier:{},unit:p.unit}];});}
function match(x,q){return [x.product.name,x.offer?.supplier_reference,x.supplier?.name].join(' ').toLocaleLowerCase('fr-BE').includes(q.toLocaleLowerCase('fr-BE'));}
function sort(rows,by){return rows.sort((a,b)=>{if(by.startsWith('price')){const p=x=>x.offer?.pack_price==null?null:Number(x.offer.pack_price)/Number(x.offer.pack_quantity||1),ap=p(a),bp=p(b);if(ap===null)return bp===null?0:1;if(bp===null)return -1;return by==='price-desc'?bp-ap:ap-bp;}return a.product.name.localeCompare(b.product.name,'fr-BE',{numeric:true});});}
// Keep every source available. A duplicate upload is not a second price observation.
function reviewHistory(history,offer){
 const groups=new Map(),sources=[],series=[],status=new Map();
 let identical=0,conflicts=0,invalid=0;
 for(const h of history){
  if(offer?.id&&h.offer_id&&h.offer_id!==offer.id)continue;
  sources.push(h);
  const number=String(h.document_number??'').trim();
  const day=String(h.price_date||'');
  if(!h.document_id||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||
    new Date(day).toISOString().slice(0,10)!==day||!h.pack_unit||!Number.isFinite(+h.pack_quantity)||!(+h.pack_quantity>0)||
    h.pack_price==null||!String(h.pack_price).trim()||!Number.isFinite(+h.pack_price)||+h.pack_price<0||
    (h.currency&&h.currency!=='EUR')||(h.basis&&!['HT','TTC'].includes(h.basis))){
   invalid++;status.set(h,'Données du prix à vérifier');continue;
  }
  const key=JSON.stringify([h.offer_id||offer?.id||'',day,number?'number':'id',number||h.document_id]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(h);
 }
 for(const rows of groups.values()){
  const distinct=new Set(rows.map(h=>h.document_id));
  const terms=new Set(rows.map(h=>JSON.stringify([h.pack_unit,+h.pack_quantity,+h.pack_price,h.basis||'',h.quantity==null?null:+h.quantity,+(h.discount||0)])));
  if((distinct.size>1||rows[0].document_number)&&terms.size>1){
   conflicts++;for(const h of rows)status.set(h,'Valeurs différentes pour le même bon. Comparer les originaux.');continue;
  }
  const point=rows.find(h=>h.id&&h.id===offer?.price_source)||rows[rows.length-1];
  if(rows.length>1){
   identical+=rows.length-1;
   for(const h of rows)if(h!==point)status.set(h,'Déjà représenté sur ce bon');
  }
  if(offer&&(point.pack_unit!==offer.pack_unit||(point.basis||null)!==(offer.price_basis||null))){
   for(const h of rows)status.set(h,'Autre unité ou base de prix');continue;
  }
  series.push(point);
 }
 const order=(a,b)=>String(a.price_date).localeCompare(String(b.price_date))||String(a.id).localeCompare(String(b.id));
 return {series:series.sort(order),sources:sources.sort(order),status,identical,conflicts,invalid};
}
function points(history,offer){return reviewHistory(history,offer).series;}
function chart(history,offer){const {series:a,identical,conflicts,invalid}=reviewHistory(history,offer);
 const notes=(identical?'<p>Relevés regroupés pour le même bon · '+identical+'. Chaque original reste consultable selon vos droits.</p>':'')+
 (conflicts||invalid?'<p role="status">Prix à vérifier sur les originaux. Les données incomplètes ou contradictoires sont exclues du graphique.</p>':'');
 if(!a.length)return notes+'<p>Aucun prix comparable confirmé pour cette référence.</p>';const values=a.map(h=>Number(h.pack_price)/Number(h.pack_quantity)),lo=Math.min(...values),hi=Math.max(...values),pad=Math.max((hi-lo)*.15,Math.abs(hi)*.08,.1),min=Math.max(0,lo-pad),max=hi+pad,w=660,h=240,x=i=>a.length===1?350:72+i*550/(a.length-1),y=v=>190-(v-min)/(max-min)*160;return notes+`<figure class="sf119-chart"><figcaption>Prix en €/${esc(unit(offer?.pack_unit))} · ${esc(offer?.price_basis||'base fiscale non précisée')}<small>Un point par bon, à la date du bon. Seules les unités et bases compatibles sont rapprochées. Sans base HT/TTC, les points restent indicatifs et ne sont pas reliés.</small></figcaption><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Historique des prix par date du bon"><path d="M65 20V195H640" fill="none" stroke="#a2b3c9"/><text x="3" y="30">${esc(num(max))}</text><text x="3" y="193">${esc(num(min))}</text>${a.length>1&&['HT','TTC'].includes(offer?.price_basis)&&new Set(a.map(p=>p.price_date)).size===a.length?`<polyline points="${values.map((v,i)=>x(i)+','+y(v)).join(' ')}" fill="none" stroke="#1247c2" stroke-width="3"/>`:''}${a.map((p,i)=>`<g><circle cx="${x(i)}" cy="${y(values[i])}" r="5" fill="#1247c2"><title>${esc(date(p.price_date))} · ${esc(num(values[i]))} €</title></circle>${i===0||i===a.length-1||a.length<5?`<text x="${x(i)}" y="220" text-anchor="middle">${esc(date(p.price_date))}</text>`:''}</g>`).join('')}</svg></figure>`;}
const api={rows,match,sort,price,points,reviewHistory,chart,date};if(typeof module==='object')module.exports=api;else root.stopflowCentralCatalogue=api;
})(typeof window==='object'?window:globalThis);
