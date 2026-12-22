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
// Read-only observations. Indicative amounts are never used to value stock.
function amount(raw){
 const s=String(raw??'').trim();
 if(!/^\d{1,12}([.,]\d{1,6})?$/.test(s))return null;
 const n=Number(s.replace(',','.'));
 return Number.isFinite(n)?n:null;
}
function scanRows(scans,history,offer){
 const review=reviewHistory(history,offer),accepted=new Map(review.series.map(h=>[h.document_id,h]));
 const protectedDocs=new Set(review.sources.filter(h=>review.status.has(h)).map(h=>h.document_id));
 const groups=new Map();
 for(const r of scans){
  if(!r?.document_id||(r.offer_id&&offer?.id&&r.offer_id!==offer.id)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(r.scan_local))continue;
  if(!groups.has(r.document_id))groups.set(r.document_id,[]);
  groups.get(r.document_id).push(r);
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
  series.push({source,list,value,suffix,label,confirmed,display,point:confirmed||display&&!uncertain});
 }
 return series.sort((a,b)=>a.source.scan_local.localeCompare(b.source.scan_local));
}
function scanPlot(rows){
 const points=rows.filter(r=>r.point);
 if(!points.length)return '<p>Aucun prix d’achat exploitable pour tracer la courbe. Consultez les bons ci-dessous.</p>';
 // Keep unlike units and tax bases apart. Only confirmed prices can form a line.
 const sets=new Map();
 for(const r of points){
  const k=JSON.stringify([r.suffix,r.confirmed,r.confirmed?null:r.list[0].pack]);
  if(!sets.has(k))sets.set(k,[]);
  sets.get(k).push(r);
 }
 return [...sets.values()].map(group=>{
  const n=group.length,w=Math.max(300,94*n+36),v=group.map(r=>r.value),lo=Math.min(...v),hi=Math.max(...v);
  const x=i=>n===1?w/2:58+(w-116)*i/(n-1),y=i=>lo===hi?62:94-(v[i]-lo)*60/(hi-lo);
  const d=i=>group[i].source.scan_local;
  const linked=n>1&&group[0].confirmed&&!!group[0].list[0].base&&group.every(r=>r.list[0].base===group[0].list[0].base)&&new Set(group.map(r=>r.source.document_date)).size===n;
  const title=(group[0].confirmed?'Prix confirmé':'Prix relevé sur le bon · indicatif')+' en €'+group[0].suffix;
  return '<figure class="sf119-prices"><figcaption>'+esc(title)+'</figcaption><div><svg width="'+w+'" height="146" viewBox="0 0 '+w+' 146" role="img" aria-label="'+esc(title)+' par date de scan">'+
   '<path d="M12 34H'+(w-12)+'M12 64H'+(w-12)+'M12 94H'+(w-12)+'" stroke="#dbe6f3" fill="none"/>'+
   (linked?'<polyline points="'+group.map((_,i)=>x(i)+','+y(i)).join(' ')+'" fill="none" stroke="#2456aa" stroke-width="2.5"/>':'')+
   group.map((r,i)=>'<g text-anchor="middle" transform="translate('+x(i)+' 0)"><circle cy="'+y(i)+'" r="5" fill="'+(r.confirmed?'#174eae':'white')+'" stroke="#174eae" stroke-width="2.5"/><text y="'+(y(i)-12)+'" font-weight="700">'+esc(num(r.value))+' €</text><text y="120">'+date(d(i))+'</text><text y="137">'+d(i).slice(11,16)+'</text></g>').join('')+
   '</svg></div></figure>';
 }).join('');
}
function scanPanel(payload,offer,open){
 const rows=scanRows(payload.scans||[],payload.history||[],offer);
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
  return '<li><div><strong>'+(s.time_source==='scan'?'Scanné le ':'Enregistré le ')+date(s.scan_local)+' à '+s.scan_local.slice(11,16)+'</strong><small>Bon '+esc(s.document_number||'sans numéro')+(s.document_date?' du '+date(s.document_date):' · date non renseignée')+'</small></div>'+
   '<div>'+(r.display?'<strong>'+esc(money(r.value)+r.suffix)+'</strong>':'')+'<span class="'+(r.confirmed?'sf119-ok':'sf119-check')+'">'+esc(r.label)+'</span>'+annotations.map(a=>'<small>'+esc(a)+'</small>').join('')+'</div>'+
   (open?open(s.document_id):'')+'</li>';
 };
 const newest=rows[rows.length-1];
 return '<section class="sf119-scans" aria-label="Historique des scans"><h3>Historique des scans</h3>'+
  '<p>Dernier '+(newest.source.time_source==='scan'?'scan':'enregistrement')+' le '+date(newest.source.scan_local)+' à '+newest.source.scan_local.slice(11,16)+'</p>'+
  scanPlot(rows)+(rows.some(r=>!r.confirmed)?'<p>Seuls les prix confirmés servent à valoriser le stock. Les consignes restent séparées.</p>':'')+
  '<ul>'+rows.slice().reverse().map(detail).join('')+'</ul></section>';
}
const api={rows,match,sort,price,points,reviewHistory,chart,date,scanRows,scanPanel};if(typeof module==='object')module.exports=api;else root.stopflowCentralCatalogue=api;
})(typeof window==='object'?window:globalThis);
