/* Reference identity is supplier + exact reference. Names are search labels, never merge keys. */
(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.stopflowInventoryModel=api;})(globalThis,()=>{
 'use strict';const unit=v=>({'pièce':'piece','pièces':'piece',pieces:'piece',pcs:'piece',pc:'piece',litre:'l',litres:'l',bouteilles:'bouteille',kilogramme:'kg',kilogrammes:'kg'})[String(v||'').trim().toLowerCase()]||String(v||'').trim().toLowerCase();
 const key=(p,o)=>o?(o.supplier_reference?.trim()?'s:'+o.supplier_id+':r:'+o.supplier_reference:'o:'+o.id):'p:'+p.id;
 function references(c){
  const rows=[],vendors=new Map(),groups=new Map();
  for(const s of c.suppliers||[])if(!vendors.has(s.id))vendors.set(s.id,s);
  for(const o of c.offers||[]){
   if(!o.active)continue;
   if(!groups.has(o.product_id))groups.set(o.product_id,[]);
   groups.get(o.product_id).push(o);
  }
  for(const p of c.products||[]){
   const offers=groups.get(p.id)||[null];
   for(const o of offers){const supplier=o&&vendors.get(o.supplier_id);if(o&&!supplier)continue;const origin=c.origins?.[p.id]||(o?.price_source?'receipt':'manual');rows.push({key:key(p,o),product_id:p.id,offer_id:o?.id||null,name:p.name,reference:o?.supplier_reference||'',supplier_id:supplier?.id||null,supplier:supplier?.name||'',category:p.category,unit:unit(p.unit),active:p.active&&(!o||o.active)&&(!supplier||supplier.active),origin,target_hint:origin==='receipt'&&Number(p.target)===0?null:p.target});}}return rows;}
 const fold=q=>String(q??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr-BE');
 const index=new WeakMap();
 const tokens=q=>fold(q).split(/\s+/).filter(Boolean);
 function matches(ref,words){
  let s=index.get(ref);
  if(!s||s.name!==ref.name||s.code!==ref.reference||s.vendor!==ref.supplier){
   s={name:ref.name,code:ref.reference,vendor:ref.supplier,text:fold([ref.name,ref.reference,ref.supplier].join(' '))};
   index.set(ref,s);
  }
  return words.every(w=>s.text.includes(w));
 }
 const search=(ref,q)=>matches(ref,tokens(q));
 function find(refs,q,limit=40){
  const words=tokens(q),result=[];
  if(!words.length||limit<=0)return result;
  for(const r of refs)if(r.active&&matches(r,words)){
   result.push(r);
   if(result.length>=limit)break;
  }
  return result;
 }
 const line=r=>({...structuredClone(r),stock:'',note:''});
 const input=n=>n===null||n===undefined?'':String(n);
 const number=v=>{const s=String(v??'').replace(',','.');return /^\d{1,7}(\.\d{1,3})?$/.test(s)&&Number(s)<=1000000?Number(s):null;};
 const money=n=>n==null?'Prix à renseigner':Number(n).toLocaleString('fr-BE',{style:'currency',currency:'EUR'});
 const quantity=n=>n==null?'Non compté':Number(n).toLocaleString('fr-BE',{maximumFractionDigits:6});
 const label=u=>({piece:'pièce',l:'L'})[u]||u;
 const canCompare=(a,b)=>a.comparable&&b.comparable&&a.price_basis===b.price_basis;
 const best=(options,o)=>o.comparable&&!options.some(v=>canCompare(v,o)&&v.unit_price<o.unit_price);
 function add(lines,r){const index=lines.findIndex(l=>l.key===r.key);return index>=0?{lines,index,added:false}:{lines:[...lines,line(r)],index:lines.length,added:true};}
 return {unit,key,references,search,find,line,input,number,money,quantity,label,canCompare,best,add};
});
