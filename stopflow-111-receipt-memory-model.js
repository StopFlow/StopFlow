/* Same-line price evidence and explicit missing decision, shared by OCR and UI. */
(function(root,factory){const m=factory();if(typeof module==='object')module.exports=m;else root.stopflowReceiptMemoryModel=m;})(globalThis,()=>{
'use strict';
const number=x=>/^\d+(?:[.,]\d+)?$/.test(String(x??'').trim())&&Number.isFinite(Number(String(x).replace(',','.')))?Number(String(x).replace(',','.')):null;
const ref=v=>String(v??'').trim().toLowerCase();
// Only explicit billing units. Never derive them from a number or a pack size in a name.
const synonyms=new Map(Object.entries({
 kg:'kg',kgs:'kg',kilo:'kg',kilos:'kg',kilogramme:'kg',kilogrammes:'kg',
 g:'g',gr:'g',grs:'g',gramme:'g',grammes:'g',l:'l',lt:'l',ltr:'l',litre:'l',litres:'l',liter:'l',liters:'l',
 cl:'cl',centilitre:'cl',centilitres:'cl',ml:'ml',millilitre:'ml',millilitres:'ml',
 pc:'piece',pcs:'piece',pce:'piece',pces:'piece',piece:'piece',pieces:'piece','pièces':'piece','pièce':'piece'
}));
const billingUnit=v=>synonyms.get(ref(v).replace(/\.$/,''))||'';
const unit=v=>billingUnit(v)||ref(v);
function scanLine(source){
 const l=structuredClone(source);
 if(l.type!=='product'||l.source_section==='missing'||l.corrected_fields?.length)return l;
 const u=billingUnit(l.unit),raw=String(l.unit??'').trim();
 if(u)l.unit=u;
 else if(!raw||/^[\d.,\s€%]+$/.test(raw)||/^(?:eur|euros?)$/i.test(raw)){
  if(raw)l.source_unit_raw=raw;
  l.unit='';l.uncertain_fields=[...new Set([...(l.uncertain_fields||[]),'unit'])];
 }
 const name=String(l.description||'').replace(/\s+(?:offre\s+)?achetez\s+plus\s*[,!:–-]?\s*payez\s+moins[.!]?\s*$/i,'').trim();
 if(name&&name!==l.description){l.source_description_raw=l.description;l.description=name;}
 return l;
}
function unitReview(l){
 return !billingUnit(l.unit)||(l.uncertain_fields||[]).includes('unit');
}
function unitHint(line,context,supplier){
 const code=String(line.supplier_reference||'').trim();
 if(!supplier||!code||/[?\uFFFD]/.test(code)||line.uncertain_fields?.includes('supplier_reference'))return '';
 const matches=(context?.offers||[]).filter(o=>o.active!==false&&o.supplier_id===supplier&&String(o.supplier_reference||'').trim()===code);
 if(matches.length!==1)return '';
 const o=matches[0];
 return Number(o.pack_quantity)===1&&o.pack_price!=null?billingUnit(o.pack_unit):'';
}
function price(l){
 const errors=l.uncertain_fields||[],corrected=l.corrected_fields||[],printed=Boolean(l.price_printed||corrected.includes('unit_price')||!l.price_derivation&&String(l.unit_price??'').trim());
 const value=number(l.unit_price),q=number(l.quantity),total=number(l.line_total),u=unit(l.pack_unit||l.unit),basis=l.basis,currency=l.currency;
 const ambiguous=errors.some(k=>['unit_price','quantity','unit','pack_unit','pack_quantity','basis','currency','line_total'].includes(k)&&!corrected.includes(k));
 const pack=number(l.pack_quantity||'1');
 if(printed){const inconsistent=(!l.line_total_basis||l.line_total_basis===basis)&&pack===1&&q>0&&total!==null&&value!==null&&Math.abs(q*value-total)>.02;return {status:ambiguous||inconsistent||value===null||q===0||!billingUnit(u)||!(pack>0)?'review':corrected.includes('unit_price')?'corrected':'read',value,unit:u,basis,currency,reason:inconsistent?'Montant, quantité et prix imprimé incohérents.':''};}
 if(total===null)return {status:l.price_printed||errors.includes('unit_price')?'review':'absent',value:null,unit:u,basis,currency};
 if(l.line_total_basis&&l.line_total_basis!==basis||ambiguous||!q||q<=0||!['kg','g','l','cl','ml','piece'].includes(u)||pack!==1||unit(l.unit)!==u||!['HT','TTC'].includes(basis)||currency!=='EUR'||l.line_total_net===false||Number(l.deposit?.replace?.(',','.')||0)>0&&!l.line_total_net)return {status:'review',value:null,unit:u,basis,currency,reason:'Quantité, montant net, unité, conditionnement ou base à vérifier.'};
 return {status:'calculated',value:Math.round(total/q*10000)/10000,unit:u,basis,currency,net:total,quantity:q};
}
function applyPrice(line){const l=structuredClone(line),p=price(l);if(p.status==='calculated'){l.unit_price=String(p.value);l.pack_unit=p.unit;l.pack_quantity='1';l.price_derivation={kind:'calculated',net:p.net,quantity:p.quantity,unit:p.unit,basis:p.basis,currency:p.currency};}return l;}
const isMissing=l=>l.incident_kind==='missing'&&l.quantity_diff===true&&number(l.received_quantity)===0;
function missing(l,on){const n=structuredClone(l);if(on){if(!isMissing(n))n.missing_restore=Object.fromEntries(['incident_kind','quantity_diff','received_quantity','received_unit','temperature','temperature_relevant','packaging_intact','conformity','quantity_confirmed_same'].map(k=>[k,n[k]??'']));Object.assign(n,{incident_kind:'missing',quantity_diff:true,received_quantity:'0',received_unit:n.unit||'',temperature:'',temperature_relevant:false,packaging_intact:'',conformity:'no',quantity_confirmed_same:false});}else {Object.assign(n,n.missing_restore||{incident_kind:'',quantity_diff:false,received_quantity:'',temperature:'',temperature_relevant:false,packaging_intact:'',conformity:'',quantity_confirmed_same:false});delete n.missing_restore;}delete n.physical_reviewed;delete n.physical_snapshot;return n;}
const temperature=v=>/^-?\d{1,3}(?:[.,]\d{1,2})?$/.test(String(v))?String(v).replace('.',','):v===''?'':null;
// Only a decimal separator may have surrounding OCR whitespace. Never join
// bare digits ("2 00"), divide an integer by 100, or consume a currency amount.
function quantityValue(raw){const s=String(raw??'').normalize('NFKC').trim().replace(/\s*([.,])\s*/g,'$1');return /^\d+(?:[.,]\d+)?$/.test(s)&&Number.isFinite(Number(s.replace(',','.')))?String(Number(s.replace(',','.'))):'';}
function quantity(line){const value=quantityValue(line.quantity),e=line.quantity_evidence,corrected=line.corrected_fields?.includes('quantity'),whole=value!==''&&Number.isSafeInteger(Number(value));const moneyUnit=/^(?:€|eur|euros?)$/i.test(String(line.unit||'').trim());const review=Boolean(!whole||moneyUnit||!corrected&&(!e||['ambiguous','unavailable','legacy-unverified'].includes(e.status)||line.uncertain_fields?.includes('quantity')));return {value,review,raw:e?.row_raw??String(line.quantity??''),reason:moneyUnit?'Une somme en euros n’est pas un nombre de bacs.':!whole?'Le nombre de bacs doit être un entier : comparez avec la cellule imprimée.':!e&&!corrected?'Ancienne lecture sans vérification de la cellule.':e?.status==='ambiguous'?'Les deux lectures de la cellule diffèrent.':'Comparez avec la quantité imprimée.'};}
// Classify a returnable item, never a food merely sold "en bac".
// This also repairs legacy reading/local-rescue arrays without rewriting the source.
function isContainer(l){
 if(l.source_section==='containers'||l.type==='deposit')return true;
 const d=String(l.description||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
 const vessel=/^(?:bacs?|caisses?|casiers?|palettes?|emballages?|eps)\b/.test(d);
 const returnable=/\b(?:caution|consignes?|vidanges?|a rendre|retournables?|vides?)\b/.test(d);
 const emptyType=/^(?:bacs?|caisses?)\s+(?:moyens?|grands?|petits?|entieres?|europe|isothermes?|gris|bleus?|verts?|rouges?|plastiques?)(?:\s|$)/.test(d);
 return vessel&&returnable||emptyType;
}
// Printed section/accounting labels are not articles, even when OCR prefixes '*'.
const label=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/^[^a-z0-9]+/,'').replace(/\s+/g,' ').trim();
// Commercial messages are not delivered items. Keep the source in excluded_lines
// on resume, including any previous inputs, without counting it as a control.
function promotion(d){
 const words=d.replace(/\+/g,' plus ').replace(/[−–—-]/g,' moins ').replace(/[^a-z0-9]+/g,' ').trim();
 return /^(?:(?:offre|promo(?:tion)?|avantage|ht|achetez|prenez|achete|prend) )*plus (?:et )?pay(?:ez|er|e) moins(?: |$)/.test(words)||
  /^(?:remise|reduction|rabais|ristourne|escompte|promotion|promo)(?:\s+(?:immediate?|sur facture|commerciale?|ht|ttc|fidelite|exceptionnelle?))?\s*(?:[:%€−–—+.,\d -]|eur)*$/.test(d);
}
function rowRole(l){const d=label(l.description);
 if(!ref(l.supplier_reference)&&promotion(d))return 'accounting';
 if(/^(?:sous[ -]?total|total(?:\s+(?:ht|ttc|tva|net|a payer))?|reports?|a reporter|recapitulatif\s+tva)\b/.test(d)||/^(?:tva|base imposable)\s*(?:\d|%|$)/.test(d))return 'accounting';
 if(/^(?:articles?|produits?)\s+(?:manquants?|livres?)\s*[:.—-]?$/.test(d)||/^(?:reference|article)\s+description\b/.test(d))return 'heading';
 if(isContainer(l))return 'container';
 return l.source_section==='missing'||l.reported_missing===true?'missing':'product';
}
function classify(data){
 const d=structuredClone(data),products=[],containers=[],byId=new Map(),missing=[],excluded=[...(d.excluded_lines||[])];
 // Assess all pages together. A lost OCR reference alone must never discard
 // a quantity, price, lot, operator correction or a manual line.
 const referenced=(d.lines||[]).some(l=>ref(l.supplier_reference)&&rowRole(l)==='product');
 for(const source of [...(d.lines||[]),...(d.containers||[]).map(l=>({...l,source_section:'containers'})),...(d.missing_lines||[]).map(l=>({...l,source_section:'missing'}))]){
  const l=structuredClone(source),role=rowRole(l);
  if(referenced&&role==='product'&&!ref(l.supplier_reference)&&(l.source_rows?.length||l.source_file_id)&&
     !l.lots?.length&&!l.corrected_fields?.length&&!l.quantity_diff&&!l.physical_reviewed&&!l.product_id&&
     !['quantity','unit','unit_price','line_total','received_quantity','temperature','packaging_intact','observations'].some(k=>ref(l[k]))){
   excluded.push({...l,classification_reason:'unreferenced_text'});continue;
  }
  if(l.lots?.length&&!l.corrected_fields?.includes('lots')){const suspect=l.lots.filter(v=>!/[0-9]/.test(v)||/\s/.test(String(v).replace(/^(?:n[°o]?\s*)?lot\s*[:#-]?\s*/i,'')));if(suspect.length){l.lots_review=[...new Set([...(l.lots_review||[]),...suspect])];l.lots=l.lots.filter(v=>!suspect.includes(v));l.uncertain_fields=[...new Set([...(l.uncertain_fields||[]),'lots'])];}}
  if(['accounting','heading'].includes(role)){excluded.push({...l,classification_reason:role});continue;}
  if(role==='missing'){if(!l.source_line_id||!missing.some(m=>m.source_line_id===l.source_line_id))missing.push(l);continue;}
  if(role!=='container'){products.push(l);continue;}
  const moved=l.type!=='deposit'||l.source_section!=='containers';
  l.type='deposit';l.source_section='containers';l.received_count??='';l.returned_count??='';
  if(moved){l.classification_origin||='returnable_label_v1';l.quantity_evidence||={version:1,column:'quantity',row_raw:String(l.quantity??''),status:'legacy-unverified'};}
  if(l.source_line_id&&byId.has(l.source_line_id)){
   const old=byId.get(l.source_line_id);
   // Only the same source identity may be coalesced, never a repeated reference.
   for(const [k,v] of Object.entries(l))if(v!==''&&v!==null&&v!==undefined)old[k]=structuredClone(v);
  }else{containers.push(l);if(l.source_line_id)byId.set(l.source_line_id,l);}
 }
 if(/^[A-Z]{2}\s*[\d.\s]{10,16}$/.test(String(d.number||''))){d.uncertain_header_fields=[...new Set([...(d.uncertain_header_fields||[]),'number'])];d.header_review={number:d.number,reason:'POSSIBLE_TAX_IDENTIFIER'};}
 d.lines=products;d.containers=containers;d.missing_lines=missing;d.excluded_lines=excluded;
 return d;
}
return {number,ref,unit,billingUnit,scanLine,unitReview,unitHint,price,applyPrice,isMissing,missing,temperature,quantityValue,quantity,isContainer,rowRole,classify};
});
