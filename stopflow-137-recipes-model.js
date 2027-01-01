/* StopFlow • fiche technique commune. Tous les coûts sont en euros HTVA.
   Les prix nets sont relus à chaque ouverture et ne font jamais partie des écritures. */
(function(root){
 'use strict';
 const units={g:['mass',1],kg:['mass',1000],ml:['volume',1],cl:['volume',10],l:['volume',1000],piece:['count',1]};
 const kind=u=>Object.hasOwn(units,u)?units[u][0]:null;
 const automatic=o=>['mass','volume'].includes(kind(o?.unit));
 const number=x=>{
   const text=String(x??'').trim().replace(',','.');
   return /^\d+(?:\.\d+)?$/.test(text)&&Number.isFinite(+text)?+text:NaN;
 };
 const valid=x=>number(x)>=0.000001&&number(x)<=1e8;
 const portions=x=>Number.isInteger(number(x))&&number(x)>=1&&number(x)<=100000;
 const fold=s=>String(s??'').toLowerCase().replaceAll('œ','oe').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const search=(offers,term)=>{const words=fold(term).trim().split(/\s+/);
   return offers.filter(o=>o.active&&words.every(w=>fold([o.label,o.vendor,o.ref,/\bcallebaut\b/i.test(o.label)?'chocolat':''].join(' ')).includes(w))).slice(0,40);
 };
 function makeLine(o){
   return {offer:o.id,qty:'',unit:automatic(o)?(kind(o.unit)==='mass'?'g':'ml'):'piece',
    ...(!automatic(o)?{content:'',contentUnit:'piece',sourcePack:o.pack,sourceUnit:o.unit}:{})};
 }
 function formatChanged(i,o){
   return !o||(!automatic(o) && (i.sourceUnit!==o.unit || number(i.sourcePack)!==number(o.pack))) ||
     (automatic(o) && Object.hasOwn(i,'content'));
 }
 const errors={archived:'Référence inactive ou introuvable',missing:'Aucun prix d’achat confirmé',
  conflict:'Prix ou date à vérifier dans Articles',basis:'Prix HTVA à vérifier',
  pack:'Précisez le contenu total du colis',changed:'Conditionnement modifié, à reconfirmer',
  qty:'Quantité incorrecte',unit:'Unités incompatibles'};
 function line(i,o,scale=1){
   const amount=number(i.qty)*scale;
   const bad=key=>({amount,cost:null,key,error:errors[key]||errors.missing});
   if(!o?.active)return bad('archived');
   if(formatChanged(i,o))return bad('changed');
   const u=automatic(o)?o.unit:i.contentUnit;
   const size=automatic(o)?o.pack:i.content;
   if(!valid(size)||!valid(o.pack)||!o.unit)return bad('pack');
   if(!kind(i.unit)||kind(i.unit)!==kind(u))return bad('unit');
   if(!valid(i.qty))return bad('qty');
   if(o.issue||!valid(o.cost)||!o.day)return bad(o.issue||'missing');
   return {amount,cost:amount*units[i.unit][1]*number(o.cost)/(number(size)*units[u][1]),key:null};
 }
 const work=x=>/^\d{1,6}$/.test(String(x??0).trim())?Number(x??0):null;
 const rate=x=>/^\d+(?:[.,]\d{1,2})?$/.test(String(x).trim())&&number(x)>=.01&&number(x)<=1e6?number(x):null;
 // Les sous-recettes sont valorisées par unité produite. Les frais du
 // sous-lot ne font pas partie du ratio matière et ne sont comptés qu'une fois.
 function index(book,asof=null){
   const out=new Map(book.offers.map(o=>{
    if(!asof)return [o.id,o];
    const hit=o.history?.findLast(([d])=>d<=asof);
    const [pack,unit,cost]=hit?.[1]||[];
    return [o.id,{...o,day:hit?.[0],cost,unit,pack,issue:cost?'':'missing'}];
   }));
   out.recipes=new Map(book.recipes.map(r=>[r.id,r]));
   return out;
 }
 function includesRecipe(id,search,offers,seen=new Set()){
   if(id===search)return true;
   if(seen.has(id))return false;
   seen.add(id);
   return !!offers.recipes?.get(id)?.items.some(i=>i.recipe&&includesRecipe(i.recipe,search,offers,seen));
 }
 function history(r,book,offers){
   const days=new Set(),seen=new Set();
   function walk(sub){
     if(!sub||seen.has(sub.id))return;
     seen.add(sub.id);
     for(const i of sub.items){
       if(i.recipe)walk(offers.recipes.get(i.recipe));
       else for(const [d] of offers.get(i.offer)?.history||[])days.add(d);
     }
   }
   walk(r);
   return Array.from(days).sort().slice(-60).map(day=>({day,per:summary(r,index(book,day)).per}));
 }
 function summary(r,offers,target=r.servings,seen=new Set(),cache=new Map()){
   const count=number(target), scale=portions(target)&&portions(r.servings)?count/number(r.servings):null;
   seen.add(r.id);
   const lines=r.items.map(i=>{
     if(!i.recipe)return line(i,offers.get(i.offer),scale??1);
     const child=offers.recipes?.get(i.recipe),amount=number(i.qty)*(scale??1);
     if(!child||seen.has(i.recipe)||!valid(i.qty)||i.unit!==child.unit)
       return {amount,cost:null,key:'qty',error:'Vérifiez la sous-recette et sa quantité.'};
     if(!cache.has(child.id))cache.set(child.id,summary(child,offers,child.servings,seen,cache));
     const sub=cache.get(child.id),factor=amount/child.servings;
     return {amount,cost:sub.total===null?null:sub.total*factor,raw:sub.material===null?null:sub.material*factor,
       key:sub.total===null?'missing':null,error:sub.total===null?'Coût de la sous-recette à vérifier.':''};
   });
   seen.delete(r.id);
   const complete=scale!==null&&lines.length>0&&lines.every(it=>it.cost!==null);
   const material=scale!==null&&lines.length&&lines.every(it=>('raw' in it?it.raw:it.cost)!=null)?
     lines.reduce((n,it)=>n+(it.raw??it.cost),0):null;
   const subfees=complete?lines.reduce((n,it)=>n+(it.raw!=null?it.cost-it.raw:0),0):null;
   const extra=scale!==null&&number(r.extra)>=0?number(r.extra)*scale:null;
   const minutes=work(r.workMinutes),hourly=rate(r.hourlyRate);
   const time=scale===null||minutes===null?null:minutes*scale;
   const labour=time===0?0:time===null||hourly===null?null:time*hourly/60;
   const total=complete&&extra!==null&&labour!==null?Number((material+subfees+labour+extra).toPrecision(14)):null;
   const per=total===null?null:total/count;
   const sale=valid(r.sale)?number(r.sale):null;
   const ratio=sale&&material!==null?100*material/(sale*count):null;
   const margin=sale&&per!==null?sale-per:null;
   return {lines,material,subfees,total,per,ratio,margin,extra,sale,scale,time,hourly,labour};
 }
 function payload(r,offers,rights){
   const changes={};
   if(rights.edit){
    if(!r.title.trim()||r.title.trim().length>120)throw Error('Indiquez le nom de la recette.');
    if(!portions(r.servings))throw Error('Indiquez un rendement entier de 1 à 100 000.');
    if(!r.items.length||r.items.length>100)throw Error('Choisissez de 1 à 100 ingrédients.');
    const items=r.items.map((i,k)=>{
     if(i.recipe){
       const child=offers.recipes?.get(i.recipe);
       if(!child||includesRecipe(child.id,r.id,offers)||child.unit!==i.unit||!valid(i.qty))
         throw Error('Vérifiez la sous-recette et la quantité à la ligne '+(k+1)+'.');
       return {recipe:i.recipe,qty:number(i.qty),unit:child.unit};
     }
     const o=offers.get(i.offer), c=line(i,o);
     if(['archived','pack','changed','qty','unit'].includes(c.key))throw Error('Ingrédient '+(k+1)+' · '+c.error);
     return {offer:i.offer,qty:number(i.qty),unit:i.unit,
      ...(!automatic(o)?{content:number(i.content),contentUnit:i.contentUnit,sourceUnit:o.unit,sourcePack:number(o.pack)}:{})};
    });
    Object.assign(changes,{title:r.title.trim(),servings:number(r.servings),unit:r.unit,notes:r.notes.trim(),items});
    if(Object.hasOwn(r,'workMinutes')){
     changes.workMinutes=work(r.workMinutes);
     if(changes.workMinutes===null)throw Error('Indiquez le temps de travail du lot en minutes entières, ou 0 pour ne pas le compter.');
    }
    if(rights.cost){
     if(Object.hasOwn(r,'hourlyRate')){
      const blank=String(r.hourlyRate??'').trim()==='';
      changes.hourlyRate=blank?null:rate(r.hourlyRate);
      if(!blank&&changes.hourlyRate===null)throw Error('Indiquez un forfait horaire positif à deux décimales au maximum, ou laissez le champ vide.');
     }
     if(!money(r.extra,true))throw Error('Vérifiez les frais de fabrication.');
     changes.extra=number(r.extra);
    }
   }
   if(rights.sale){
    const blank=String(r.sale??'').trim()==='';
    if(!blank&&!money(r.sale,false))throw Error('Indiquez un prix de vente positif ou laissez le champ vide.');
    changes.sale=blank?null:number(r.sale);
   }
   if(!Object.keys(changes).length)throw Error('Accès en lecture seule.');
   return changes;
 }
 function money(x,zero){
   return number(x)>=(zero?0:0.0001)&&number(x)<=1e6&&/^\d+(?:[,.]\d{1,4})?$/.test(String(x).trim());
 }
 const api={index,history,includesRecipe,units,kind,automatic,number,portions,fold,search,makeLine,formatChanged,line,summary,payload};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.stopflowRecipeModel=Object.freeze(api);
})(globalThis);
