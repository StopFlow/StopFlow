/* Human progress is independent from OCR uncertainty, selection and catalogue memory. */
(function(root,factory){const m=factory(typeof module==='object'?require('./stopflow-105-receipt-state.js'):root.stopflowReceiptState,typeof module==='object'?require('./stopflow-107-receipt-review-model.js'):root.stopflowReceiptReview);if(typeof module==='object')module.exports=m;else root.stopflowReceiptGuideModel=m;})(globalThis,(D,Q)=>{
'use strict';
const fields=['description','supplier_reference','quantity','unit','packaging_intact','quantity_diff','received_quantity','received_unit','temperature_relevant','temperature','observations','incident_kind'];
const snapshot=l=>Object.fromEntries(fields.map(k=>[k,String(l[k]??'')]));
// Readiness is derived from human inputs, including old drafts without per-row stamps.
const numeric=v=>/^-?\d+(?:[.,]\d+)?$/.test(String(v??''));
// The phone affordance and final readiness share this exact requirement.
function temperatureRequired(l,context,supplier){return l.type==='product'&&!(l.incident_kind==='missing'&&l.quantity_diff&&String(l.received_quantity)==='0')&&Boolean(l.temperature_relevant||context&&Q.temperature(l,context,supplier)==='cold');}
function temperaturePending(l,context,supplier){return temperatureRequired(l,context,supplier)&&!numeric(l.temperature);}
function problem(l,context,supplier){
 if(l.type!=='product')return null;
 const absent=l.incident_kind==='missing'&&l.quantity_diff&&String(l.received_quantity)==='0';
 if(absent)return null;
 if(!String(l.description||'').trim())return {field:'description',label:'désignation à renseigner'};
 if(l.uncertain_fields?.includes('reread_unmatched'))return {field:'description',label:'correspondance du rescan à vérifier'};
 if(!['yes','no'].includes(l.packaging_intact))return {field:'packaging_intact',label:'emballage à renseigner'};
 if(l.packaging_intact==='no'&&!String(l.observations||'').trim())return {field:'observations',label:'remarque sur l’emballage à renseigner'};
 if(l.quantity_diff?(!numeric(l.received_quantity)||Number(String(l.received_quantity).replace(',','.'))<0):(!numeric(l.quantity)||Number(String(l.quantity).replace(',','.'))<0))return {field:l.quantity_diff?'received_quantity':'quantity',label:l.quantity_diff?'quantité reçue à renseigner':'quantité du bon à vérifier'};
 if(temperaturePending(l,context,supplier))return {field:'temperature',label:'température mesurée à renseigner'};
 return null;
}
const checked=(l,context,supplier)=>!problem(l,context,supplier);
const uncertain=l=>(l.uncertain_fields||[]).length>0;
function counts(lines,context,supplier){const products=lines.filter(l=>l.type==='product');return {total:products.length,checked:products.filter(l=>checked(l,context,supplier)).length,remaining:products.filter(l=>!checked(l,context,supplier)).length,reading:products.filter(uncertain).length};}
function problems(lines,context,supplier){return lines.flatMap((l,index)=>{const p=problem(l,context,supplier);return p?[{...p,index,id:l.source_line_id,name:l.description||'Produit '+(index+1)}]:[]});}
function confirm(line,finish=D.finish,context,supplier){const staged=structuredClone(line);if(context&&Q.temperature(staged,context,supplier)==='cold')staged.temperature_relevant=true;const l=finish({lines:[staged]}).lines[0];l.physical_reviewed=true;l.physical_snapshot=snapshot(l);return l;}
function first(lines,context,supplier){return lines.findIndex(l=>l.type==='product'&&!checked(l,context,supplier));}
function rectAt(l,key,rotation,file){const g=l.source_geometry;if(!g||g.version!==1||g.space!=='ocr-oriented'||l.source_file_id!==file?.id||l.source_sha256!==file?.sha256||![0,90,180,270].includes(g.rotation))return null;const r=g.cells?.[key]||g.row;if(!r||!['x0','x1','y0','y1'].every(k=>Number.isFinite(r[k])&&r[k]>=0&&r[k]<=1)||r.x1<=r.x0||r.y1<=r.y0)return null;const angle=(rotation-g.rotation+360)%360,points=[[r.x0,r.y0],[r.x1,r.y0],[r.x0,r.y1],[r.x1,r.y1]].map(([x,y])=>angle===90?[1-y,x]:angle===180?[1-x,1-y]:angle===270?[y,1-x]:[x,y]);return {x0:Math.min(...points.map(p=>p[0])),x1:Math.max(...points.map(p=>p[0])),y0:Math.min(...points.map(p=>p[1])),y1:Math.max(...points.map(p=>p[1]))};}
const num=x=>/^\d+([.,]\d+)?$/.test(String(x??''))?Number(String(x).replace(',','.')):null;
// Display only the price information actually read; never infer HT/TTC or a stock unit.
function displayPrice(line){
 const value=num(line.unit_price),known=String(line.unit_price??'').trim()!=='',warnings=line.uncertain_fields||[];
 const uncertain=warnings.some(k=>['unit_price','currency','unit','pack_unit','pack_quantity','basis'].includes(k))||(value===null&&(known||line.price_printed===true));
 if(value===null)return {text:uncertain?'À vérifier':'—',uncertain};
 const money=value.toLocaleString('fr-BE',{minimumFractionDigits:2,maximumFractionDigits:4}),currency=line.currency==='EUR'?' €':line.currency?' '+line.currency:'';
 const rawUnit=String(line.pack_unit||line.unit||'').trim(),unit=warnings.some(k=>['unit','pack_unit','pack_quantity'].includes(k))||/^[\d\s.,€]+$/.test(rawUnit)?'':rawUnit.toLowerCase()==='l'?'L':rawUnit,pack=num(line.pack_quantity),denominator=unit?'/'+(pack!==null&&pack!==1?pack.toLocaleString('fr-BE')+' ':'')+unit:'';
 return {text:money+currency+denominator+(['HT','TTC'].includes(line.basis)&&!warnings.includes('basis')?' '+line.basis:''),uncertain};
}
// Phone display only: readable unit prices survive an uncertain billing unit.
// This neither derives a price from a line total nor authorizes a catalogue comparison.
function phonePrice(line){
 const raw=String(line.unit_price??'').trim(),value=num(raw.replace(/\s*(?:€|EUR)\s*$/i,''));
 if(value===null)return {text:'Prix à vérifier',uncertain:true};
 const unresolved=(line.uncertain_fields||[]).filter(k=>!(line.corrected_fields||[]).includes(k));
 const money=value.toLocaleString('fr-BE',{minimumFractionDigits:2,maximumFractionDigits:4});
 const currency=line.currency==='EUR'||/(?:€|EUR)\s*$/i.test(raw)?' €':line.currency?' '+line.currency:'';
 if(unresolved.includes('unit_price'))return {text:money+currency+' · À vérifier',uncertain:true};
 const units={kg:'kg',kilo:'kg',kilos:'kg',kilogramme:'kg',kilogrammes:'kg',g:'g',l:'L',litre:'L',litres:'L',ml:'mL',cl:'cL',piece:'pièce',pieces:'pièce','pièce':'pièce','pièces':'pièce',pc:'pièce',pce:'pièce',bouteille:'bouteille',bouteilles:'bouteille'};
 const unit=units[String(line.pack_unit||line.unit||'').trim().toLowerCase()],pack=num(line.pack_quantity);
 const suffix=unit&&!unresolved.some(k=>['unit','pack_unit','pack_quantity'].includes(k))?'/'+(pack!==null&&pack!==1?pack.toLocaleString('fr-BE')+' ':'')+unit:'';
 const basis=['HT','TTC'].includes(line.basis)&&!unresolved.includes('basis')?' '+line.basis:'';
 return {text:money+currency+suffix+basis,uncertain:unresolved.includes('currency')};
}
function displayDate(value){
 const s=String(value||'');if(!s)return 'Date à vérifier';
 const date=new Date(/^\d{4}-\d{2}-\d{2}$/.test(s)?s+'T12:00:00Z':s);
 return Number.isNaN(date.getTime())?'Date à vérifier':date.toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels',day:'2-digit',month:'2-digit',year:'numeric'});
}
function compare(line,offer,history,document){
 if((line.uncertain_fields||[]).some(k=>['unit_price','unit','pack_unit','pack_quantity','basis','currency','quantity','line_total','deposit','reread_unmatched'].includes(k)))return {ok:false,reason:'Lecture du prix ou du conditionnement à vérifier.'};
 if(typeof window!=='undefined'&&window.stopflowReceiptMemoryModel?.price(line).status==='review')return {ok:false,reason:'Prix ou montant de la ligne à vérifier sur le bon.'};
 const current=num(line.unit_price),pack=num(line.pack_quantity||'1'),unit=String(line.pack_unit||line.unit||'').trim().toLowerCase(),units={kg:['mass',1],g:['mass',.001],l:['volume',1],ml:['volume',.001],cl:['volume',.01],piece:['piece',1],'pièce':['piece',1]};
 if(current===null||!pack||!units[unit]||!['HT','TTC'].includes(line.basis)||line.currency!=='EUR')return {ok:false,reason:'Prix, unité, conditionnement, devise ou base HT/TTC à vérifier.'};
 if(!offer||offer.supplier_id!==document.supplier_id||String(offer.supplier_reference).trim()!==String(line.supplier_reference).trim()||line.uncertain_fields?.includes('supplier_reference'))return {ok:false,reason:'Référence fournisseur non confirmée ou ambiguë.'};
 if(typeof window!=='undefined'&&window.stopflowCentralCatalogue?.reviewHistory){
  const checked=window.stopflowCentralCatalogue.reviewHistory(history.filter(h=>h.offer_id===offer.id),null);
  if(checked.conflicts)return {ok:false,reason:'Prix contradictoires pour le même bon. Vérifiez les originaux.'};
  history=checked.series;
 }
 const compatible=history.filter(h=>h.offer_id===offer.id&&h.document_id!==document.id&&h.price_date<=document.date&&units[String(h.pack_unit).toLowerCase()]?.[0]===units[unit][0]&&Number(h.pack_quantity)>0&&h.basis===line.basis&&(!h.currency||h.currency==='EUR')&&num(h.pack_price)!==null).map(h=>({...h,comparable:num(h.pack_price)/(Number(h.pack_quantity)*units[String(h.pack_unit).toLowerCase()][1])*pack*units[unit][1]})).sort((a,b)=>String(b.price_date).localeCompare(String(a.price_date))||String(b.id).localeCompare(String(a.id)));
 const previous=compatible[0];if(previous&&previous.price_date===document.date)return {ok:false,reason:'Prix du même jour : ordre des confirmations non disponible pour établir un prix antérieur.'};if(previous&&new Set(compatible.filter(h=>h.price_date===previous.price_date).map(h=>h.comparable)).size>1)return {ok:false,reason:'Plusieurs prix confirmés différents à la même date : comparaison ambiguë.'};
 return previous?{ok:true,current,previous:Math.round(previous.comparable*10000)/10000,difference:Math.round((current-previous.comparable)*10000)/10000,date:previous.price_date,unit,pack,basis:line.basis,currency:'EUR'}:{ok:false,reason:'Aucun prix antérieur confirmé avec une unité, un conditionnement et une base HT/TTC compatibles.'};
}

function forSalle(state){
 const {doc,dep,data}=state;
 if(dep!=='salle'||!doc||!data||doc.departments?.length!==1||doc.departments[0]!=='salle')return false;
 if(['complete','legacy_received'].includes(doc.receipt_state))return doc.receipt_draft?.workflow_version==='salle1';
 // A legacy control with physical measurements keeps the full editor.
 return data.lines.every(l=>l.department==='salle'&&!l.packaging_intact&&!String(l.temperature??'').trim()&&(!l.incident_kind||l.incident_kind==='missing')&&(!l.quantity_diff||l.incident_kind==='missing'));
}
function salleAnswer(line,answer){
 const l=structuredClone(line);
 if(!['yes','no'].includes(answer)||l.type!=='product'||l.department!=='salle')throw Error('SALLE_ANSWER');
 const present=answer==='yes';
 if(!l.description?.trim()||l.uncertain_fields?.includes('reread_unmatched'))throw Error('SALLE_DESCRIPTION');
 if(present&&(!/^\d{1,7}([.,]\d{1,3})?$/.test(l.quantity)||Number(String(l.quantity).replace(',','.'))<=0))throw Error('SALLE_QUANTITY');
 Object.assign(l,{article_received:answer,received_quantity:present?String(l.quantity):'0',received_unit:l.unit||'',
  temperature_relevant:false,temperature:'',packaging_intact:'',conformity:present?'':'no',
  incident_kind:present?'':'missing',quantity_diff:!present,quantity_confirmed_same:present,physical_reviewed:true});
 l.physical_snapshot=snapshot(l);
 return l;
}
function salleValid(l){
 return l.type!=='product'||(['yes','no'].includes(l.article_received)&&l.physical_reviewed===true&&
  (l.article_received==='no'?l.incident_kind==='missing'&&l.received_quantity==='0':!l.incident_kind&&l.quantity_confirmed_same===true)&&
  fields.every(key=>String(l[key]??'')===l.physical_snapshot?.[key]));
}
function salleFinish(data){
 if(data.workflow_version!=='salle1'||Object.keys(data.pending_supplier_pages||{}).length||Object.keys(data.pending_rescans||{}).length)throw Error('RESCAN_REVIEW_REQUIRED');
 if(!data.lines.every(salleValid))throw Error('SALLE_UNANSWERED');
 const d=structuredClone(data);
 d.lines=d.lines.map(l=>l.type==='product'?salleAnswer(l,l.article_received):l);
 return d;
}
function scanDay(d){
 const t=new Date(d.created_at||d.updated_at);
 return Number.isNaN(t.getTime())?'':t.toLocaleDateString('sv-SE',{timeZone:'Europe/Brussels'});
}
function matchesRange(d,from,to){
 if(!from&&!to)return true;
 return [scanDay(d),d.document_date].some(day=>day&&(!from||day>=from)&&(!to||day<=to));
}
function newest(a,b){return (Date.parse(b.created_at||b.updated_at)||0)-(Date.parse(a.created_at||a.updated_at)||0)}

return {forSalle,salleAnswer,salleValid,salleFinish,scanDay,matchesRange,newest,fields,snapshot,temperatureRequired,temperaturePending,problem,problems,checked,uncertain,counts,confirm,first,rectAt,compare,displayPrice,phonePrice,displayDate};
});
