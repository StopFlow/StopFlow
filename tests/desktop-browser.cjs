'use strict';
// Local compiled pilot and synthetic RPCs only. Run with STOPFLOW_AUTH_DIRECTORY.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(process.env.STOPFLOW_PLAYWRIGHT_MODULE||'playwright-core');
const {exercise}=require('./home-browser.cjs');
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
function catalogue(){
 const vendors=['Comptoir Démo','Maison Exemple','Atelier Fictif'].map((name,i)=>[id(100+i),name,true,['cuisine'],true,null]);
 const rows=['Chocolat noir 70 %','Chocolat noir 70 %','Chocolat au lait','Chocolat blanc','Chocolat noir bio','Chocolat de couverture','Chocolat noir 85 %','Chocolat en poudre','Sucre en grains','Farine de blé'].map((name,i)=>{
  const pack=[2.5,5,1,1,2.5][i%5],price=[12,11.8,11,13,16,14,15,9,1.3,1.2][i];
  const h=['2026-01-08','2026-03-16','2026-07-14','2026-09-11','2026-11-04','2026-12-11'].map((day,j)=>[day,'FC-'+(200+i*10+j),+(pack*(price+[-2,-1,-1.5,-.4,.2,0][j])).toFixed(2),pack,'kg','HT',2,'invoice','applied',j===5,'test-'+i+'-'+j]);
  return [id(i===1?0:i),name,'cuisine','kg','Épicerie',vendors[i%3][0],'D-'+(100+i),'kg',pack,price*pack,'2026-12-11','HT',null,null,h,id(300+i),true,'EUR',null,[]];
 });
 return {stamp:'a'.repeat(64),book:{services:['cuisine'],asof:'2026-12-28',vendors,rows}};
}
function makeInventory(){
 const product={id:id(70),name:'Exemple',category:'Épicerie',unit:'kg',target:8,active:true,version:1,preferred_offer_id:id(72)};
 const supplier={id:id(71),name:'Comptoir Démo',active:true,version:1};
 const offer={id:id(72),product_id:product.id,supplier_id:supplier.id,pack_quantity:2.5,pack_unit:'kg',pack_price:5.75,price_basis:'HT',currency:'EUR',active:true,version:1};
 const data={ctx:{products:[product],offers:[offer],suppliers:[supplier],runs:[]},rpc(){throw Error('Unexpected request')}};
 return require('./fixtures/inventory-reference-http.cjs')(data,'99999999-1111-4111-8111-111111111111');
}
const inventory=makeInventory();
function rpc(name,args,actions,manager){
 if(name==='pilot_inventory'){
   assert(manager);assert(['context','catalogue','read','save'].includes(args.p_action));actions.push('inv:'+args.p_action);
   return inventory.inventory(args);
 }
 if(name==='pilot_price_moves')return [];
 if(name==='pilot_purchase_snapshot'){assert(manager);actions.push('book');return catalogue()}
 if(name==='pilot_operations'&&args.p_action==='context')return {products:[],offers:[],suppliers:[],runs:[]};
}
const sleep=t=>new Promise(r=>setTimeout(r,t));
async function run(page,profile,actions){
 const desk=page.locator('#sf143Nav');
 await desk.waitFor();
 const go=id=>desk.locator('[data-sf143-go="'+id+'"]').click();
 const wide=async(width,height=900)=>{
   await page.setViewportSize({width,height});await sleep(250);
 };
 const shot=async label=>{
   await sleep(220);
   if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,profile+'-'+label+'.png')});
   const overflow=await page.evaluate(()=>{
     const host=document.getElementById('sf136-host');
     const nodes=[document.documentElement,document.querySelector('#app main.main'),document.querySelector('#sf143Nav'),
      ...document.querySelectorAll('#sf70Home:not(.hidden) :is(.sf143-day,.sf131-hero,.sf131-panel,.sf101-quick,.sf131-top)'),
      ...(host?.shadowRoot?.querySelectorAll('main,header,.sf143-pair,.sf143-sheet,.title,.card,.row,.grid,.filters')||[])];
     return nodes.filter(n=>n&&n.getBoundingClientRect().width>0&&(n.scrollWidth>n.clientWidth+3||n.getBoundingClientRect().right>innerWidth+2))
      .map(n=>n.className+' '+n.clientWidth+' / '+n.scrollWidth).slice(0,6);
   });
   assert.deepEqual(overflow,[],label);
 };
 if(profile!=='direction'){
   if(profile==='salle'){
     await page.locator('.sf143-summary').waitFor();
     assert.equal(await page.locator('.sf131-chart').count(),0);
     assert.equal(await page.locator('.sf131-arrivals [data-home-go=arrival]').count(),5);
     await page.locator('.sf143-day [data-home-go=soir]').click();
     assert.equal(await page.locator('.sf131-total b').innerText(),'7');
     await page.locator('.sf143-day [data-home-go=midi]').click();
   }
   await shot('accueil');
   assert.equal(await page.locator('.sf143-day').count(),profile==='salle'?1:0);
   assert.equal(actions.includes('summary'),false);
   assert.equal(await desk.locator('[data-sf143-go="zone:chacroque"]').count(),0);
   assert.equal(await desk.locator('[data-sf143-go="zone:reservations"]').count(),profile==='cuisine'?0:1);
   await page.keyboard.press('Control+k');await page.locator('#sf143Lookup input').fill('chacroque');
   assert.equal(await page.locator('#sf143Lookup .sf143-link').count(),0);
   await page.keyboard.press('Escape');
   await go('zone:'+profile);await page.locator('#sf70ZonePage:not(.hidden)').waitFor();
   await go('home');await page.locator('#sf70Home:not(.hidden)').waitFor();
   assert(!actions.includes('book'));return;
 }
 await page.locator('.sf143-day').waitFor();
 assert.match(await page.locator('.sf143-total').textContent(),/55 couverts · 10 réservations/);
 assert.equal(await page.locator('.sf131-arrivals [data-home-go=arrival]').count(),5);
 assert.equal(await page.locator('.sf131-follow [data-home-go=tasks]').count(),1);
 for(const width of [1180,1280,1440,1920]){
   await wide(width);await shot('accueil-'+width);
   const layout=await page.evaluate(()=>['.sf131-top','.sf143-day','.sf131-hero','.sf131-arrivals'].map(q=>document.querySelector(q).getBoundingClientRect().y));
   assert.deepEqual(layout,layout.slice().sort((a,b)=>a-b));
 }
 await page.locator('.sf143-day [data-home-go=soir]').click();
 assert.equal(await page.locator('.sf131-total b').innerText(),'7');
 await page.locator('.sf143-day [data-home-go=midi]').click();
 assert.equal(actions.filter(k=>k==='day').length,1);
 await wide(1024,768);assert.equal(await desk.count(),0);assert.equal(await page.locator('.sf143-day').count(),0);
 await wide(1440);await desk.waitFor();
 await page.locator('.sf131-arrivals [data-home-go=arrival]').first().click();
 await page.locator('.sf93-booking.selected .sf-quick-actions').waitFor();
 await shot('reservations');
 await go('home');await page.locator('.sf143-day').waitFor();
 await desk.locator('[data-sf143=fold]').click();assert((await desk.boundingBox()).width<90);
 await desk.locator('[data-sf143=fold]').click();
 await page.keyboard.press('Control+k');await page.locator('#sf143Lookup input').fill('cuisin');
 await page.keyboard.press('Enter');await page.locator('#sf70ZonePage:not(.hidden)').waitFor();
 await shot('cuisine');await go('zone:general');
 await page.waitForFunction(()=>stopflow070CardNavigation.runtime.currentZone==='general');
 await page.evaluate(()=>stopflowOperations.open('cuisine','articles'));
 const book=page.locator('#sf136-host');
 await book.locator('button.catalog').first().waitFor();
 await book.locator('[data-in=q]').fill('chocolat');
 assert.equal(await book.locator('button.catalog').count(),8);
 await shot('catalogue');
 const pack=book.locator('button.catalog').filter({hasText:'D-100'}).locator('.sf143-pack');
 assert(await pack.isVisible());assert.match(await pack.innerText(),/2,5 kg\s*30,00/);
 await book.locator('button.catalog').first().click();await book.locator('.sf143-offers').waitFor();
 await book.locator('[data-in=within]').fill('D-100');
 await book.locator('[data-in=within]').press('Enter');
 assert.equal(await book.locator('.sf143-offer').count(),1);
 await book.locator('[data-in=within]').fill('');
 assert.equal(await book.locator('.sf143-offer').count(),8);
 assert.match(await book.locator('.sf143-sheet .title').innerText(),/D-100/);
 for(const width of [1180,1440,1680]){
   await wide(width,980);await shot('fiche-'+width);
 }
 await book.locator('.sf143-offer[aria-current]').press('ArrowDown');
 assert.match(await book.locator('.sf143-sheet .title').innerText(),/D-101/);
 await wide(1024);assert.equal(await book.locator('.sf143-pair').count(),0);
 await wide(1440);await desk.waitFor();await book.locator('.sf143-pair').waitFor();
 assert.match(await book.locator('.sf143-sheet .title').innerText(),/D-101/);
 await book.locator('.sf143-offer[aria-current]').press('Escape');
 assert.equal(await book.locator('[data-in=q]').inputValue(),'chocolat');
 assert.equal(await book.locator('button.catalog').count(),8);
 assert.equal(actions.filter(a=>a==='book').length,1);
 await book.locator('[data-a="nav:vendors"]').click();await book.locator('.directory').waitFor();
 await shot('fournisseurs');
 await go('zone:cuisine');
 await page.waitForFunction(()=>stopflow070CardNavigation.runtime.currentZone==='cuisine');
 await page.evaluate(()=>stopflowInventory.open('cuisine'));
 await page.locator('[data-inv=start]').click();await page.locator('[data-inv=free]').click();
 await page.locator('#sf121Search').fill('jambonneau');
 await page.locator('[data-inv=choose]').first().click();
 await page.locator('[data-new-quantity]').fill('2');
 await page.locator('[data-modal-save]').click();
 await go('zone:general');
 await page.locator('[data-dialog-cancel]').click();
 assert.equal(await page.locator('[data-count-stock]').inputValue(),'2');
 await page.keyboard.press('Control+s');
 await page.getByText('✓ Inventaire enregistré. Vous pouvez vous arrêter ici ou préparer les commandes.',{exact:true}).waitFor();
 await shot('inventaire');
 assert.equal(actions.filter(k=>k==='inv:save').length,1);
 await go('home');await page.locator('.sf143-day').waitFor();
 await desk.locator('[data-sf143=custom]').click();
 await page.locator('#sf70Home .sf70-card-grid.sf70-personalizing').waitFor();
}
(async()=>{
 const browser=await chromium.launch({channel:'chromium',headless:true});
 try{for(const p of (process.env.DESK_PROFILES||'direction,cuisine,salle').split(','))await exercise(browser,p,{run,rpc})}
 finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
