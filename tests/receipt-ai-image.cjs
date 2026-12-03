'use strict';
const assert=require('node:assert/strict'),sharp=require('sharp'),{prepare}=require('../server/document-ai-image.cjs'),A=require('../server/document-ai.cjs');
async function main(){let tests=0;const image=await sharp({create:{width:3000,height:4000,channels:3,background:'white'}}).composite([{input:Buffer.from('<svg width="3000" height="4000"><rect x="0" y="0" width="3000" height="220" fill="red"/><text x="80" y="3800" font-size="25">REF-TEST 2,00 4,50 EUR - bottom small columns</text></svg>')}]).jpeg().toBuffer();
const zero=await prepare(image,0),turned=await prepare(image,90);assert.equal(zero.audit.oriented_width,3000);assert.equal(zero.audit.oriented_height,4000);assert.equal(turned.audit.oriented_width,4000);assert.equal(turned.audit.oriented_height,3000);tests+=4;
assert.equal(zero.audit.requested_rotation,0);assert.equal(turned.audit.requested_rotation,90);assert.equal(turned.audit.text_orientation_verified,false);tests+=3;
assert.equal(zero.details.length,3);assert.equal(zero.details[0].top,0);assert.equal(zero.details.at(-1).bottom,1);assert(zero.details[0].bottom>zero.details[1].top);assert(zero.details[0].width>zero.info.width);tests+=5;
const top=await sharp(await sharp(zero.details[0].data).extract({left:0,top:0,width:20,height:20}).toBuffer()).stats();assert(top.channels[0].mean>200&&top.channels[1].mean<30);tests++;
const req=A.request(zero.data,'image/jpeg',zero.details),pictures=req.input[0].content.filter(c=>c.type==='input_image');assert.equal(pictures.length,4);assert(pictures.every(c=>c.detail==='high'));assert.equal(req.max_output_tokens,16000);assert.equal(req.store,false);tests+=4;
const exif=await sharp(image).withMetadata({orientation:6}).toBuffer(),oriented=await prepare(exif,0);assert.equal(oriented.audit.exif_orientation,6);assert.equal(oriented.audit.oriented_width,4000);assert.equal(oriented.audit.oriented_height,3000);tests+=3;
const small=await sharp(image).resize({width:800}).toBuffer(),s=await prepare(small,0);assert.equal(s.details.length,0);tests++;
console.log(JSON.stringify({resultat:'PASS',tests,moteur:'SHARP_REEL',images:'SYNTHETIQUES',openai_reel:false,orientation_texte_original:'NON_VERIFIEE',details_largeur:zero.details[0].width,vue_entiere_largeur:zero.info.width}));}
main().catch(e=>{console.error(e);process.exitCode=1;});
