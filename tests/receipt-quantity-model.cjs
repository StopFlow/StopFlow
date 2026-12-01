'use strict';
const assert=require('node:assert/strict'),{parse,decimal}=require('../server/document-lines.cjs'),P=require('../stopflow-111-receipt-memory-model.js'),Q=require('../stopflow-107-receipt-review-model.js');
let tests=0;const check=(a,b)=>{assert.deepEqual(a,b);tests++;};
for(const [raw,want] of [['2,00','2'],['12,00','12'],['200','200'],['2 , 00','2'],['2,50','2.5'],['2 00',''],['2,00 €',''],['','']])check(P.quantityValue(raw),want);
const row=(index,a)=>({index,y:index*50,words:a.map(([x,text])=>({text,confidence:95,bbox:{x0:x,x1:x+String(text).length*8,y0:index*50,y1:index*50+20}}))});
const header=row(1,[[20,'Article'],[180,'Description'],[500,'Vidange'],[640,'Quantité'],[780,'Unité'],[900,'Prix'],[1000,'Total']]);
for(const [raw,want] of [['2,00','2'],['12,00','12'],['200','200']]){
 const d=parse([header,row(2,[[20,'BAC'],[180,'Bac fictif CAUTION'],[500,'2,00 €'],[640,raw],[780,'pièce']]),row(3,[[180,'Sous-total'],[1000,'2,00']])],1,{width:1200,height:300,rotation:0});
 check(d.containers.length,1);check(d.lines.length,0);check(d.containers[0].quantity,want);check(d.containers[0].deposit,'2,00');check(d.containers[0].quantity_evidence.row_raw,raw);check(d.containers[0].quantity_evidence.column,'quantity');
}
const old={supplier_reference:'BAC',description:'Bac fictif',quantity:'200',source_line_id:'id',received_count:'',returned_count:'0'};
check(P.quantity({...old,unit:'EUR',quantity_evidence:{status:'consistent'}}).review,true);check(P.quantity(old).review,true);check(P.quantity({...old,quantity_evidence:{status:'legacy-unverified'}}).review,true);check(P.quantity({...old,quantity_evidence:{version:1,row_raw:'200',normalized:'200',status:'consistent'}}).review,false);
const corrected={...old,quantity:'2',corrected_fields:['quantity'],observations:'Papier vérifié'},next={...old,quantity_evidence:{version:1,row_raw:'200',cell_raw:'2,00',status:'ambiguous'}};
check(P.quantity(next).review,true);check(P.quantity({...next,quantity:'2.5',quantity_evidence:{status:'consistent'}}).review,true);
const merged=Q.merge([corrected],[next],[0])[0];check(merged.quantity,'2');check(merged.received_count,'');check(merged.returned_count,'0');check(P.quantity(merged).review,false);check(JSON.parse(JSON.stringify(merged)).observations,'Papier vérifié');
check(decimal('2 ,00'),'2,00');check(decimal('2 00'),'');
console.log(JSON.stringify({resultat:'PASS',tests,mode:'QUANTITES_COLONNES_RESCAN_SYNTHESE'}));
