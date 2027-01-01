'use strict';
const {PDFDocument,StandardFonts,rgb}=require('pdf-lib');
const fmt=new Intl.NumberFormat('fr-BE',{maximumFractionDigits:12});
const units={portion:'portion',piece:'pièce',barquette:'barquette'};
const quantity=(n,u)=>fmt.format(n)+' '+(units[u]?units[u]+(n>1?'s':''):u);
const ink=rgb(.08,.17,.3),blue=rgb(.09,.29,.72),muted=rgb(.32,.4,.5),line=rgb(.83,.87,.92);
const fixes={'−':'-','→':'vers','≥':'>=','≤':'<=','℃':'°C','⅓':'1/3','⅔':'2/3','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8'};
const steps=text=>text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
async function render(r){
 const pdf=await PDFDocument.create();
 const normal=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const chars=new Set(normal.getCharacterSet());
 const clean=s=>Array.from(String(s).normalize('NFC').replace(/\s+/gu,' '),ch=>fixes[ch]??(chars.has(ch.codePointAt(0))?ch:'?')).join('').trim();
 pdf.setTitle(clean(r.title)+' · Fiche cuisine');pdf.setAuthor('StopFlow');pdf.setCreator('StopFlow');
 const W=595.28,H=841.89,L=44,R=W-L,B=H-68;
 let page,y;
 const draw=(s,x,top,size,font=normal,color=ink)=>page.drawText(s,{x,y:H-top-size,font,size,color});
 const right=(s,top,size,font=normal,color=muted)=>draw(s,R-font.widthOfTextAtSize(s,size),top,size,font,color);
 const rule=top=>page.drawLine({start:{x:L,y:H-top},end:{x:R,y:H-top},color:line,thickness:.8});
 function wrap(text,font,size,width){
   const lines=[];let current='';
   const fits=t=>font.widthOfTextAtSize(t,size)<=width;
   for(const word of clean(text).split(' ')){
     if(current&&!fits(current+' '+word)){lines.push(current);current='';}
     if(current)current+=' ';
     if(fits(word)){current+=word;continue;}
     for(const c of word){if(!fits(current+c)){lines.push(current);current='';}current+=c;}
   }
   if(current)lines.push(current);
   return lines;
 }
 function start(section){
   page=pdf.addPage([W,H]);
   draw('STOPFLOW    /    CUISINE',L,32,10,bold,blue);
   right('FICHE TECHNIQUE     •     V'+r.revision+'     /     '+r.updated,32,9,bold);
   rule(54); y=71;
   const size=section?16:25;
   for(const s of wrap(r.title,bold,size,R-L)){draw(s,L,y,size,bold);y+=size+5;}
   y+=6;draw(clean(quantity(r.servings,r.unit)),L,y,13,bold,blue);
   if(r.workMinutes>0){
     const h=Math.floor(r.workMinutes/60),m=r.workMinutes%60;
     right('Travail cumulé du lot    '+[h?h+' h':'',m?m+' min':''].filter(Boolean).join(' '),y+1,11,bold);
   }
   y+=34;
   if(section)heading(section+'  (suite)');
 }
 function heading(t){draw(t,L,y,15,bold);y+=26;rule(y);y+=9;}
 function ensure(n,section){if(y+n>B)start(section);}
 start();
 heading('Ingrédients');
 for(const item of r.items){
   const amount=clean(quantity(item.qty,item.unit));
   const width=R-L-20-Math.max(106,bold.widthOfTextAtSize(amount,11.5));
   const lines=wrap(item.label,normal,11.5,width);
   ensure(Math.min(500,lines.length*16+12),'Ingrédients');
   right(amount,y,11.5,bold,ink);
   for(const s of lines){ensure(16,'Ingrédients');draw(s,L,y,11.5);y+=16;}
   y+=4;rule(y);y+=9;
 }
 const list=steps(r.notes);
 y+=13;
 if(y+86>B)start();
 heading('Préparation');
 if(!list.length)draw('Préparation à compléter.',L,y,12,normal,muted);
 const numbered=list.length>1&&list.every((v,k)=>new RegExp('^'+(k+1)+'[.)]\\s+').test(v));
 for(const [k,value] of list.entries()){
   const lines=wrap(numbered?value.replace(/^\d+[.)]\s+/,''):value,normal,12,R-L-42);
   if(y+Math.min(3,lines.length)*18>B)start('Préparation');
   draw(String(k+1).padStart(2,'0'),L,y,12,bold,blue);
   for(const s of lines){ensure(18,'Préparation');draw(s,L+42,y,12);y+=18;}
   y+=12;
 }
 const pages=pdf.getPages();
 pages.forEach((p,k)=>{
   page=p;rule(H-48);
   draw('Consultez StopFlow pour vérifier la dernière version de la recette.',L,H-37,9,normal,muted);
   right((k+1)+' / '+pages.length,H-37,9,bold);
 });
 return Buffer.from(await pdf.save());
}
module.exports={render};
