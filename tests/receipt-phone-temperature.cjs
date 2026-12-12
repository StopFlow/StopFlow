'use strict';
const a=require('node:assert/strict'),G=require('../stopflow-109-receipt-guide-model.js');
const base={type:'product',description:'Produit fictif',quantity:'1',packaging_intact:'yes',temperature:'',observations:''},ctx={products:[],offers:[],suppliers:[]};let groups=0;
function agreement(l,required){a.equal(G.temperatureRequired(l,ctx,''),required);a.equal(G.temperaturePending(l,ctx,''),required);a.equal(G.problem(l,ctx,'')?.field,required?'temperature':undefined);}
agreement({...base,temperature_category:'cold'},true);groups++;
agreement({...base,temperature_relevant:true,temperature_category:'dry'},true);groups++;
agreement({...base,description:'Fromage frais'},true);groups++;
agreement({...base,temperature_category:'unknown'},false);groups++;
agreement({...base,description:'Papier WC',temperature_category:'dry'},false);groups++;
for(const temperature of ['3,5','-18','0',0]){const l={...base,temperature_category:'cold',temperature};a.equal(G.temperaturePending(l,ctx,''),false);a.equal(G.checked(l,ctx,''),true);}groups++;
for(const temperature of ['',null,undefined,'invalide'])a.equal(G.temperaturePending({...base,temperature_category:'cold',temperature},ctx,''),true);groups++;
const cold={...base,temperature_category:'cold',temperature:'3,5'};a.equal(G.checked({...cold,packaging_intact:''},ctx,''),false);a.equal(G.checked({...cold,packaging_intact:'no'},ctx,''),false);a.equal(G.checked({...cold,packaging_intact:'no',observations:'Film déchiré — test'},ctx,''),true);groups++;
agreement({...base,temperature_category:'cold',incident_kind:'missing',quantity_diff:true,received_quantity:'0'},false);groups++;
const supplier='fiction',context={offers:[{supplier_id:supplier,supplier_reference:'001',product_id:'cold'}],products:[{id:'cold',category:'Froid'}]};const fromCatalogue={...base,supplier_reference:'001'};a.equal(G.temperatureRequired(fromCatalogue,context,supplier),true);a.equal(G.problem(fromCatalogue,context,supplier).field,'temperature');groups++;
for(const description of ['Jus demi glace BQ 1L','Sauce demi-glace','DEMI‑GLACE','DemiGlace'])agreement({...base,description},false);
for(const description of ['Glace vanille 5L','Demi-glace surgelée','Jus demi glace réfrigéré'])agreement({...base,description},true);
agreement({...base,description:'Demi-glace',temperature_category:'cold'},true);
a.equal(G.temperatureRequired({...fromCatalogue,description:'Demi-glace'},context,supplier),true);groups++;
console.log(JSON.stringify({resultat:'PASS',groupes:groups,regle_commune:'CONTOUR_ET_VALIDATION',donnees:'FICTIVES'}));
