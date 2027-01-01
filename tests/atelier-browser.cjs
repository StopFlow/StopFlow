'use strict';
// Utilisé par recipes-browser.cjs avec STOPFLOW_ATELIER_ONLY=1. Les routes sont interceptées.
const assert=require('node:assert/strict');
const {actor}=require('./fixtures/recipe-db.cjs');
async function prepare(db){
 await db.exec('reset role');
 await db.query('insert into private.pilot_owner_config values ($1,true,true)',[actor(1)]);
}
async function rpc(db,name,a){
 if(name==='pilot_atelier')return (await db.query('select public.pilot_atelier($1,$2,$3,$4) v',[a.p_action,a.p_id,a.p_data,a.p_revision])).rows[0].v;
 if(name==='pilot_price_moves')return [true,false].map((up,k)=>({name:'Article fictif '+k,ref:'REF'+k,supplier:'Essai',up,pct:up?15:-10,price:up?11.50:9,prior:10,unit:'kg',pack:1,date:'2026-12-10',before:'2026-11-10'}));
 const row=(n,q,u,c)=>[actor(n),'Chocolat '+(n===11?'2,5 kg':'1 kg'),'cuisine',u,'Démo','V'+n,'RF-'+n,u,q,c,'2026-12-08','HT',null,null,
   [['2026-12-08','Test '+n,c,q,u,'HT',1,'invoice','applied',true,'id'+n]],actor(n),true,'EUR',null,[]];
 const legacy=row(13,1,'kg',4);legacy[1]='Callebaut 823 lait';legacy[14][0][0]='2022-10-25';
 const white=row(14,1,'kg',5);white[1]='Callebaut W2 blanc';
 return {stamp:'a'.repeat(64),book:{services:['cuisine'],asof:'2026-12-31',vendors:[11,12,13,14].map(n=>['V'+n,'Fournisseur '+n,true,['cuisine'],false,null]),rows:[row(11,1,'piece',25),row(12,1,'kg',13),legacy,white]}};
}
async function exercise({p,box,check,width,tap,home,tapCard}){
 const button=(a,id)=>box.locator('[data-rec="'+a+'"]'+(id?'[data-id="'+id+'"]':'')).first();
 const go=(a,id)=>button(a,id).click(),input=k=>box.locator('.cc-form [name="'+k+'"]');
 const set=async data=>{for(const [key,value] of Object.entries(data))await input(key).fill(value);};
 const save=async()=>{await go('save');await box.getByText('Enregistrement confirmé dans StopFlow.').waitFor();};
 const section=k=>go('section',k);
 await box.locator('[data-work=orders]').tap();
 await section('clients');await go('new','client');
 await input('tier').selectOption('pro');
 await set({name:'Restaurant de test '+width,address:'Adresse fictive',contact:'Essai'});
 await save();await go('new','product');
 await set({name:'Fromage '+width,retail:'18',pro:'14,30',reseller:'12',allergens:'Lait'});
 await save();await section('orders');await go('new','order');
 await box.locator('input[name^=p]').first().fill('6');await check('create');
 assert.match(await box.locator('[data-total]').innerText(),/85,80/);
 await save();await go('paper');await check('order');await go('close');
 await section('batch');await check('production');await go('batch');
 await set({lot:'LOT-'+width});await save();
 await section('delivery');await go('deliver');await set({qty:'4'});await save();
 assert.match(await box.innerText(),/2 barquettes restantes/);
 await check('partial');await go('paper');await check('slip');
 if(width===1366){
    await p.emulateMedia({media:'print'});
    await box.locator('.cc-paper').waitFor();
    assert.equal(await box.locator('.cc-tabs').isVisible(),false);
    await p.emulateMedia({media:'screen'});
 }
 await go('close');await section('billing');await go('bill');
 await p.locator('[data-dialog-accept]').click();
 await box.getByText('Préparation enregistrée.').waitFor();await go('paper');
 assert.match(await box.innerText(),/57,20/);await check('billing');await go('close');
 await section('social');await go('new','post');await set({body:'Idée de publication '+width});
 await save();await check('posts');await section('dashboard');await check('dashboard');
 await home();await tapCard('zone:cuisine');
 await p.locator('.sf140-switch').waitFor();
 await p.locator('.sf140-switch button').last().click();
 await p.locator('.sf140-moves details summary').first().click();
 await check('prices');assert.match(await p.locator('.sf140-moves').innerText(),/10 %/);
 await p.evaluate(()=>window.stopflowOperations.open('cuisine','articles'));
 const cmp=p.locator('[data-a="nav:compare"]');
 await cmp.click();await p.locator('[data-in=cq]').fill('chocolat');
 for(const n of [0,1])await p.locator('[data-a="cmpAdd:'+n+'"]').click();
 p.once('dialog',d=>d.accept());await p.locator('[data-a=cmpConfirm]').click();
 await p.locator('.winning').waitFor();assert.match(await p.locator('.winning').innerText(),/10,00/);
 await p.locator('[data-group]').fill('Chocolat essai '+width);
 await p.locator('[data-a=cmpSave]').click();await p.locator('[data-cmp-note]').getByText(/Groupe enregistré/).waitFor();
 await p.locator('[data-a=cmpClear]').click();await p.getByText('Chocolat essai '+width,{exact:true}).first().click();
 assert.equal(await p.locator('.compare-offer').count(),2);await check('compare');
 assert.deepEqual(await p.locator('.compare-offer,.cmp-panel,.cmp-option').evaluateAll(nodes=>nodes.filter(n=>n.scrollWidth>n.clientWidth+3).map(n=>n.className)),[]);
 await p.locator('[data-a=cmpClear]').click();
 await p.locator('[data-in=cq]').fill('chocolat');
 await p.locator('[data-a="cmpAdd:2"]').click();
 assert.match(await p.locator('.compare-offer').innerText(),/Historique uniquement/);
 await p.locator('[data-a="cmpAdd:0"]').click();
 await p.locator('[data-a=cmpConfirm]').click();
 assert.match(await p.locator('[data-cmp-note]').innerText(),/plus d’un an/);
 assert.equal(await p.locator('.winning').count(),0);
 await p.locator('[data-a="cmpAdd:3"]').click();
 assert.match(await p.locator('.cmp-panel').innerText(),/Chocolats de types différents/);
 await home();await tapCard('zone:cuisine');await tapCard('recipes.view');
 const field=k=>box.locator('[data-rfield="'+k+'"]');
 await tap('new');await field('title').fill('Préparation '+width);await field('servings').fill('20');
 await field('notes').fill('Utiliser la base.');await tap('sub');
 await go('use-sub',actor(776));await field('qty').fill('5');await tap('save');
 await field('target').waitFor();await field('target').fill('40');await check('parent');
 assert.match(await box.locator('.r-total').innerText(),/3,00/);
 await tap('open-sub');await field('target').waitFor();assert.equal(await field('target').inputValue(),'10');
 await box.getByText('Base sucrée',{exact:true}).first().waitFor();
 await p.locator('[data-pilot-action=back]:visible').first().tap();
 await box.getByText('Préparation '+width,{exact:true}).first().waitFor();await field('target').waitFor();
 assert.equal(await field('target').inputValue(),'40');
}
module.exports={prepare,rpc,exercise};
