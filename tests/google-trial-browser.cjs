// Playwright + real Relation client and Google handlers, synthetic Google and Supabase only.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const engine=require('playwright')[process.env.GOOGLE_ENGINE||'chromium'];
const source=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const read=f=>f.calls.filter(c=>c.url.pathname.endsWith('/reviews')).length;
const target='https://stopflow.example.invalid';
async function scenario(browser,fixture,origin,project,width,enabled=true,admin=true){
 const f=fixture(),calls=[],bad=[];
 f.profile.admin=admin;if(!admin)f.profile.rights=['access'];
 const context=await browser.newContext({viewport:{width,height:width<600?800:980},serviceWorkers:'block'});
 const page=await context.newPage();page.setDefaultTimeout(4500);
 page.on('pageerror',e=>bad.push(e.message));
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin===target&&u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body></body>'});
  if(u.origin===target&&u.pathname==='/stopflow-133-relation.css')return route.fulfill({contentType:'text/css',body:source(u.pathname.slice(1))});
  bad.push(u.origin+u.pathname);return route.abort();
 });
 await page.goto(target);
 await page.exposeFunction('server',async(name,body)=>{
  calls.push(name+':'+body.action);
  if(name==='stopflow-google'){
   const response=await f.send(body),data=await response.json();
   if(data.url)f.link=redirectOf(data.url);
   return {data};
  }
  if(name!=='stopflow-facebook'||!['overview','status','preview'].includes(body.action)){
   bad.push(name);throw Error('Operation not allowed');
  }
  return {data:{stage:'connected',page:'Taverne Restaurant de l’Union',id:'12345',replies:true,overview:{open:6,uncertain:2,checked_at:new Date().toISOString()},
    preview:{reviews:[],comments:[{body:'Exemple Facebook',replyState:'open',canReply:true,ref:'mock',at:'2026-12-24T11:00:00Z'}]}}};
 });
 function redirectOf(link){
  const q=new URL(link).searchParams;
  return q.get('redirect_uri')+'?state='+q.get('state')+'&code=fixture-code';
 }
 await page.evaluate(({project,profile})=>{
  window.session={authMode:'supabase',id:profile.actor};
  window.stopflowEnvironment={environment:'development',supabaseUrl:project};
  window.supabaseClient={
   auth:{getSession:async()=>({data:{session:{user:{id:profile.actor}}}}),onAuthStateChange:cb=>{window.disconnect=()=>cb('SIGNED_OUT')}},
   from:()=>({select:()=>({limit:async()=>({data:[{summary:{access:true}}]})})}),
   rpc:async(name,{p_action})=>({data:p_action==='access'?profile:{cases:[],team:[]}}),
   functions:{invoke:(name,options)=>window.server(name,options.body)}
  };
  window.open=()=>null; // simulate pop-up blocking, never navigate to the provider
 },{project,profile:f.profile});
 if(enabled)await page.addScriptTag({content:source('stopflow-134-google.js').replaceAll(origin,target)});
 await page.addScriptTag({content:source('stopflow-133-relation.js').replaceAll(origin,target)});
 await page.evaluate(()=>window.stopflowRelation.decorate(document.body));
 await page.waitForFunction(()=>window.stopflowRelation.summary());
 await page.evaluate(()=>window.stopflowRelation.open());
 const root=page.locator('#sfRelation');
 const el=s=>root.locator(s);
 const click=async (action,value='')=>{
  const b=el('button[data-act="'+action+'"]'+(value?'[data-v="'+value+'"]':'')).first();
  await b.click();
  await page.waitForFunction(()=>!document.querySelector('#sfRelation>div')?.shadowRoot?.querySelector('[aria-busy=true]'));
 };
 const check=async label=>{
  const list=await root.evaluate(node=>{
   const shadow=node.firstElementChild.shadowRoot;
   return [...shadow.querySelectorAll('#workspace,.g-actions,.g-setup,button,.bar,.g-panel,.reader,.tabs,.surface,.g-steps,.account,.stat,.g-summary,.g-snapshot,.g-filters,.g-column,.g-label,.g-pages,input,select')].filter(e=>{
    if(!e.getClientRects().length)return false;
    const rect=e.getBoundingClientRect();
    return rect.left< -2||rect.right>innerWidth+2||e.scrollWidth-e.clientWidth>3;
   }).map(e=>[e.className,e.scrollWidth,e.clientWidth]);
  });
  assert.deepEqual(list,[],label+': '+JSON.stringify(list));
  assert.deepEqual(bad,[]);
 };
 const capture=async label=>{
  if(process.env.STOPFLOW_GOOGLE_FIXTURES&&[1280,390].includes(width))
   await page.screenshot({path:path.join(process.env.STOPFLOW_GOOGLE_FIXTURES,label+'-'+width+'.png')});
 };
 try{
  if(!admin){
   await el('nav.inside').waitFor();
   assert.equal(await el('[data-act^="g-"],[data-v="settings"]').count(),0);
   assert.deepEqual(calls,[]);return;
  }
  await el('[data-act="fb-sync"]').first().waitFor();
  assert.ok(!calls.some(k=>k.startsWith('stopflow-google:')));
  await check('opening');
  await click('page','settings');
  if(!enabled){
   assert.equal(await el('.g-panel').count(),0);assert.match(await el('.catalogHead').textContent(),/7 services/);
   assert.ok(!calls.some(k=>k.startsWith('stopflow-google:')));return;
  }
  assert.match(await el('.catalogHead').textContent(),/6 services/);
  await check('settings');await capture('integration');
  await click('g-start');await check('waiting');
  assert.match(await el('.g-panel a').getAttribute('href'),/^https:\/\/accounts\.google\.com\//);
  await click('g-finish');assert.match(await el('.g-panel').textContent(),/Termine/);
  assert.equal((await f.back()).status,303);assert.equal(f.calls.length,0);
  await click('g-finish');assert.match(await el('.g-panel').textContent(),/1400 Nivelles/);
  await check('confirmation');await capture('confirmation');
  await click('g-confirm');assert.equal(read(f),0);
  await check('connected');assert.match(await el('.g-inbox').textContent(),/Ta fiche est prête/);
  await click('g-read');assert.equal(read(f),1);
  assert.equal(await el('.g-inbox .line').count(),5);
  assert.deepEqual(await el('.g-inbox .tab .number').allTextContents(),['5','2','2','1']);
  assert.equal(await el('.g-inbox textarea,.g-inbox [data-act^="fb-item-"]').count(),0);
  await check('list');await capture('reception');
  await click('g-select','0');await check('reader');
  assert.match(await el('.g-inbox .response').innerText(),/plaisir/);
  if(width<=760)await click('g-list');
  await click('g-mode','check');assert.equal(await el('.g-inbox .line').count(),1);
  assert.match(await el('.g-inbox .line').textContent(),/validation/);
  await click('g-mode','open');assert.equal(await el('.g-inbox .line').count(),2);
  assert.match(await el('.g-inbox').textContent(),/Note sans commentaire/);
  await click('g-mode','done');assert.equal(read(f),1);
  assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
  assert.ok(!calls.includes('stopflow-facebook:preview'));
  await click('fb-sync');await el('[data-act="fb-select"]').first().waitFor();
  assert.match(await el('.rc-reception').textContent(),/Exemple Facebook/);assert.equal(read(f),1);await check('facebook');
  f.reviews={totalReviewCount:0};await click('g-read');assert.match(await el('.g-inbox').textContent(),/Aucun avis reçu/);
  f.http=429;await click('g-read');assert.match(await el('.g-inbox').textContent(),/Limite de lecture/);
  assert.doesNotMatch(await el('.g-inbox').textContent(),/Aucun avis reçu/);assert.equal(read(f),3);
  f.http=0;f.reviews={reviews:[{starRating:'THREE',comment:'<img src=x onerror=alert()> '+ 'x'.repeat(400)}]};
  await click('g-read');await check('partial');
  assert.equal(await el('.g-inbox img').count(),0);assert.match(await el('.g-inbox').textContent(),/Lecture incomplète/);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))});
  assert.equal(await el('.g-inbox .line').count(),0);
  await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
  await el('.g-inbox').waitFor();assert.equal(read(f),4);
  await click('page','settings');
  await check('both connected');await capture('cards');
  const alignment=await root.evaluate(node=>[...node.firstElementChild.shadowRoot.querySelectorAll('section.service')].map(card=>{
   const box=card.getBoundingClientRect();
   return [...card.querySelectorAll('.brandicon,.accountBtns,.serviceDetails,.stat')].map(el=>{
    const b=el.getBoundingClientRect();return [b.x-box.x,b.y-box.y,b.width].map(Math.round);
   });
  }));
  assert.equal(alignment.length,2);assert.equal(alignment[0].length,6);
  assert.deepEqual(alignment[0],alignment[1],'aligned integrations');
  const {catalogue}=await import('./google-fixture.mjs');
  f.reviews=catalogue(805);await el('.g-panel [data-act="g-read"]').click();
  await el('[data-act="g-more"]').waitFor();await check('first page');await capture('history');
  assert.match(await el('.g-progress').textContent(),/50 sur 805/);
  await click('g-more');
  await el('.g-progress').filter({hasText:'Historique complet'}).waitFor({timeout:22000});
  assert.deepEqual(await el('.g-inbox .tab .number').allTextContents(),['805','268','269','268']);
  await capture('complete');
  assert.equal(read(f),21);assert.equal(await el('.g-inbox .line').count(),25);
  await check('all reviews');await click('g-page','1');
  assert.match(await el('.g-pages').textContent(),/26–50 sur 805/);
  await click('g-mode','open');
  if(width<=760)await click('g-toggle');
  assert.ok(await el('.g-search input').evaluate(i=>parseFloat(getComputedStyle(i).paddingLeft)>32));
  await el('[name="content"]').selectOption('text');await check('unanswered comments');
  assert.equal(await el('.g-inbox .line:not(:has(.g-open))').count(),0);
  assert.doesNotMatch(await el('.g-inbox').textContent(),/Note sans commentaire/);
  await el('[name="rating"]').selectOption('four');await el('[name="order"]').selectOption('old');
  assert.ok(await el('.g-inbox .line').count()>0);
  assert.equal(await el('.g-inbox .line [aria-label="4 sur 5"]').count(),await el('.g-inbox .line').count());
  await click('g-select');await check('unanswered');await capture('noanswer');
  assert.equal(await el('.g-wait').isVisible(),true);if(width<=760)await click('g-list');
  if(width<=760){
   await click('g-toggle');assert.match(await el('.g-toggle').innerText(),/3/);
   assert.equal(await el('[name="query"]').isVisible(),false);await click('g-toggle');
  }
  await click('g-reset');
  await el('[name="query"]').fill('fidelite, a bientot ! · reponse 108');
  await capture('filters');
  assert.equal(await el('.g-inbox .line').count(),1);
  await click('g-select');assert.match(await el('.response').innerText(),/réponse 108/);
  assert.equal(read(f),21);assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
  await click('page','settings');await el('.g-panel summary').click();await check('Google menu');
  assert.match(await el('.g-panel').textContent(),/Renouvellement automatique/);
  assert.match(await el('[data-act="g-cancel"]').textContent(),/Déconnecter Google/);
  page.once('dialog',d=>d.dismiss());
  await click('g-cancel');assert.ok(f.grant);
  if(!await el('[data-act="g-cancel"]').isVisible())await el('.g-panel summary').click();
  page.once('dialog',d=>d.accept());
  await click('g-cancel');assert.equal(f.row,null);assert.equal(f.grant,null);await check('disconnect');
  await page.evaluate(()=>window.disconnect());
  assert.equal(await root.count(),0);assert.deepEqual(bad,[]);
 }catch(e){console.error(width,(await el('main').allTextContents()).join(' ').slice(0,320),bad);throw e}
 finally{await context.close()}
}
(async()=>{
 const {fixture}=await import('./google-fixture.mjs');
 const {origin,project}=await import('../supabase/functions/_shared/rc-google.mjs');
 const browser=await engine.launch({executablePath:process.env.CHROMIUM||undefined});
 try{
  for(const w of [1280,820,390,320]){await scenario(browser,fixture,origin,project,w);console.log('OK',w)}
  await scenario(browser,fixture,origin,project,1280,false);console.log('OK inactive pilot');
  await scenario(browser,fixture,origin,project,1280,true,false);console.log('OK staff access');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
