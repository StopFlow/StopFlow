/* Suggestions explicites, jamais une unité imposée. */
(function(root){
 'use strict';
 const factor={g:['kg',.001],kg:['kg',1],l:['l',1],ml:['l',.001],cl:['l',.01],piece:['piece',1]};
 const norm=s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
 function hint(label){
   const s=norm(label);
   if(/[\d]\s*\/\s*[\d]|[\d]\s*(?:x|×|\*)\s*[\d]+\s*(?:x|×|\*)|\d\s*[-–+]\s*\d/.test(s))return null;
   const hits=[...s.matchAll(/(?:^|[^a-z0-9.,])(?:(\d{1,4})\s*[x×*]\s*)?(\d{1,6}(?:[.,]\d{1,4})?)\s*(kg|g|ml|cl|l|pieces?|pcs?|pces?)\b/g)];
   if(hits.length!==1)return null;
   const [,n,q,u]=hits[0],unit=u.startsWith('p')?'piece':u;
   if(/^\s*[x×*]\s*\d/.test(s.slice(hits[0].index+hits[0][0].length)))return null;
   const size=Number((+(n||1)*+q.replace(',','.')*factor[unit][1]).toFixed(6));
   if(!size||size>1e6||unit==='piece'&&!Number.isInteger(size))return null;
   return {size,unit:factor[unit][0]};
 }
 // La marque élargit la recherche. Elle ne prouve pas l’équivalence.
 function chocolate(label){
   const s=norm(label);
   const brand=/\bcallebaut\b/.test(s);
   if(!brand&&!/\bchoc(?:olat\w*)?\b/.test(s))return null;
   const shade=/\bblanc(?:he)?\b/.test(s)?'blanc':/\blait\b/.test(s)?'lait':/\b(noir|fondant)\b/.test(s)?'noir':'';
   const strengths=[...s.matchAll(/\b(\d{1,2}(?:[.,]\d+)?)\s*%/g)];
   const strength=strengths.length===1?Number(strengths[0][1].replace(',','.')):null;
   const codes=brand?[...s.matchAll(/(?:^|\s)(\d{3,4}|w2|rb1)(?=-[a-z]|\s|$)(?!\s*(?:kg|g|ml|cl|l|pieces?|%|[x×]\s*\d)\b)/g)]:[];
   return {brand,shade,strength,code:codes.length===1?codes[0][1].toUpperCase():''};
 }
 function distinction(labels){
   const values=labels.map(chocolate).filter(Boolean);
   const different=k=>new Set(values.map(x=>x[k]).filter(Boolean)).size>1;
   if(different('shade'))return 'Chocolats de types différents. Séparez le noir, le lait et le blanc.';
   if(different('code'))return 'Codes Callebaut différents. Comparez chaque variété séparément.';
   if(different('strength'))return 'Pourcentages de chocolat différents. Retirez les offres non équivalentes.';
   return '';
 }
 function latest(x,day){
   if(!x.live||!x.oid||x.currency!=='EUR'||!x.u||!(x.q>0))return null;
   const rows=x.h.filter(y=>y[8]==='applied'&&['invoice','delivery'].includes(y[7]));
   if(!rows.length||rows.some(y=>!y[0]))return null;
   const seen=rows.filter(y=>y[0]<=day),d=seen.map(y=>y[0]).sort().pop();
   const same=seen.filter(y=>y[0]===d),bills=same.filter(y=>y[7]==='invoice');
   const points=bills.length?bills:same;
   if(!points.length||points.some(y=>y[4]!==x.u||+y[3]!==+x.q||y[5]!=='HT'||!(y[2]>0)||+y[2]!==+points[0][2]))return null;
   return {day:d,cost:+points[0][2]};
 }
 const stamp=x=>JSON.stringify([x.pid,x.sid,x.r,x.name,x.fmt,x.u,+x.q,x.desc]);
 function init(x){
   const f=factor[x.u],automatic=f&&x.u!=='piece'&&+x.q>0;
   const proposed=automatic?{unit:f[0],size:Number((x.q*f[1]).toFixed(6))}:x.q==1?hint(x.name):null;
   return {offer:x.oid,stamp:stamp(x),size:proposed?.size??'',unit:proposed?.unit||'piece',fixed:!!automatic};
 }
 const format=u=>({kg:'kg',l:'L',piece:'pièce'})[u]||u;
 function moves(host,dep){
   const allowed=()=>root.stopflow070CardNavigation?.hasPermission('articles.manage',dep);
   if(!['cuisine','salle'].includes(dep)||!allowed())return;
   const grid=host.querySelector('.sf70-card-grid');
   if(!grid)return;
   const wrap=document.createElement('div'),panel=document.createElement('aside');
   wrap.className='sf140-wrap';panel.className='sf140-moves';
   grid.replaceWith(wrap);wrap.append(grid,panel);
   const id=session.id;
   const live=()=>panel.isConnected&&session?.id===id&&allowed()&&root.stopflow070CardNavigation.runtime.currentZone===dep&&!host.classList.contains('hidden');
   const euro=x=>Number(x).toLocaleString('fr-BE',{minimumFractionDigits:2,maximumFractionDigits:4})+' €';
   const date=x=>String(x).split('-').reverse().join('/');
   const add=(parent,tag,text,cls='')=>{
     const node=document.createElement(tag);node.className=cls;node.textContent=text;parent.append(node);return node;
   };
   add(panel,'h3','Prix d’achat');
   const caption=add(panel,'small','Deux dernières dates de facture sur 12 mois · HTVA');
   const content=add(panel,'div','Lecture des variations…');
   let data=[],up=true;
   function show(){
     content.replaceChildren();
     const tabs=add(content,'div','','sf140-switch');
     for(const flag of [true,false]){
       const b=add(tabs,'button',flag?'↑ 10 hausses':'↓ 10 baisses');
       b.type='button';b.setAttribute('aria-pressed',String(up===flag));
       b.onclick=()=>{up=flag;show();};
     }
     const items=data.filter(x=>x.up===up).slice(0,10);
     if(!items.length)add(content,'p','Aucune variation comparable dans ce sens.');
     for(const x of items){
       const details=add(content,'details','');
       const summary=add(details,'summary','');
       add(summary,'span',x.name);
       add(summary,'b',(up?'+':'−')+(Math.abs(x.pct)||'<0,01').toLocaleString('fr-BE')+' %',up?'sf140-up':'sf140-down');
       add(details,'small',[x.supplier,x.ref,x.pack+' '+format(x.unit)].filter(Boolean).join(' · '));
       add(details,'small',date(x.before)+' · '+euro(x.prior)+' → '+date(x.date)+' · '+euro(x.price));
     }
   }
   const watch=new MutationObserver(()=>{
     if(!live()){panel.replaceChildren();data=[];watch.disconnect();}
   });
   watch.observe(host,{attributes:true,attributeFilter:['class'],childList:true});
   const app=document.getElementById('app');
   watch.observe(app,{attributes:true,attributeFilter:['class']});
   async function fetchMoves(){
     if(!live()){watch.disconnect();return;}
     try{
       const res=await supabaseClient.rpc('pilot_price_moves',{p_service:dep});
       if(!live())return;
       if(res.error||!Array.isArray(res.data))throw Error();
       data=res.data;show();
     }catch{
       if(!live())return;
       content.replaceChildren();
       caption.textContent='Variations indisponibles pour le moment.';
       const b=add(content,'button','Réessayer');b.type='button';b.onclick=()=>{caption.textContent='Deux dernières dates de facture sur 12 mois · HTVA';void fetchMoves();};
     }
   }
   setTimeout(fetchMoves,300);
 }
 const api={hint,latest,init,stamp,format,moves,chocolate,distinction};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.stopflowFormats=Object.freeze(api);
})(globalThis);
