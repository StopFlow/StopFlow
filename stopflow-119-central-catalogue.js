/* One central catalogue, one point per source receipt, chronological price history. */
(function(root){'use strict';const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=n=>Number(n).toLocaleString('fr-BE',{minimumFractionDigits:2,maximumFractionDigits:4}),unit=u=>({piece:'pièce',l:'L'})[u]||u||'unité à vérifier',date=d=>/^\d{4}-\d{2}-\d{2}/.test(d||'')?d.slice(0,10).split('-').reverse().join('/'):'Date à vérifier';
function price(o){if(!o||o.pack_price==null||!String(o.pack_price).trim()||!Number.isFinite(+o.pack_price)||+o.pack_price<0||!(+o.pack_quantity>0)||!Number.isFinite(+o.pack_quantity)||!o.pack_unit||o.currency&&o.currency!=='EUR')return 'Prix à renseigner';const q=Number(o.pack_quantity),p=Number(o.pack_price)/q;return num(p)+' €/'+unit(o.pack_unit)+(o.price_basis||o.basis?' '+(o.price_basis||o.basis):' · base à vérifier');}
function rows(c){return c.products.flatMap(p=>{const offers=c.offers.filter(o=>o.product_id===p.id&&o.active);return offers.length?offers.map(o=>({product:p,offer:o,supplier:c.suppliers.find(s=>s.id===o.supplier_id)||{},unit:o.pack_unit||p.unit})): [{product:p,offer:null,supplier:{},unit:p.unit}];});}
function match(x,q){
 const fold=t=>String(t||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/œ/g,'oe').replace(/[^a-z0-9]+/g,' ').trim();
 const text=fold([x.product.name,x.offer?.supplier_reference,x.supplier?.name,x.supplier?.contact_name,x.offer?.characteristics?.receipt_description,x.offer?.characteristics?.invoice_description].join(' '));
 return fold(q).split(' ').every(word=>text.includes(word));
}
function sort(rows,by){return rows.sort((a,b)=>{if(by.startsWith('price')){const p=x=>x.offer?.pack_price==null?null:Number(x.offer.pack_price)/Number(x.offer.pack_quantity||1),ap=p(a),bp=p(b);if(ap===null)return bp===null?0:1;if(bp===null)return -1;return by==='price-desc'?bp-ap:ap-bp;}return a.product.name.localeCompare(b.product.name,'fr-BE',{numeric:true});});}
// Keep every source available. A duplicate upload is not a second price observation.
function reviewHistory(history,offer,documentDays){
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
  // When two uploads describe one price, prefer the copy with a consistent document date.
  const matches=documentDays?rows.filter(h=>documentDays.get(h.document_id)===h.price_date):[];
  const eligible=matches.length?matches:rows;
  const point=eligible.find(h=>h.id&&h.id===offer?.price_source)||eligible[eligible.length-1];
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
function chart(history,offer){
 const {identical,conflicts,invalid}=reviewHistory(history,offer);
 const notes=(identical?'<p>Relevés regroupés pour le même bon · '+identical+'. Chaque original reste consultable selon vos droits.</p>':'')+
 (conflicts||invalid?'<p role="status">Prix à vérifier sur les originaux. Les données incomplètes ou contradictoires sont exclues du graphique.</p>':'');
 const rows=scanRows([],history,offer);
 if(!rows.some(r=>r.point))return notes+'<p>Aucun prix comparable confirmé pour cette référence.</p>';
 return notes+scanPlot(rows.filter(r=>r.confirmed));
}
function civilDay(val){
 const s=String(val||'');
 return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s?s:'';
}
// Read-only observations. Indicative amounts are never used to value stock.
function amount(raw){
 const s=String(raw??'').trim();
 if(!/^\d{1,12}([.,]\d{1,6})?$/.test(s))return null;
 const n=Number(s.replace(',','.'));
 return Number.isFinite(n)?n:null;
}
function scanRows(scans,history,offer){
 const documentDays=new Map(scans.filter(s=>s?.document_id&&s.document_date&&(!offer?.id||!s.offer_id||s.offer_id===offer.id)).map(s=>[s.document_id,civilDay(s.document_date)]));
 const review=reviewHistory(history,offer,documentDays),accepted=new Map(review.series.map(h=>[h.document_id,h]));
 const protectedDocs=new Set(review.sources.filter(h=>review.status.has(h)).map(h=>h.document_id));
 const groups=new Map();
 for(const r of scans){
  if(!r?.document_id||(r.offer_id&&offer?.id&&r.offer_id!==offer.id))continue;
  if(!groups.has(r.document_id))groups.set(r.document_id,[]);
  groups.get(r.document_id).push(r);
 }
 // A confirmed price may have no scan (invoice import or older receipt).
 for(const h of review.series)if(!groups.has(h.document_id)){
  groups.set(h.document_id,[{document_id:h.document_id,document_number:h.document_number,document_date:h.price_date,historyOnly:true,original_accessible:h.original_accessible}]);
 }
 const series=[];
 for(const lines of groups.values()){
  const source=lines[0],h=accepted.get(source.document_id),confirmed=!!h;
  const list=lines.map(r=>{
   const warnings=Array.isArray(r.uncertain)?r.uncertain:[];
   const qty=amount(r.quantity),value=amount(r.unit_price),total=amount(r.line_total),deposit=amount(r.deposit);
   const mismatch=value!==null&&qty!==null&&total!==null&&Math.abs(qty*value-total)>.020001;
   const doubtful=mismatch||warnings.some(k=>['unit_price','currency','quantity','line_total','deposit','reread_unmatched'].includes(k));
   const u=String(r.unit||'').trim().toLowerCase();
   const known=!warnings.some(k=>['unit','pack_quantity','pack_unit'].includes(k))&&['kg','g','l','ml','cl','piece','pièce','cais','caisse','fut','fût'].includes(u);
   const base=!warnings.includes('basis')&&['HT','TTC'].includes(r.basis)?r.basis:'';
   return {value,total,deposit,qty,doubtful,known,unit:known?({cais:'caisse',fut:'fût'}[u]||unit(u)):'',base,pack:amount(r.pack_quantity),eur:r.currency==='EUR',derived:r.derived};
  });
  const first=list[0],conflict=new Set(list.map(r=>JSON.stringify([r.value,r.unit,r.base,r.pack,r.eur]))).size>1||protectedDocs.has(source.document_id);
  const uncertain=conflict||list.some(r=>r.doubtful||!r.eur);
  const value=confirmed?Number(h.pack_price)/Number(h.pack_quantity):first.value;
  const suffix=confirmed?'/'+unit(h.pack_unit)+(h.basis?' '+h.basis:''):first.unit&&(!first.pack||first.pack===1)?'/'+first.unit+(first.base?' '+first.base:''):first.base?' '+first.base:'';
  const display=confirmed||(!conflict&&value!==null&&first.eur);
  const label=confirmed?'Prix confirmé':conflict?'Prix différents à vérifier':value===null?'Prix d’achat absent':
    !first.eur?'Devise à vérifier':uncertain?'Prix à vérifier':first.derived?'Prix calculé · indicatif':first.known?'Prix lu · indicatif':'Prix lu · unité à vérifier';
  const day=source.document_date?civilDay(source.document_date):civilDay(h?.price_date);
  const mismatch=!!(h&&day!==h.price_date)||lines.some(l=>l.document_date&&civilDay(l.document_date)!==day);
  // Only a dated source may participate. Import timestamps are metadata.
  series.push({source,list,day,value,suffix,base:confirmed?h.basis:first.base,
    label:mismatch?'Dates à vérifier':label,confirmed,display,point:!!day&&!mismatch&&(confirmed||display&&!uncertain)});
 }
 return series.sort((a,b)=>a.day.localeCompare(b.day)||
  String(a.source.document_number||'').localeCompare(String(b.source.document_number||''),'fr',{numeric:true})||
  String(a.source.document_id).localeCompare(String(b.source.document_id)));
}
function scanPlot(rows){
 const sets=new Map();
 for(const r of rows.filter(r=>r.point)){
  const key=JSON.stringify([r.suffix,r.confirmed,r.confirmed?null:r.list[0].pack]);
  if(!sets.has(key))sets.set(key,[]);
  sets.get(key).push(r);
 }
 if(!sets.size)return '<p>Aucun prix daté et comparable. Vérifiez les documents ci-dessous.</p>';
 return [...sets.values()].map(priceFigure).join('');
}
function priceFigure(group){
 const count=group.length,first=group[0],last=group[count-1],values=group.map(r=>r.value);
 const lo=Math.min(...values),hi=Math.max(...values);
 const time=r=>Date.parse(r.day)/86400000;
 const distinct=new Set(group.map(r=>r.day)).size===count;
 const link=first.confirmed&&['HT','TTC'].includes(first.base)&&distinct&&count>1;
 const money=v=>num(v)+' €';
 const desc=r=>date(r.day)+' · '+money(r.value)+' · N° '+(r.source.document_number||'non renseigné');
 const title=(first.confirmed?'Prix confirmé':'Prix indicatif')+' en €'+first.suffix;
 const metric=(k,v,d)=>'<div><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong><span>'+esc(d)+'</span></div>';
 const start='<figure class="sf119-prices"><figcaption>'+esc(title)+'<span>'+count+(count===1?' document':' documents')+'</span></figcaption>';
 if(count===1)return start+'<div class="sf119-metrics">'+metric('Seul relevé',money(first.value),date(first.day))+
  '<p>Un seul prix daté. Il faut un deuxième achat pour comparer.</p>'+
  '<svg class="sf119-single" width="18" height="18" aria-hidden="true"><circle cx="9" cy="9" r="5" class="sf119-dot"><title>'+esc(desc(first))+'</title></circle></svg></div></figure>';

 // Apply the same decimal rounding as the interface. Preserve the source precision for the detail.
 const cents=new Intl.NumberFormat('fr-BE',{minimumFractionDigits:2,maximumFractionDigits:2});
 const stable=link&&cents.format(lo)===cents.format(hi);
 const diff=last.value-first.value,sign=diff<0?'−':diff>0?'+':'';
 const change=first.value>0?Math.abs(diff/first.value*100):null;
 const pct=change===null?'':sign+(change>0&&change<.005?'< 0,01':cents.format(change))+' %';
 const delta=sign+(diff!==0&&Math.abs(diff)<.00005?'< 0,0001 €':money(Math.abs(diff)));
 const detail=stable?(lo===hi?'Prix identique':delta+' entre les deux dates'):pct?delta:'Départ à zéro';
 const comparison=stable?(lo===hi?'Inchangé':'Stable au centime'):pct||delta;
 const stats=link?metric('Premier achat',money(first.value),date(first.day))+metric('Dernier achat',money(last.value),date(last.day))+
  metric('Variation',comparison,detail):
  metric('Minimum',money(lo),date(group[values.indexOf(lo)].day))+metric('Maximum',money(hi),date(group[values.indexOf(hi)].day));
 // Use only observation dates. When dates cluster, allocate one slot per document.
 const gaps=[],days=group.map(time),span=days[count-1]-days[0];
 for(let i=1;i<count;i++)if(days[i]-days[i-1]>60)gaps.push(i);
 const calendar=span>0&&!gaps.length&&days.slice(1).every((d,i)=>d-days[i]>=.8*span/(count-1));
 const xs=days.map((d,i)=>+(100*(calendar?(d-days[0])/span:i/(count-1))).toFixed(4));
 // Keep tiny differences in proportion and use readable scale marks.
 const half=Math.max((hi-lo)*.72,hi*.006,.0002);
 const order=10**Math.floor(Math.log10(half));
 const step=[1,1.5,2,2.5,4,5,7.5,10].find(v=>v*order>=half)*order;
 const center=Math.round((hi+lo)/step)*step/2;
 const floor=Math.max(0,center-step),ceil=floor+2*step;
 const y=v=>+(156-140*(v-floor)/(ceil-floor)).toFixed(2);
 const paths=link?group.slice(1).map((r,i)=>{
  if(days[i+1]-days[i]>60)return '';
  return '<line class="sf119-join" x1="'+xs[i]+'%" y1="'+y(group[i].value)+'" x2="'+xs[i+1]+'%" y2="'+y(r.value)+'" stroke="#1b57bb" stroke-width="2.4"/>';
 }).join(''):'';
 const ticks=[0,.5,1].map(t=>floor+(ceil-floor)*t);
 const axis=ticks.map(v=>'<text x="0" y="'+(y(v)+4)+'">'+esc(num(v))+'</text>').join('');
 const grid=ticks.map(v=>'<line x1="0" x2="100%" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#d8e3f0"/>').join('');
 const labels=new Set((count<=5?group.map((_,i)=>i):[0,Math.floor((count-1)/2),count-1]));
 const dates=group.map((r,i)=>labels.has(i)?'<span data-day="'+date(r.day).slice(0,5)+'" data-year="'+r.day.slice(0,4)+'" style="left:'+xs[i]+'%">'+date(r.day)+'</span>':'').join('');
 const dots=group.map((r,i)=>{
  const priceTag=count<=5?'<text class="sf119-tag" text-anchor="middle" x="'+xs[i]+'%" y="'+(y(r.value)-15)+'">'+esc(money(r.value))+'</text>':'';
  return priceTag+'<circle cx="'+xs[i]+'%" cy="'+y(r.value)+'" r="'+(i===count-1?5:3.8)+'" class="sf119-dot" data-tip="'+esc(desc(r))+'"'+(i===count-1?' data-current="true"':'')+'><title>'+esc(desc(r))+'</title></circle>';
 }).join('');
 const gap=gaps.length===1?'Aucun achat retrouvé entre le '+date(group[gaps[0]-1].day)+' et le '+date(group[gaps[0]].day)+'.':
  'Les coupures signalent plus de 60 jours sans achat retrouvé.';
 return start+'<div class="sf119-metrics">'+stats+'</div>'+
  '<div class="sf119-plot"><svg class="sf119-axis" height="172" aria-hidden="true">'+axis+'</svg>'+
  '<div class="sf119-series" data-short="'+(count<=4)+'"><svg height="172" role="img" aria-label="'+esc(title)+' par date de facture ou de bon de livraison. Détail dans la liste des achats.">'+grid+paths+dots+'</svg>'+
  '<div class="sf119-days" data-size="'+count+'">'+dates+'</div></div></div>'+
  '<p class="sf119-note">Dates des factures ou bons de livraison'+(calendar?'':' · Un point par document, par ordre de date')+'</p>'+
  (gaps.length?'<p class="sf119-gap">'+esc(gap)+'</p>':'')+
  '<div class="sf119-readout"><button type="button" data-jump="-1" aria-label="Relevé précédent">‹</button><output aria-live="polite">'+esc(desc(last))+'</output><button type="button" data-jump="1" disabled aria-label="Relevé suivant">›</button></div>'+
  (!distinct?'<p class="sf119-note">Plusieurs documents le même jour. Les flèches permettent de lire chaque relevé séparément.</p>':'')+
  '</figure>';
}
function bindPriceCharts(host){
 for(const figure of host.querySelectorAll('.sf119-prices')){
  const svg=figure.querySelector('.sf119-series svg');
  if(!svg)continue;
  const dots=[...svg.querySelectorAll('.sf119-dot')],nav=figure.querySelectorAll('[data-jump]');
  let current=dots.length-1;
  function show(index){
   if(index<0||index>=dots.length||index===current)return;
   dots[current].removeAttribute('data-current');
   dots[current].setAttribute('r','3.8');
   current=index;
   dots[index].setAttribute('data-current','true');
   dots[index].setAttribute('r','5');
   figure.querySelector('output').textContent=dots[index].getAttribute('data-tip');
   nav[0].disabled=index===0;nav[1].disabled=index===dots.length-1;
  }
  for(const button of nav)button.onclick=()=>show(current+Number(button.dataset.jump));
  function nearest(event){
   const b=svg.getBoundingClientRect();
   let best=Infinity,index=0;
   dots.forEach((dot,i)=>{
    const dx=b.width*parseFloat(dot.getAttribute('cx'))/100+b.left-event.clientX;
    const dy=b.top+parseFloat(dot.getAttribute('cy'))-event.clientY;
    const dist=dx*dx+dy*dy;
    if(dist<best){best=dist;index=i;}
   });
   show(index);
  }
  svg.onpointerdown=nearest;
  svg.onpointermove=e=>{if(e.pointerType==='mouse')nearest(e);};
 }
}
function scanPanel(payload,offer,open,period){
 const all=scanRows(payload.scans||[],payload.history||[],offer);
 const years=[...new Set(all.filter(r=>r.day).map(r=>r.day.slice(0,4)))].sort().reverse();
 const selected=years.includes(period)?period:'all';
 const rows=selected==='all'?all:all.filter(r=>!r.day||r.day.startsWith(selected));
 if(!rows.length)return '';
 const money=v=>num(v)+' €';
 const detail=r=>{
  const s=r.source;
  const annotations=[...new Set(r.list.map(t=>{
   const a=[];
   if(t.eur){
    if(t.value!==null&&!r.display)a.push('Prix lu '+money(t.value));
    if(t.deposit!==null&&t.deposit>0)a.push('Consigne '+money(t.deposit));
    if(t.total!==null&&(t.deposit>0||t.value===null||t.doubtful))a.push('Total lu '+money(t.total));
   }
   if(t.pack>1&&!r.confirmed)a.push('Colis de '+num(t.pack)+(t.unit?' '+t.unit:''));
   return a.join(' · ');
  }).filter(Boolean))];
  const time=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s.scan_local||'')?
   (s.time_source==='scan'?'Scanné le ':'Enregistré le ')+date(s.scan_local)+' à '+s.scan_local.slice(11,16):'';
  return '<li><div><strong>'+date(r.day)+'</strong><small>Document '+esc(s.document_number||'sans numéro')+'</small>'+
   (time?'<details class="sf119-stamp"><summary>Traçabilité</summary><small>'+esc(time)+'</small></details>':'')+'</div>'+
   '<div>'+(r.display?'<strong>'+esc(money(r.value)+r.suffix)+'</strong>':'')+'<span class="'+(r.confirmed&&r.point?'sf119-ok':'sf119-check')+'">'+esc(r.label)+'</span>'+annotations.map(a=>'<small>'+esc(a)+'</small>').join('')+'</div>'+
   (open&&(!s.historyOnly||s.original_accessible)?open(s.document_id):'')+'</li>';
 };
 const filter=years.length>1?'<label> Période <select data-sf119-year>'+['all',...years].map(y=>'<option value="'+y+'"'+(selected===y?' selected':'')+'>'+(y==='all'?'Tout l’historique':y)+'</option>').join('')+'</select></label>':'';
 return '<section class="sf119-scans" aria-label="Historique des prix"><div class="sf119-top"><h3>Évolution du prix d’achat</h3>'+filter+'</div>'+
  scanPlot(rows)+(rows.some(r=>!r.day)?'<p>Les documents sans date restent en fin de liste, hors graphique.</p>':'')+
  (rows.some(r=>!r.confirmed)?'<p>Seuls les prix confirmés servent à valoriser le stock. Les consignes restent séparées.</p>':'')+
  '<h3>Factures et bons de livraison</h3><ul>'+rows.slice().reverse().map(detail).join('')+'</ul></section>';
}
const api={rows,match,sort,price,points,reviewHistory,chart,date,scanRows,scanPanel,bindPriceCharts};if(typeof module==='object')module.exports=api;else root.stopflowCentralCatalogue=api;
})(typeof window==='object'?window:globalThis);
