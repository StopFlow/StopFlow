'use strict';
const assert=require('node:assert/strict'),P=require('../stopflow-111-receipt-memory-model.js'),Q=require('../stopflow-107-receipt-review-model.js'),D=require('../stopflow-105-receipt-state.js');
let tests=0;const check=(a,b)=>{assert.deepEqual(a,b);tests++;};
const legacy={source_line_id:'201-a',source_file_id:'photo',source_sha256:'sha',type:'product',source_section:'delivered',supplier_reference:'201',description:'BAC VIANDE ROUGE EU2 - CAUTION',quantity:'200',unit:'Pièce',temperature:'3,5',observations:'Saisie conservée',packaging_intact:'yes',confirm_catalogue:false};
const eps={...legacy,source_line_id:'226-a',supplier_reference:'226',description:'EPS VERT 246 / 24603 CAUTION',quantity:'1.00'};
const food={...legacy,source_line_id:'food',supplier_reference:'FOOD',description:'Fromage frais en bac',quantity:'2,50',unit:'kg'};
const input={lines:[legacy,food,eps],containers:[]},d=P.classify(input);
check(d.lines.map(l=>l.source_line_id),['food']);check(d.containers.map(l=>l.supplier_reference),['201','226']);check(input.lines.length,3);check(d.containers[0].quantity,'200');check(P.quantity(d.containers[0]).review,true);check(d.containers[0].observations,'Saisie conservée');check(d.containers[0].temperature,'3,5');check(d.containers[0].returned_count,'');
check(P.classify(d),d);check(P.classify({lines:[legacy],containers:[{...d.containers[0],received_count:'2',returned_count:'0'}]}).containers.length,1);check(P.classify({lines:[legacy,{...legacy,source_line_id:'201-b'}]}).containers.length,2);
for(const description of ['Viande rouge en bac','Bac de glace chocolat 2,5 kg','Sauce tomate en bac','Salade en caisse'])check(P.isContainer({description,type:'product'}),false);
const corrected={...d.containers[0],quantity:'2',corrected_fields:['quantity'],received_count:'2',returned_count:'0'},next={...corrected,quantity:'200',corrected_fields:[],temperature:'',observations:'',quantity_evidence:{row_raw:'200',cell_raw:'2,00',status:'ambiguous'}};
const plan=Q.plan([corrected],[next]);check(plan.safe,true);const merged=P.classify({lines:Q.merge([corrected],[next],plan.pairs)}).containers[0];check(merged.quantity,'2');check(merged.temperature,'3,5');check(merged.observations,'Saisie conservée');check(merged.returned_count,'0');check(P.quantity(merged).review,false);
for(const [raw,want] of [['2,00','2'],['12,00','12'],['200','200']]){const n=P.classify({lines:[{...legacy,quantity:raw,quantity_evidence:{status:'consistent',row_raw:raw}}]}).containers[0];check(P.quantity(n).value,want);check(P.quantity(n).review,false);}
check(P.quantity({...legacy,quantity:'2,00 €'}).review,true);
const values=new Map(),storage={get length(){return values.size;},key:i=>[...values.keys()][i],getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
for(const [actor,dep,id] of [['A','cuisine','discard'],['A','salle','discard'],['A','cuisine','keep'],['B','cuisine','discard']])storage.setItem(D.draftKey(actor,dep,id),JSON.stringify({doc:{id},data:{}}));
D.forgetDraft(storage,'A','discard');check(storage.length,2);check(D.drafts(storage,'A','cuisine')[0].doc.id,'keep');check(D.drafts(storage,'B','cuisine')[0].doc.id,'discard');
check(D.deletable({phase:'draft',receipt_state:'draft'}),true);for(const doc of [{phase:'reviewed',receipt_state:'draft'},{phase:'draft',receipt_state:'pdf_pending'},{phase:'draft',receipt_state:'complete'},{phase:'draft',receipt_state:'draft',completed_control_id:'job'}])check(D.deletable(doc),false);
console.log(JSON.stringify({resultat:'PASS',tests,mode:'REPRISE_ANCIENNE_CAUTION_RESCAN_SECOURS_SYNTHESE'}));
