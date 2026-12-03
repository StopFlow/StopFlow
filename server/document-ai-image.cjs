'use strict';
// One original, EXIF orientation then the operator's explicit clockwise rotation.
// Local crops supplement the overview; no additional provider call or OCR service.
const crypto=require('node:crypto'),sharp=require('sharp');
async function prepare(bytes,rotation){
 if(![0,90,180,270].includes(rotation))throw Error('AI_IMAGE_ROTATION');
 const metadata=await sharp(bytes,{limitInputPixels:50000000}).metadata();
 const original=await sharp(bytes,{limitInputPixels:50000000}).autoOrient().rotate(rotation).flatten({background:'#fff'}).png().toBuffer({resolveWithObject:true});
 const image=await sharp(original.data).resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).jpeg({quality:95}).toBuffer({resolveWithObject:true});
 const details=[],width=original.info.width,height=original.info.height;
 // A small original cannot gain detail by upscaling. Large pages retain readable
 // columns in overlapping full-width strips, with explicit overview coordinates.
 if(Math.max(width,height)>2200){const count=height>width?3:2;
  for(let n=0;n<count;n++){const top=Math.max(0,Math.floor(height*(n/count-.025))),bottom=Math.min(height,Math.ceil(height*((n+1)/count+.025)));
   const p=await sharp(original.data).extract({left:0,top,width,height:bottom-top}).resize({width:2400,height:1800,fit:'inside',withoutEnlargement:true}).jpeg({quality:95}).toBuffer({resolveWithObject:true});
   details.push({data:p.data,top:top/height,bottom:bottom/height,width:p.info.width,height:p.info.height});
  }
 }
 const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
 return {...image,details,audit:{version:1,exif_orientation:metadata.orientation||1,requested_rotation:rotation,text_orientation_verified:false,oriented_width:width,oriented_height:height,overview:{width:image.info.width,height:image.info.height,sha256:digest(image.data)},details:details.map(p=>({top:p.top,bottom:p.bottom,width:p.width,height:p.height,sha256:digest(p.data)}))}};
}
module.exports={prepare};
