'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../stopflow-119-central-catalogue.js');
const offer={id:'o',pack_unit:'piece',price_basis:'HT'};
const h=(id,day,n=2)=>({id:'h'+id,document_number:'F'+id,document_id:id,offer_id:'o',price_date:day,pack_quantity:1,pack_unit:'piece',pack_price:n,basis:'HT',quantity:1});
const scan=(a,ts='2026-12-15T09:00:00')=>({document_id:a.document_id,document_number:a.document_number,document_date:a.price_date,scan_local:ts,time_source:'capture'});
const a=h('1','2026-01-03'), b=h('2','2026-01-13',2.2), c=h('3','2026-04-13',2.5);
const payload={history:[c,b,a],scans:[scan(c),scan(a),scan(b)]};
test('import groupé, tri sur la date du document, coupure si les achats sont espacés',()=>{
 const rows=C.scanRows(payload.scans,payload.history,offer);
 assert.deepEqual(rows.map(r=>r.day),[a.price_date,b.price_date,c.price_date]);
 const html=C.scanPanel(payload,offer);
 assert.match(html,/cx="50%"/);assert.match(html,/\+25,00 %/);
 assert.equal((html.match(/<circle /g)||[]).length,3);
 assert(!html.split('</figure>')[0].includes('15/12/2026'));
 assert.match(html,/Aucun achat retrouvé entre le 13\/01\/2026 et le 13\/04\/2026/);
 assert.equal((html.match(/sf119-join/g)||[]).length,1);
 assert(html.indexOf('<strong>13/04/2026')<html.indexOf('<strong>03/01/2026'));
});
test('la date d’import ne sert jamais de date de prix',()=>{
 const missing={...scan(a),document_date:'',unit_price:'3',currency:'EUR',unit:'piece'};
 assert(!C.scanPanel({scans:[missing]},offer).includes('<circle'));
 assert(C.scanPanel({scans:[missing],history:[a]},offer).includes('03/01/2026'));
 const mismatch={...scan(b),document_date:'2026-01-11'};
 assert(!C.scanPanel({scans:[mismatch],history:[b]},offer).includes('<figure'));
});
test('date identique, lacune de prix, mauvaise unité et base fiscale',()=>{
 const d=h('4',a.price_date,3);
 assert(!C.chart([a,d],offer).includes('stroke-width="2.4"'));
 assert(!C.chart([a,d],offer).includes('Variation'));
 for(const chg of [{basis:'TTC'},{pack_unit:'kg'},{price_date:'2026-02-31'},{pack_price:null},{currency:'USD'},{offer_id:'other'}]){
  assert(!C.chart([a,{...b,...chg}],offer).includes('Variation'));
 }
 assert(!C.chart([a,{...a,pack_price:4}],offer).includes('<figure'));
 assert(!C.chart([a,a],offer).includes('Variation'));
});
test('toutes les années par défaut, filtre annuel et départ à zéro',()=>{
 const past=h('4','2024-12-01',0),p={history:[a,past]};
 assert(C.scanPanel(p,offer,null,'2026').includes('Seul relevé'));
 assert(C.scanPanel(p,offer).includes('01/12/2024'));
 assert(!C.scanPanel(p,offer,null,'2026').includes('01/12/2024'));
 assert(C.scanPanel(p,offer,null,'2024').includes('01/12/2024'));
 const all=C.scanPanel(p,offer,null,'all');
 assert(all.includes('Départ à zéro'));assert(!/Infinity|NaN/.test(all));
});
test('sources à ouvrir seulement par le rappel fourni, libellé échappé',()=>{
 const s={...scan(a),document_number:'<img onerror=alert(1)>'};
 const p={scans:[s],history:[a]};
 assert(!C.scanPanel(p,offer).includes('<img'));
 assert(!C.scanPanel(p,offer).includes('read-doc-'));
 assert(C.scanPanel(p,offer,id=>'read-doc-'+id).includes('read-doc-1'));
});
test('relevés indicatifs séparés et prix absents lisibles',()=>{
 const s={...scan(b),currency:'EUR',unit:'piece',unit_price:'10',basis:'HT'};
 const p={history:[a],scans:[s,scan(c)]};
 let html=C.scanPanel(p,offer);
 assert.equal((html.match(/<figure/g)||[]).length,2);
 assert(html.includes('Prix d’achat absent'));assert(!html.includes('Variation'));
});
test('flèches et pointeur affichent le document sélectionné et respectent les bornes',()=>{
 const btn=[-1,1].map(n=>({dataset:{jump:String(n)},disabled:n>0})),out={};
 const dots=[0,50,100].map((x,i)=>{
  const attrs={cx:x+'%',cy:'90','data-tip':'Achat '+i};
  return {getAttribute:k=>attrs[k],setAttribute:(k,v)=>attrs[k]=v,removeAttribute:k=>delete attrs[k]};
 });
 const svg={querySelectorAll:()=>dots,getBoundingClientRect:()=>({width:200,left:10,top:15})};
 const fig={querySelectorAll:()=>btn,querySelector:s=>s==='output'?out:svg};
 C.bindPriceCharts({querySelectorAll:()=>[fig]});
 btn[0].onclick();assert.equal(out.textContent,'Achat 1');assert.equal(btn[1].disabled,false);
 btn[0].onclick();btn[0].onclick();assert.equal(out.textContent,'Achat 0');assert.equal(btn[0].disabled,true);
 btn[1].onclick();assert.equal(out.textContent,'Achat 1');
 svg.onpointerdown({clientX:205,clientY:100});assert.equal(out.textContent,'Achat 2');assert.equal(btn[1].disabled,true);
 svg.onpointermove({pointerType:'mouse',clientX:9,clientY:107});assert.equal(out.textContent,'Achat 0');
 assert.equal(dots[0].getAttribute('data-current'),'true');assert.equal(dots[2].getAttribute('data-current'),undefined);
});
test('écarts inférieurs au centime et plusieurs années sans document',()=>{
 const history=[h('1','2021-08-03',8.342),h('2','2021-08-15',8.342),h('3','2021-09-11',8.342),h('4','2024-06-08',8.34)];
 const scans=history.map(t=>scan(t)).reverse();
 const p=C.scanPanel({history,scans},offer);
 const figure=p.match(/<figure[\s\S]*?<\/figure>/)[0];
 assert.match(figure,/Stable au centime/);
 assert.match(figure,/−0,002 €/);
 assert.equal((figure.match(/sf119-join/g)||[]).length,2);
 assert.match(figure,/Aucun achat retrouvé entre le 11\/09\/2021 et le 08\/06\/2024/);
 const labels=figure.split('class="sf119-days"')[1].split('</div>')[0];
 assert.deepEqual(labels.match(/\d\d\/\d\d\/\d{4}/g),history.map(h=>C.date(h.price_date)));
 assert.doesNotMatch(figure,/2022|2023|2026|09:00/);
 const ys=[...figure.matchAll(/cy="([\d.]+)"/g)].map(t=>+t[1]);
 assert.equal(ys.length,4);assert(Math.max(...ys)-Math.min(...ys)<4);
 assert.match(p,/<option value="all" selected>/);
 assert.doesNotMatch(C.scanPanel({history:[h('5','2024-06-09',8.347),...history]},offer),/Stable au centime/);
});
test('un bon sans heure de lecture garde sa date, un document sans date reste hors courbe',()=>{
 const noTime={...scan(a),time_source:'scan',scan_local:null};
 const undated={...scan(b),document_date:null,unit_price:'6',unit:'piece',basis:'HT',currency:'EUR'};
 const html=C.scanPanel({scans:[noTime,undated],history:[a]},offer);
 assert.match(html,/03\/01\/2026/);
 assert.match(html,/Date à vérifier/);assert.match(html,/hors graphique/);
 assert.equal((html.match(/<circle /g)||[]).length,1);
 assert.doesNotMatch(html.split('</figure>')[0],/15\/12\/2026/);
 assert(!C.scanPanel({scans:[{...noTime,document_date:'2026-02-31'}],history:[a]},offer).includes('<figure'));
});
test('graphe de longue série, dates des seuls documents et ordre réel malgré un scan inversé',()=>{
 const hlist=Array.from({length:11},(_,i)=>h('k'+i,'2026-01-'+String(1+2*i).padStart(2,'0'),3+i/100));
 hlist[5].price_date='2026-01-12';
 const scans=hlist.map((x,i)=>scan(x,'2026-05-'+String(20-i).padStart(2,'0')+'T10:00:00'));
 const p=C.scanPanel({history:hlist,scans},offer);
 const fig=p.split('</figure>')[0];
 assert.equal((fig.match(/<circle /g)||[]).length,11);
 assert(!fig.includes('/05/2026'));
 assert(!fig.includes('11/01/2026'));
 assert(fig.includes('12/01/2026'));
 assert(p.indexOf('<strong>21/01/2026')<p.indexOf('<strong>01/01/2026'));
});
