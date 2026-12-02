'use strict';
const {raw,row}=require('./receipt-ai-model.cjs');
function document(){const d=structuredClone(raw);d.rows.push(...Array.from({length:27},(_,i)=>row('F'+i,'Produit alimentaire fictif '+i)));let y=300;const height=3000;for(const l of d.rows){l.row_bounds=[.02,(y-25)/height,.98,(y+8)/height];y+=70;if(l.lots.length)y+=35;}return d;}
function svg(){const d=document(),xs=[45,185,1040,1190,1350,1490,1670,1880],esc=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));let y=300;const lines=[];for(const l of d.rows){const a=[l.supplier_reference,l.description,l.deposit,l.quantity,l.unit,l.unit_price,l.line_total,l.tax];lines.push(a.map((x,i)=>`<text x="${xs[i]}" y="${y}">${esc(x)}</text>`).join(''));y+=70;for(const lot of l.lots){lines.push(`<text x="185" y="${y-35}">Lot : ${esc(lot)}</text>`);}}
 return `<svg xmlns="http://www.w3.org/2000/svg" width="2100" height="3000"><rect width="100%" height="100%" fill="white"/><g fill="#111" font-family="DejaVu Sans" font-size="24"><text x="45" y="70">Fournisseur : Maison fictive — colonnes Cordier</text><text x="45" y="130">Bon n° FICTIF-808758 · Date : 02/12/2026 · HT · EUR</text>${['Article','Description','Vidange','Quantité','Unité','Prix unitaire','Total','TVA'].map((x,i)=>`<text x="${xs[i]}" y="220">${x}</text>`).join('')}${lines.join('')}</g></svg>`;
}
module.exports={document,svg};
