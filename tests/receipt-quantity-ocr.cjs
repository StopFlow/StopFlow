'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),sharp=require('sharp'),{recognize}=require('../server/document-ocr.cjs');
const OUT=process.env.STOPFLOW_QUANTITY_OUTPUT||'/vercel/quantity';
async function main(){
 fs.mkdirSync(OUT,{recursive:true});const xs=[60,300,1000,1200,1380,1540,1740,1930];
 const rows=[['Article','Description','Vidange','Quantité','Unité','Prix','Total','TVA'],['P01','Produit frais fictif','0,00 €','2,50','kg','4,00','10,00','6'],['BC01','Bac moyen','2,00 €','2,00','pièce','1,00','2,00','21'],['BC02','Bac grand','2,00 €','12,00','pièce','1,00','12,00','21'],['BC03','Caisse entière','2,00 €','200','pièce','1,00','200,00','21'],['','Sous-total','','','','','224,00','']];
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="2100" height="1300"><rect width="100%" height="100%" fill="white"/><g font-family="DejaVu Sans" font-size="32" fill="#111"><text x="60" y="80">Fournisseur : Atelier fictif</text><text x="60" y="150">Bon n° FICTIF-26 — Date : 26/11/2026 — Prix HT — EUR</text>'+rows.map((r,i)=>r.map((s,j)=>'<text x="'+xs[j]+'" y="'+(310+i*110)+'">'+s+'</text>').join('')).join('')+'</g></svg>';
 const bytes=await sharp(Buffer.from(svg)).png().toBuffer();fs.writeFileSync(path.join(OUT,'bon-quantites-fictif.png'),bytes);const out=await recognize(bytes);fs.writeFileSync(path.join(OUT,'extraction.json'),JSON.stringify(out,null,2));
 const c=out.candidates;assert(c,'OCR_CANDIDATES_MISSING');assert.equal(c.lines.length,1,'COMPTEUR_PRODUITS');assert.equal(c.containers.length,3,'TROIS_TYPES_BACS');
 const trace=c.containers.map((l,i)=>({reference:l.supplier_reference,imprime:['2,00','12,00','200'][i],colonne:l.quantity_evidence?.column,ocr_brut:l.quantity_evidence?.row_raw,relecture_cellule:l.quantity_evidence?.cell_raw,interprete:l.quantity,consigne:l.deposit,statut:l.quantity_evidence?.status}));
 assert.deepEqual(c.containers.map(l=>l.quantity),['2','12','200']);assert(c.containers.every(l=>l.deposit==='2,00'));assert.equal(c.lines[0].quantity.replace(',','.'),'2.50');assert(c.containers.every(l=>l.source_geometry?.cells.quantity));
 const result={resultat:'PASS',moteur:out.engine,document:'SUBSTITUTION_FICTIVE_FORMAT_COLONNES_CORDIER',original_cordier:false,trace,produits:c.lines.length,bacs:c.containers.length,sous_total_exclu:true};fs.writeFileSync(path.join(OUT,'resultat.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}
main().catch(e=>{console.error(JSON.stringify({resultat:'ECHEC',type:e.name,motif:e.message.slice(0,200)}));process.exitCode=1;});
