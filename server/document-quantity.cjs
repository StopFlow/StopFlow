'use strict';
const sharp=require('sharp'),P=require('../stopflow-111-receipt-memory-model.js');
// Re-read only the selected quantity cell. A disagreement requires a human;
// never infer a decimal separator by scaling an integer or using a deposit.
async function refine(candidates,input,worker){
 const meta=await sharp(input).metadata();
 try{
  await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:'0123456789,.'});
  for(const line of candidates.containers.slice(0,12)){
   const e=line.quantity_evidence,r=line.source_geometry?.cells?.quantity;if(!e||!r)continue;
   const left=Math.max(0,Math.floor(r.x0*meta.width)-5),top=Math.max(0,Math.floor(r.y0*meta.height)-5),right=Math.min(meta.width,Math.ceil(r.x1*meta.width)+6),bottom=Math.min(meta.height,Math.ceil(r.y1*meta.height)+6);if(right<=left||bottom<=top)continue;
   const crop=await sharp(input).extract({left,top,width:right-left,height:bottom-top}).resize({height:120}).extend({top:15,bottom:15,left:15,right:15,background:'#fff'}).png().toBuffer();
   const out=await worker.recognize(crop,{}, {text:true}),raw=out.data.text.trim(),value=P.quantityValue(raw);
   Object.assign(e,{cell_raw:raw,cell_confidence:out.data.confidence,cell_normalized:value,status:value!==''&&value===e.normalized&&out.data.confidence>=70?'consistent':'ambiguous'});
   if(e.status==='ambiguous')line.uncertain_fields=[...new Set([...line.uncertain_fields,'quantity'])];
  }
 }finally{await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''});}
 return candidates;
}
module.exports={refine};
