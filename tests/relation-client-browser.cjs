'use strict';
// Synthetic login, real UI and SDK. All network traffic intercepted, PostgreSQL on loopback.
const {setup}=require('./relation-client-db.cjs');
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),crypto=require('crypto'),pw=require('playwright-core');
const {fixture}=require('./pilot-service-shell-browser.cjs');
const ROOT=path.resolve(process.env.STOPFLOW_AUTH_DIRECTORY||'.stopflow-dist');
const OUT=path.resolve(process.env.STOPFLOW_RC_OUTPUT||'.rc-test');
fs.mkdirSync(OUT,{recursive:true});
// Route the application only to loopback. Use reserved names even on a missed route.
// Adapt host constants only in the synthetic browser responses, never in the release.
const ORIGIN='https://127.0.0.1:18443',TARGET='https://testtesttesttesttest.supabase.invalid',ACTOR='99999999-1111-4111-8111-111111111111';
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.json':'application/json'};
function fixtureBytes(file){
 const bytes=fs.readFileSync(file);
 if(!/\.(?:js|html|json|css|webmanifest)$/.test(file))return bytes;
 return Buffer.from(bytes.toString('utf8')
  .replaceAll('https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app',ORIGIN)
  .replaceAll('mmrdpyhoawwoplbzqwag','testtesttesttesttest')
  .replaceAll('.supabase.co','.supabase.invalid')
  .replaceAll('supabase\\.co$','supabase\\.invalid$')
  .replaceAll('www.facebook.com','www.facebook.invalid'));
}
async function scenario(engine,profile){const browser=await pw[engine].launch({headless:true,proxy:{server:'http://127.0.0.1:9'},...(engine==='chromium'?{channel:'chromium',args:['--no-sandbox','--disable-dev-shm-usage']}:{})}),ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,isMobile:true,serviceWorkers:'block',locale:'fr-BE',timezoneId:'Europe/Brussels'}),f=fixture(),errors=[],failed=[],unknown=new Set();f.setManager(true);
 await ctx.addInitScript(()=>{
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{if(window.denyCopy)throw Error('refused');window.syntheticCopy=t}}});
 });
 await ctx.addInitScript(()=>{const Real=Date,start=Real.now(),fixed=Real.parse('2026-11-23T09:00:00Z');globalThis.Date=class extends Real{constructor(...a){super(...(a.length?a:[fixed+Real.now()-start]));}static now(){return fixed+Real.now()-start;}};});const user={id:ACTOR,email:'fiction@example.invalid',aud:'authenticated',role:'authenticated',email_confirmed_at:'2026-11-23T08:00Z',user_metadata:{},app_metadata:{provider:'email'}};
 const token=()=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:ACTOR,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'SYNTHETIC_SIGNATURE'].join('.');
 const json=(r,b,status=200)=>r.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,accept,accept-profile,content-profile,range,x-supabase-api-version,cache-control,pragma','access-control-allow-methods':'GET,POST,PATCH,PUT,DELETE,OPTIONS'},body:JSON.stringify(b)});
 const fb={stage:'setup',actions:[]};
 const facebookStub=({action,id,ref,message,confirm,ticket})=>{
  const overview=()=>{
   if(!fb.statuses)return null;
   const reviews=fb.read.reviews.length,comments=fb.read.comments.length;
   const states=Object.values(fb.statuses),ignored=states.filter(x=>x==='handled').length;
   const done=states.filter(x=>x==='manual'||x==='published').length;
   return {reviews,comments,ignored,done,uncertain:0,open:reviews+comments-done-ignored,incomplete:true,checked_at:'2026-12-15T15:40Z'};
  };
  if(action==='overview')return {stage:fb.stage,overview:overview()};
  if(action==='resume_view'){
   assert(ref);
   return fb.resumeError?{error:'stale'}:{stage:'resumed',state:fb.statuses?.[ref]||'open'};
  }
  if(action==='draft_budget')return {cents:fb.nDraft||0};
  fb.actions.push(action);
  const page={id:'111111111',page:'Page de démonstration',replies:!!fb.writeGranted,offersReplies:true};
  if(action==='enable_replies'){
   fb.upgrade=true;fb.expiresAt='2026-11-23T09:20:00.000Z';
   return {stage:fb.stage='waiting',upgrade:true,remainingMs:600000,expiresAt:fb.expiresAt};
  }
  if(action==='finish'&&fb.upgrade&&fb.check){
   fb.stage='connected';delete fb.upgrade;
   return {error:'moderate',check:fb.check};
  }
  if(action==='finish'&&fb.upgrade)return {...page,stage:fb.stage='confirm',upgrade:true,remainingMs:600000,expiresAt:fb.expiresAt};
  if(action==='confirm'&&fb.upgrade){
   assert.equal(id,page.id);fb.writeGranted=true;delete fb.upgrade;
   return {...page,stage:fb.stage='connected',replies:true};
  }
  if(action==='preview'&&fb.problem)return {error:fb.problem};
  if(action==='preview'&&fb.statuses){
   const format=x=>({...x,replyState:fb.statuses[x.ref]||'open',brief:{tone:'satisfait',tags:['lunch']},canReply:fb.writeGranted&&(x.ref.startsWith('c')||fb.story)});
   return {...page,stage:'connected',overview:overview(),preview:{...fb.read,reviews:fb.read.reviews.map(format),comments:fb.read.comments.map(format)}};
  }
  if(action==='reply_review'){
   assert(fb.writeGranted);assert(['c1','r0'].includes(ref));fb.hit=ref;if(fb.noThread)return {error:'no_thread'};fb.confirmed=message;return {stage:'review',ticket:'testOnly'};
  }
  if(action==='reply_publish'){
   assert(fb.writeGranted&&confirm&&ticket==='testOnly'&&message===fb.confirmed);
   fb.statuses[fb.hit]='published';
   if(fb.lostReceipt){delete fb.lostReceipt;return {error:'offline'}}
   return {state:'published'};
  }
  if(action==='reply_done'||action==='reply_manual'||action==='reply_reopen'){
   return {state:fb.statuses[ref]=({reply_done:'handled',reply_manual:'manual',reply_reopen:'open'})[action]};
  }
  const timing=()=>({expiresAt:fb.expiresAt,remainingMs:fb.remainingMs??600000});
  if(action==='status')return {stage:fb.stage,...(fb.upgrade?{upgrade:true,linked:true}:{}),...(['waiting','returned','checking','confirm'].includes(fb.stage)?timing():{}),...(['connected','confirm'].includes(fb.stage)?page:{})};
  if(action==='start'){
   fb.expiresAt='2026-11-23T09:10:57.000Z';
   return {stage:fb.stage='waiting',...timing(),url:'https://www.facebook.invalid/v26.0/dialog/oauth?response_type=code&redirect_uri='+encodeURIComponent(TARGET+'/functions/v1/stopflow-facebook-retour')};
  }
  if(action==='finish'&&fb.early)return {stage:'waiting',...timing()};
  if(action==='finish'&&fb.failure){fb.stage='ready';return {error:fb.failure}}
  if(action==='finish')return {stage:fb.stage='confirm',...timing(),...page};
  if(action==='confirm'){assert.equal(id,page.id);return {stage:fb.stage='connected',...page}}
  if(action==='preview'&&fb.stage!=='connected')return {stage:fb.stage};
  if(action==='preview'&&fb.slow){delete fb.slow;return {error:'slow'}}
  if(action==='preview')return {stage:fb.stage,...page,preview:fb.read||{reviews:[{ref:'earlier',at:'2026-11-23T09:00Z',opinion:'positive',body:'<img src=x> Avis fictif'}],comments:[{at:'2026-11-23T10:00Z',post:'Menu',body:'Test'.repeat(160)}]}};
  if(['disconnect','cancel'].includes(action))return {stage:fb.stage='ready'};
  throw Error('Action Facebook inattendue');
 };
 const serve=async route=>{try{const req=route.request(),u=new URL(req.url());
 if(u.origin===TARGET && req.method()==='POST' && u.pathname==='/functions/v1/stopflow-facebook'){
  assert.match(req.headers().authorization,/^Bearer /);
  if(fb.stage==='offline')return json(route,{error:'unavailable'},503);
  if(fb.gate&&req.postDataJSON().action==='preview')await fb.gate;
  if(fb.publishGate&&req.postDataJSON().action==='reply_publish')await fb.publishGate;
  if(req.postDataJSON().action==='resume_view')assert.deepEqual(Object.keys(req.postDataJSON()).sort(),['action','ref']);
  return json(route,facebookStub(req.postDataJSON()));
 }
 if(u.origin===TARGET && req.method()!=='OPTIONS' && u.pathname.includes('pilot_relation'))return rcApi(route,json,req,u,fb);
 if(u.origin===ORIGIN&&u.pathname==='/api/facebook-draft'){
  assert.equal(req.method(),'POST');assert.match(req.headers().authorization,/^Bearer /);
  const a=req.postDataJSON();
  if(a.operation==='proofread'){
   assert.deepEqual(Object.keys(a).sort(),['consent','operation','ref','requestId','text']);
   assert(a.consent&&a.requestId&&a.ref==='c1'&&a.text==='Nous somme ravis de votre visite !');
   fb.proofs=(fb.proofs||0)+1;
   return json(route,{draft:'Nous sommes ravis de votre visite !',source:'correction'});
  }
  assert.deepEqual(Object.keys(a).sort(),['consent','ref','requestId','style','variant']);
  assert(a.consent&&a.requestId&&['c1','r0'].includes(a.ref));fb.nDraft=(fb.nDraft||0)+1;fb.style=a.style;fb.variant=a.variant;assert([0,1,2].includes(a.variant));
  return json(route,fb.aiFail?{error:'ai_limit'}:{draft:'Merci pour votre retour sur notre lunch !',source:a.variant===1?'maison':'ia',alternatives:a.variant===1?['Notre lunch vous a plu, merci !','Merci pour vos compliments sur notre plat du jour.']:undefined,warning:false});
 }
 if(u.origin===ORIGIN && u.pathname==='/api/teo-journal')return require('./fixtures/teo-rights.cjs')(route);
 if(u.origin===TARGET){if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,accept,accept-profile,content-profile,range,x-supabase-api-version','access-control-allow-methods':'GET,POST,OPTIONS'}});if(u.pathname==='/auth/v1/token')return json(route,{access_token:token(),refresh_token:'ISOLATED_SYNTHETIC_REFRESH_TOKEN',token_type:'bearer',expires_in:3600,user});if(u.pathname==='/auth/v1/user')return json(route,user);if(u.pathname==='/auth/v1/logout')return route.fulfill({status:204});if(u.pathname.startsWith('/rest/v1/rpc/'))return json(route,await f.rpc(u.pathname.split('/').at(-1),req.postDataJSON()||{}));if(req.method()!=='GET')throw Error('UNEXPECTED_REST_WRITE');const name=u.pathname.split('/').at(-1);if(name==='profiles')return json(route,req.headers().accept?.includes('vnd.pgrst.object')?{id:ACTOR,email:user.email,prenom:'Équipe',nom:'Fictive',role:f.isManager()?'admin':'employe',actif:true}:[]);if(name==='app_settings')return json(route,{id:1,establishment:'Fixture StopFlow',manager:'Équipe fictive',footer:'Test uniquement'});if(!['orders','articles','suppliers','profile_permissions','proposal_notifications','team_banners','department_content','temperature_readings','checklist_runs','profile_card_preferences','article_categories','checklist_suggestions','profile_departments'].includes(name))unknown.add(name);return json(route,[]);}
 if(u.origin!==ORIGIN){failed.push({categorie:'ORIGINE_EXTERNE',hote:u.hostname});return route.abort();}const file=u.pathname==='/'?'index.html':u.pathname.slice(1),p=path.resolve(ROOT,file);if(!p.startsWith(ROOT+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){failed.push({categorie:'RESSOURCE_ABSENTE',fichier:file});return route.fulfill({status:404,body:''});}return route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:fixtureBytes(p)});
 }catch(e){errors.push('TRANSPORT_'+(e.code||e.name));return json(route,{code:e.code||'FIXTURE_FAILURE',message:'Erreur synthétique'},400);}};
 await ctx.route('**/*',serve);
 await ctx.routeWebSocket('**/*',r=>r.close());let page=await ctx.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
 try{
 await page.goto(ORIGIN);await page.waitForFunction(()=>window.stopflowAuthStatus?.().ready);await page.locator('#email').fill(user.email);await page.locator('#password').fill('SYNTHETIC_ONLY');await page.locator('#loginButton').tap();await page.locator('#app[data-sf80-startup-ready="1"]').waitFor({state:'visible'});await page.locator('#sf70Home').waitFor({state:'visible'});
  await rcTest(page,ctx,f,errors,failed,engine,fb);
 }finally{await ctx.close();await browser.close()}
}
let db,failures=[],api=[];
async function setupData(){
 db=await setup();
 const {rpc,actors}=db;
 await rpc('grant',{actor:actors[1],role:'responsable',rights:['access','booking','complaints','reviews','reply'],rev:0});
 for(const [kind,customer,subject,channel,theme,body,rating,opinion] of [
 ['booking','Camille M.','Une table de six samedi soir','messenger','booking','Une table au calme si possible, merci !'],
 ['review','Invité test','45 minutes entre les plats','google','wait','Remarque sur le délai entre deux plats.',null,'negative'],
 ['complaint','Élise Test','Deux plats tièdes','whatsapp','heat','J’ai conservé le ticket.'],
 ['praise','Louise Test','Merci pour l’accueil des familles','direct','welcome','Merci pour la chaise haute.',5,'positive'],
 ['comment','Client test','Question sur le lunch du lundi','facebook','food','Le lunch sera disponible lundi ?']]){
 await rpc('create',{id:crypto.randomUUID(),kind,customer,subject,channel,theme,body,rating,opinion});
 }
 // Keep the synthetic receipt dates in the same week as the fixture clock.
 await db.c.query("reset role; update private.rc_cases set created_at='2026-11-23 09:00+01',last_in='2026-11-23 09:00+01'; set role authenticated");
}
const rcApi=async(route,json,req,url,fb)=>{
 try{
 if(url.pathname.endsWith('pilot_relation_home')){api.push('home');return json(route,await db.home())}
 const {p_action,p_data}=req.postDataJSON();api.push(p_action);let r=await db.rpc(p_action,p_data);
 if(fb.noCases&&p_action==='list')r.cases=[];
 if(fb.restricted&&p_action==='access'){r.admin=false;r.rights=r.rights.filter(k=>k!=='connections')}
 return json(route,r);
 }catch(e){failures.push(e.message);console.log('db',e.message);return json(route,{code:e.code,message:e.message},400)}
};
const rcTest=async(page,ctx,fixture,errors,failed,engine,fb)=>{
 page.setDefaultTimeout(5000);page.on('dialog',d=>d.accept());let stage='home',checks=0;
 const root=page.locator('#sfRelation'),doAct=(a,v)=>root.locator('[data-act="'+a+'"]'+(v!==undefined?'[data-v="'+v+'"]':'')).filter({visible:true}).first();
 const tap=async(a,v)=>{await doAct(a,v).tap();await idle()};
 const idle=async()=>{await page.waitForTimeout(140);await page.waitForFunction(()=>{const e=document.getElementById('sfRelation');return !e||e.firstElementChild.shadowRoot.querySelector('[aria-busy],.fb-loading')===null});};
 const field=n=>root.locator('[name="'+n+'"]').filter({visible:true}).first();
 const submit=async()=>{await root.locator('button[type="submit"]').filter({visible:true}).last().tap();await idle()};
 const shot=async n=>page.screenshot({path:OUT+'/'+engine+'-'+n+'.png'});
 const view=async(width,height)=>{await page.setViewportSize({width,height});await page.waitForTimeout(120)};
 const verify=async(name)=>{
  let state=await root.evaluate((el)=>{
   const shadow=el.firstElementChild.shadowRoot;
   const bad=Array.from(shadow.querySelectorAll('button,textarea,select,input,.card,.inside,.hero,.row,.bubble,.tag,.item,.thread,.hint,.stack,.tag,.side,.inbox,#workspace,#overlay')).filter(n=>n.getBoundingClientRect().width>0).filter(n=>{
   const d=n.getBoundingClientRect();return d.left< -2||d.right>innerWidth+2||n.scrollWidth>n.clientWidth+3||(n.tagName==='BUTTON'&&(d.height<43||d.width<42))
   }).map(n=>n.className+' '+n.textContent.slice(0,20)+' '+n.offsetWidth+' / '+n.scrollWidth);
   return {bad,txt:shadow.querySelector('#flash')?.className==='error'?shadow.querySelector('#flash').textContent:''}
  });
  if(state.bad.length||state.txt)failures.push([engine,name,(await page.viewportSize()).width,state.bad.slice(0,4),state.txt]);checks++;
 };
 const nav=(v)=>tap('page',v);
 try{
 await view(1440,940);
 await page.locator('[data-sf70-card="relation"]').waitFor();await shot('home');await page.locator('[data-sf70-card="relation"]').tap();await root.locator('.hero').waitFor();
 await shot('desk');await verify('desk');
 await nav('reviews');await root.locator('.item').filter({hasText:'Invité test'}).tap();await idle();
 await tap('help');await tap('template','delay');await submit();await tap('submit');await tap('preview');await tap('approve');
 assert.equal(await root.locator('.out').count(),0);
 await tap('popup','in');await field('body').fill('Nouveau renseignement fictif');await submit();
 assert.equal(await doAct('submit').count(),1);
 await nav('messages');
 await root.locator('.item').filter({hasText:'Camille'}).tap();await root.locator('textarea').waitFor();await verify('camille');await shot('msg');
 stage='draft';
 await field('body').fill('Merci. <Texte test>');await submit();await tap('preview');await tap('approve');await tap('preview');await tap('record');
 assert.equal(await root.locator('.out').count(),1);await tap('popup','note');await field('body').fill('Information salle');await submit();
 await tap('popup','task');await field('body').fill('Contrôle salle');await field('due').fill('2027-01-03T11:00');await submit();await tap('taskDone');await field('body').fill('Vérification faite');await submit();
 stage='match';await tap('popup','match');await field('name').fill('Test Un');await field('phone').fill('+32000000000');await submit();await tap('link');await tap('popup','client');await verify('client');await tap('back');
 stage='mobile';
 for(let [w,h] of [[320,568],[375,667],[390,844],[844,390],[834,1112],[1180,820],[1440,900]]){
  await view(w,h);await nav('desk');await verify('desk');
  if(w===390)await shot('mobile');
  if(w<=760)assert.equal(await root.locator('nav .short:visible').count(),6);
  assert.equal(await root.locator('[slot=feedback]:visible').count(),1);
  for(const s of ['reviews','messages']){
   await nav(s);await verify(s+'-list');let it=root.locator('.item').filter({hasText:s==='reviews'?'Invité test':'Camille'});await it.tap();await idle();
   await verify(s+'-detail');if(w===390&&s==='messages')await shot('camille');
   if(w<1051){await tap('tab','details');await verify('side')}
  }
  await tap('popup','request');await verify('request');await tap('back');await tap('popup','create');await verify('create');await tap('back');
  await nav('stats');await verify('stats');assert.equal(await root.locator('.figures h2').first().textContent(),'5');if(w===1440)await shot('stats');await nav('settings');await verify('settings');
  for(const sec of ['team','cost','instructions','journal','connections']){await tap('settings',sec);await verify(sec)}
 }
 stage='facebook';
 await view(320,690);
 await root.locator('.fb-setup summary').tap();await verify('fb-setup');
 assert((await root.locator('.fb-setup').innerText()).includes(TARGET+'/functions/v1/stopflow-facebook-retour'));
 fb.stage='offline';await tap('facebook','status');await verify('fb-offline');
 assert.match(await root.locator('.fb-panel').innerText(),/indisponible/);
 fb.stage='ready';await tap('facebook','status');await tap('facebook','start');await verify('fb-waiting');
 assert.equal(await root.locator('.fb-open').getAttribute('rel'),'noopener noreferrer');
 const panel=root.locator('.fb-panel'),link=root.locator('.fb-open');
 const resume=async()=>{
  const req=page.waitForResponse(r=>r.url().endsWith('/stopflow-facebook')&&r.request().method()==='POST');
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await req;await idle();
 };
 assert.match(await panel.innerText(),/10:10:57/);
 const href=await link.getAttribute('href');
 await tap('refresh');assert.equal(await link.getAttribute('href'),href);
 fb.early=true;await tap('facebook','finish');delete fb.early;
 assert.match(await panel.innerText(),/pas encore reçu/);
 assert.equal(await root.locator('#flash:visible').count(),0);
 await verify('fb-early');
 const previous=fb.actions.length;
 fb.stage='returned';await resume();
 assert.match(await panel.innerText(),/Retour reçu/);
 assert.equal(await link.count(),0);assert.equal(await doAct('facebook','confirm').count(),0);
 assert.deepEqual(fb.actions.slice(previous),['status']);
 await verify('fb-returned');await tap('facebook','cancel');
 await tap('facebook','start');fb.expiresAt='2026-11-23T09:11:12.000Z';await resume();
 assert.equal(await link.count(),0);await verify('fb-other-tab');
 await tap('facebook','cancel');
 fb.remainingMs=800;await tap('facebook','start');delete fb.remainingMs;
 const atTimeout=fb.actions.length;
 fb.stage='ready';await doAct('facebook','start').waitFor();
 assert.deepEqual(fb.actions.slice(atTimeout),['status']);
 assert.equal(await link.count(),0);assert.equal(await doAct('facebook','finish').count(),0);
 assert.match(await panel.innerText(),/expiré/);await verify('fb-expired');
 await tap('facebook','start');await tap('facebook','finish');
 fb.stage='ready';await resume();
 assert.equal(await doAct('facebook','confirm').count(),0);
 assert.match(await panel.innerText(),/expiré/);await verify('fb-resume-expired');
 await tap('facebook','start');
 await tap('facebook','cancel');
 for(const [cause,hint] of [['pages_empty','aucune Page'],['page_access','d’autres Pages'],['page_token','jeton de lecture']]){
  fb.failure=cause;await tap('facebook','start');await tap('facebook','finish');
  await verify('fb-'+cause);assert((await root.locator('.fb-panel').innerText()).includes(hint));
  assert.equal(await doAct('facebook','confirm').count(),0);
 }
 delete fb.failure;await tap('facebook','start');await tap('facebook','finish');
 await verify('fb-confirm');await tap('facebook','confirm');await verify('fb-settings-connected');
 await view(1440,940);await shot('fb-settings-connected');await view(320,690);
 const results=root.locator('.fb-results');
 assert.equal(await root.locator('[data-act="facebook"][data-v="preview"]').count(),0);
 assert.equal(await results.count(),0);assert.equal(fb.actions.includes('preview'),false);
 const beforeRead=api.filter(k=>k==='create').length;
 await panel.locator('[data-v="reviews"]').tap();await idle();
 assert.equal(fb.actions.at(-1),'preview');
 await verify('fb-320');
 assert.match(await results.innerText(),/<img src=x> Avis fictif/);
 assert.equal(await results.locator('img').count(),0);
 assert.match(await results.innerText(),/Recommande · 1/);
 assert.doesNotMatch(await results.innerText(),/Menu|TestTest/);
 await view(390,844);await verify('fb-390');await shot('facebook');
 await tap('fb-group','comments');await verify('fb-comments-mobile');
 assert.equal(await root.locator('nav [aria-current="page"]').getAttribute('data-v'),'messages');
 assert.match(await results.innerText(),/Publication · Menu/);assert.doesNotMatch(await results.innerText(),/Avis fictif/);
 assert.equal(fb.actions.filter(x=>x==='preview').length,1);
 await tap('popup','create');
 assert.equal(await results.count(),0);assert.equal(await field('kind').inputValue(),'comment');
 assert.equal(await field('channel').inputValue(),'facebook');assert.equal(await field('body').inputValue(),'');
 assert.equal(await field('customer').inputValue(),'');assert.equal(await field('subject').inputValue(),'');
 assert.equal(await field('opinion').inputValue(),'');assert(await field('rating').isDisabled());
 await tap('back');await verify('fb-back');
 // Start in Messages with zero manual cases. A missing collection must not look like a zero.
 await view(1440,940);
 fb.noCases=true;await tap('refresh');
 assert.equal(await root.locator('.item').count(),0);
 assert.equal(await root.locator('.inbox').count(),0);
 await shot('fb-entry-messages');
 // Two entry points into one temporary view, without re-reading or persisting any text.
 fb.read={reviews:[
  {at:'2026-12-19T13:10Z',opinion:'negative',body:'Le plat était bon, mais nous avons attendu longtemps avant de pouvoir commander.'},
  {at:'2026-12-18T18:35Z',opinion:'positive',body:'Accueil chaleureux. Nous reviendrons pour la tarte al djote !'},
  {at:'2026-12-16T12:15Z',opinion:'positive',body:'Le lunch du jour nous a beaucoup plu. Merci à toute l’équipe.'}
 ],comments:[{body:'Proposez-vous aussi le plat du jour le samedi ?',post:'Lunch de la semaine du 14 au 18 décembre',at:'2026-12-16T10:09Z'}],
 problems:[null,null],incomplete:false};
 const requests=fb.actions.length;
 await nav('messages');assert.equal(fb.actions.length,requests);await tap('fb-read');await verify('fb-no-cases');
 assert.equal(await root.locator('.item').count(),0);
 await verify('fb-reader-comments');await shot('fb-reader-comments');
 assert.match(await results.innerText(),/le samedi/);assert.doesNotMatch(await results.innerText(),/Accueil chaleureux/);
 await nav('reviews');await verify('fb-reader-reviews');await shot('fb-reader-reviews');
 assert.equal(await results.locator('.fb-return').count(),3);
 assert.match(await results.innerText(),/Recommande · 2/);assert.match(await results.innerText(),/Ne recommande pas · 1/);
 assert.doesNotMatch(await results.innerText(),/le samedi/);
 await view(390,844);await verify('fb-reader-phone');await shot('fb-reader-phone');
 await nav('messages');assert.match(await results.innerText(),/le samedi/);
 assert.equal(fb.actions.length,requests+1);
 await view(1440,940);await nav('cases');await verify('fb-cases');await shot('fb-cases');
 assert.equal(await results.count(),0);assert.equal(await doAct('fb-read').count(),0);
 assert.match(await root.locator('main').innerText(),/Aucun dossier de suivi/);
 assert.equal(fb.actions.length,requests+1);
 // Direct access, merged list, no setting or manual case required on reopening the module.
 await tap('exit');await page.locator('[data-sf70-card="relation"]').tap();await root.locator('.hero').waitFor();
 assert.equal(fb.actions.length,requests+1);
 await tap('fb-open','all');await verify('fb-all-desktop');await shot('fb-all');
 assert.equal(fb.actions.at(-1),'preview');
 assert.equal(await results.locator('.fb-return').count(),4);
 assert.match(await results.locator('.fb-return').last().innerText(),/le samedi/);
 await view(320,690);await verify('fb-all-mobile');await shot('fb-all-mobile');
 const first=results.locator('.fb-return p').first();
 assert((await first.boundingBox()).y<525);
 assert.deepEqual(await page.evaluate(()=>[localStorage,sessionStorage].map(s=>JSON.stringify(s).includes('Accueil chaleureux'))),[false,false]);
 await tap('refresh');assert.equal(await results.locator('.fb-return').count(),4);
 await nav('messages');assert.equal(await results.locator('.fb-return').count(),1);
 await nav('reviews');assert.equal(await results.locator('.fb-return').count(),3);
 await tap('fb-group','all');assert.equal(await results.locator('.fb-return').count(),4);
 assert.equal(fb.actions.filter(x=>x==='preview').length,3);
 await view(1440,940);await nav('settings');assert.match(await panel.innerText(),/Connecté/);
 assert.equal(await results.count(),0);
 assert.equal(fb.actions.filter(x=>x==='confirm').length,1);
 assert.equal(fb.actions.filter(x=>x==='disconnect').length,0);
 fb.read={comments:[{body:'Merci pour le menu',post:'Lunch de démonstration',at:'2026-07-14T22:15Z'}],
   reviews:null,problems:['permissions',null],incomplete:true};
 await nav('messages');await tap('fb-read');await verify('fb-comments-desktop');await shot('fb-comments-desktop');
 assert.match(await results.innerText(),/15\/07\/2026 · 00:15/);
 assert.match(await panel.innerText(),/Lecture partielle/);assert.match(await panel.innerText(),/Avis indisponibles/);
 assert.doesNotMatch(await panel.innerText(),/Avis · 0/);
 await tap('fb-group','reviews');assert.doesNotMatch(await results.innerText(),/Aucun avis/);
 await tap('fb-close');assert.equal(await results.count(),0);
 assert.equal(await doAct('fb-read').innerText(),'Lire les avis');
 await verify('fb-reviews-empty');await shot('fb-empty');
 fb.read={reviews:[
  {at:'2026-11-22T12:05Z',body:'Retour de démonstration',opinion:'positive'},
  {at:'2026-11-23T09:00Z',body:'Service lent',opinion:'negative'},
  {at:null,body:'Sans choix',opinion:null}
 ],comments:null,problems:[null,'permissions']};
 await nav('reviews');await tap('fb-read');await verify('fb-desktop');await shot('fb-desktop');
 assert.match(await panel.innerText(),/Commentaires indisponibles/);assert.doesNotMatch(await panel.innerText(),/Commentaires · 0/);
 assert.match(await results.locator('.fb-return').first().innerText(),/Service lent/);
 assert.match(await results.innerText(),/Sans choix · 1/);
 await view(834,1112);await verify('fb-tablet');await shot('fb-tablet');
 await tap('fb-group','comments');await verify('fb-missing');assert.doesNotMatch(await results.innerText(),/Aucun commentaire/);
 fb.read={reviews:[],comments:[]};await tap('fb-read');assert.match(await results.innerText(),/Aucun commentaire reçu/);
 await tap('fb-group','reviews');assert.match(await results.innerText(),/Aucun avis reçu/);
 delete fb.read;await tap('fb-read');await tap('popup','create');
 assert.equal(await field('kind').inputValue(),'review');assert.equal(await field('body').inputValue(),'');
 await tap('back');await tap('fb-read');
 const hideAndResume=async(afterReturn)=>{
  await page.evaluate(()=>{
   Object.defineProperty(document,'hidden',{value:true,configurable:true});
   document.dispatchEvent(new Event('visibilitychange'));
   const shadow=document.querySelector('#sfRelation').firstElementChild.shadowRoot;
   if(shadow.querySelector('.fb-copy,.fb-return,.rc-feedback,[name="fbText"],[name="fbApprove"]'))throw Error('preview still in DOM');
   delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
  });
  afterReturn?.();
  await page.waitForFunction(()=>document.querySelector('#sfRelation')?.firstElementChild?.style.visibility==='visible');
  await idle()
 };
 const preSwitchCount=fb.actions.filter(a=>a==='preview').length;
 await hideAndResume();assert.equal(await results.count(),1);
 assert.equal(fb.actions.filter(a=>a==='preview').length,preSwitchCount);
 await verify('resume-list');
 let release;fb.gate=new Promise(r=>{release=r});
 const pending=page.waitForRequest(r=>r.url().endsWith('/stopflow-facebook')&&r.method()==='POST'&&r.postDataJSON().action==='preview');
 await doAct('fb-read').tap();await pending;
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));
  delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
 });
 release();delete fb.gate;await idle();
 assert.equal(await results.count(),0);assert.equal(await root.locator('#flash:visible').count(),0);
 await tap('fb-read');await nav('cases');assert.equal(await results.count(),0);
 // A late response cannot reopen Facebook after leaving the tab.
 fb.gate=new Promise(r=>{release=r});
 const delayed=page.waitForRequest(r=>r.url().endsWith('/stopflow-facebook')&&r.method()==='POST'&&r.postDataJSON().action==='preview');
 await nav('messages');await doAct('fb-read').tap();await delayed;
 await doAct('page','reviews').tap();
 release();delete fb.gate;await idle();
 assert.match(await results.innerText(),/Avis fictif/);
 await nav('settings');assert.equal(await results.count(),0);
 fb.gate=new Promise(r=>{release=r});
 const leaving=page.waitForRequest(r=>r.url().endsWith('/stopflow-facebook')&&r.method()==='POST'&&r.postDataJSON().action==='preview');
 await nav('reviews');await doAct('fb-read').tap();await leaving;await nav('desk');
 release();delete fb.gate;await idle();
 assert.equal(await results.count(),0);assert.equal(await root.locator('.hero').count(),1);
 await nav('messages');await nav('settings');assert.equal(await results.count(),0);
 fb.slow=true;await nav('reviews');await doAct('fb-read').tap();
 await root.locator('.fb-loading').filter({hasText:'secondes'}).waitFor();
 await results.waitFor({timeout:8000});assert.match(await results.innerText(),/Avis fictif/);
 await nav('settings');
 assert.equal(api.filter(k=>k==='create').length,beforeRead);
 stage='Facebook overview';
 fb.statuses={};
 fb.read={reviews:[{at:'2026-12-03T11:00Z',ref:'r0',opinion:'positive',body:'Super !'}],
  comments:[{at:'2026-12-15T11:00Z',postAt:'2026-12-06T09:00Z',ref:'c0',body:'Un message sur un ancien menu',post:'Premier menu'},
    {at:'2026-12-12T11:00Z',postAt:'2026-12-11T09:00Z',ref:'c1',body:'Merci pour votre accueil',post:'Menu plus récent'}],
    incomplete:true,problems:[null,null]};
 await tap('catalog','future');assert.equal(await panel.count(),0);assert.match(await root.locator('main').innerText(),/X \(Twitter\)/);
 await verify('catalog-future');await tap('catalog','active');assert.equal(await panel.count(),1);
 assert.equal(await root.locator('.rc-integration').count(),0);await verify('catalog-active');
 await tap('fb-sync');assert.match(await root.locator('#flash').innerText(),/3 à traiter/);
 const board=root.locator('.rc-columns');
 assert.equal(await board.locator('[data-lane]').count(),3);
 assert.equal(await board.locator('[data-source="facebook"]').count(),3);
 assert.equal(await board.locator('[data-lane="recommendations"] article').count(),1);
 assert.match(await board.locator('[data-lane="messages"] article').first().innerText(),/Menu plus récent/);
 const nReads=()=>fb.actions.filter(a=>a==='preview').length;
 const beforeDesk=nReads();await nav('desk');assert.equal(nReads(),beforeDesk);
 const desk=root.locator('.fb-desk'),metric=k=>desk.locator('[data-v="'+k+'"] strong');
 assert.equal(await metric('open').innerText(),'3');assert.match(await desk.innerText(),/Lecture partielle/);
 await verify('queue-desk');await shot('queue-desk');
 await view(1366,920);await verify('board-wide');await shot('board-wide');await tap('fb-sync');
 assert.equal(nReads(),beforeDesk+1);assert.equal(await desk.count(),1);
 await view(320,690);await verify('queue-phone');await shot('queue-phone');
 assert((await root.locator('.rc-selector').isVisible()));await tap('fb-lane','recommendations');
 await tap('fb-item-write','r-0');await verify('board-editor');assert.match(await root.locator('.fb-context').innerText(),/Recommande/);await tap('fb-item-back');
 await tap('fb-lane','messages');assert(await board.locator('[data-lane="messages"]').isVisible());
 await tap('fb-item-ignore','c-0');assert.equal(await board.locator('article').count(),2);assert.equal(await metric('open').innerText(),'2');
 await field('fbMode').selectOption('handled');await tap('fb-item-reopen','c-0');
 await field('fbMode').selectOption('open');assert.equal(await board.locator('article').count(),3);
 await tap('fb-open','open');assert.equal(await results.locator('article').count(),3);
 assert.equal(nReads(),beforeDesk+1);
 assert.match(await results.locator('article').first().innerText(),/ancien menu/);
 await verify('queue-open');await tap('fb-item-ignore','r-0');
 assert.equal(await results.locator('article').count(),2);assert.equal(fb.statuses.r0,'handled');
 assert.doesNotMatch(await results.innerText(),/Recommande · 1/);
 assert.match(await panel.innerText(),/Avis · 0/);
 await verify('queue-filtered');
 await nav('desk');assert.equal(await metric('open').innerText(),'2');assert.equal(await metric('handled').innerText(),'1');
 // Un rechargement doit restituer les compteurs sans consulter Meta ni perdre le classement.
 const readsBeforeReload=nReads();
 await page.reload();await page.waitForFunction(()=>window.stopflowAuthStatus?.().ready);
 await page.locator('#sf70Home').waitFor({state:'visible',timeout:12000});
 await page.locator('[data-sf70-card="relation"]').scrollIntoViewIfNeeded();
 // Sur mobile, une carte ne s’ouvre pas dans les 220 ms suivant un défilement.
 await page.waitForTimeout(330);await page.locator('[data-sf70-card="relation"]').tap();await root.locator('.hero').waitFor();
 assert.equal(nReads(),readsBeforeReload);
 assert.equal(await metric('handled').innerText(),'1');assert.equal(await metric('open').innerText(),'2');
 assert.equal(await results.count(),0);await verify('queue-reload');
 await tap('fb-open','handled');assert.equal(await results.locator('article').count(),1);
 await tap('fb-item-reopen');await tap('fb-reset');assert.equal(await results.locator('article').count(),3);
 await nav('messages');assert.match(await results.locator('article').first().innerText(),/Menu plus récent/);
 await tap('fb-item-write','c-1');await verify('compose-disabled');assert.equal(await doAct('fb-item-publish').count(),0);
 await field('fbStyle').selectOption('court');await tap('fb-item-ai');
 assert.equal(fb.style,'court');assert.equal(fb.nDraft,1);assert.match(await field('fbText').inputValue(),/notre lunch/);
 assert.equal(await doAct('fb-item-publish').count(),0);
 await verify('ai-readonly');await shot('ai-readonly');
 const beforeSwitch=[nReads(),fb.nDraft];
 const draftBefore=await field('fbText').inputValue();
 await hideAndResume();assert.equal(await field('fbText').inputValue(),draftBefore);
 assert.equal(await field('fbStyle').inputValue(),'court');assert.deepEqual([nReads(),fb.nDraft],beforeSwitch);
 assert.equal(await doAct('fb-item-publish').count(),0);
 await verify('resume-ia-readonly');
 await page.evaluate(()=>window.denyCopy=true);await tap('fb-enable');
 assert.match(await field('fbText').inputValue(),/notre lunch/);assert(!fb.actions.includes('enable_replies'));
 await page.evaluate(()=>window.denyCopy=false);await tap('fb-enable');assert.equal(fb.stage,'connected');assert(!fb.actions.includes('enable_replies'));
 assert.match(await page.evaluate(()=>window.syntheticCopy),/notre lunch/);
 for(const [check,hint] of [['no_moderation','La modération'],['no_tasks','sans préciser'],['unlisted','ne liste pas'],['unlisted_no_business','business_management'],['task_lookup','Impossible de récupérer'],['no_page_token','nouvel accès']]){
  fb.check=check;
  await tap('facebook','enable_replies');await tap('facebook','finish');
  assert.equal(fb.stage,'connected');assert(!fb.writeGranted);
  assert((await panel.innerText()).includes(hint));
  assert.equal(await panel.locator('[data-v="confirm"]').count(),0);
  assert.equal(await panel.locator('[data-act="fb-sync"]').count(),1);
  if(check!=='task_lookup')assert.equal(await panel.locator('a.fb-open').getAttribute('href'),'https://business.facebook.com/settings/pages/');
  await verify('fb-access-'+check);
 }
 delete fb.check;
 await tap('facebook','enable_replies');assert.equal(fb.stage,'waiting');
 assert.match(await panel.innerText(),/lecture reste active/);await verify('pending-can-read');
 const preNav=nReads();
 await nav('messages');await nav('reviews');assert.equal(nReads(),preNav);
 await tap('fb-read');assert.equal(await results.locator('article').count(),1);await nav('settings');
 assert.equal(fb.stage,'waiting');await tap('fb-sync');assert.equal(await board.locator('article').count(),3);
 await nav('settings');await tap('facebook','finish');
 assert.match(await panel.innerText(),/Activer les réponses/);await tap('facebook','confirm');
 assert.equal(fb.writeGranted,true);
 await nav('messages');await tap('fb-read');await tap('fb-item-write','c-1');await verify('compose-phone');await shot('compose-phone');
 const custom='Nous somme ravis de votre visite !';
 await tap('fb-item-proof');assert(!fb.proofs);
 await field('fbText').fill('Contact 0477 00 00 00');await tap('fb-item-proof');assert(!fb.proofs);
 await field('fbText').fill(custom);await tap('fb-item-proof');assert.equal(fb.proofs,1);
 assert.equal(await field('fbText').inputValue(),custom);assert.equal(await doAct('fb-item-review').count(),0);
 await hideAndResume();assert.equal(await field('fbText').inputValue(),custom);assert.equal(fb.proofs,1);
 await verify('proofread-compare');await shot('proofread-compare');await tap('fb-item-keep');assert.equal(await field('fbText').inputValue(),custom);
 await tap('fb-item-proof');await tap('fb-item-apply');assert.equal(await field('fbText').inputValue(),custom.replace('somme','sommes'));
 await tap('fb-item-undo');assert.equal(await field('fbText').inputValue(),custom);assert.equal(fb.proofs,2);
 assert(!fb.actions.includes('reply_review'));assert(!fb.actions.includes('reply_publish'));
 const body='Merci pour votre visite, au plaisir de vous revoir !';
 await field('fbText').fill(body);await tap('fb-item-review');await verify('validate-phone');
 assert.equal(await doAct('fb-item-publish').isDisabled(),true);
 assert.equal(fb.actions.includes('reply_publish'),false);
 await tap('fb-item-edit');await view(1440,940);
 await field('fbText').fill(body+' À bientôt.');await verify('compose-desktop');await shot('compose-desktop');await tap('fb-item-review');
 assert.equal(await doAct('fb-item-publish').isDisabled(),true);
 await field('fbApprove').check();await hideAndResume();
 assert.equal(await doAct('fb-item-publish').count(),0);assert(!fb.actions.includes('reply_publish'));
 assert.equal(await field('fbText').inputValue(),body+' À bientôt.');
 await verify('resume-review');await tap('fb-item-review');assert.equal(await doAct('fb-item-publish').isDisabled(),true);
 await field('fbApprove').check();await verify('validate-desktop');await shot('validate-desktop');
 // Safari can hide the page between the click and the receipt. Hold only the
 // simulated write so the resumed UI must wait for this same request.
 const readsAtPublish=nReads();
 fb.publishGate=new Promise(r=>{release=r});
 const submitted=page.waitForRequest(r=>r.url().endsWith('/stopflow-facebook')&&r.method()==='POST'&&r.postDataJSON().action==='reply_publish');
 await doAct('fb-item-publish').tap();await submitted;
 await hideAndResume(()=>{release();delete fb.publishGate});
 assert.equal(fb.actions.filter(x=>x==='reply_publish').length,1);
 assert.equal(nReads(),readsAtPublish);
 assert.match(await root.locator('#flash').innerText(),/Facebook a confirmé.*Traités/);
 assert.equal(await doAct('fb-item-publish').count(),0);
 assert.match(await results.innerText(),/Réponse publiée/);
 assert.equal(await doAct('fb-item-write','c-1').count(),0);
 await nav('desk');assert.equal(await metric('open').innerText(),'2');assert.equal(await metric('done').innerText(),'1');
 await tap('fb-open','reviews');await tap('fb-item-write','r-0');
 assert.equal(await doAct('fb-item-review').count(),0);assert.equal(await doAct('fb-item-copy').count(),1);
 await tap('fb-item-back');await tap('fb-item-manual','r-0');await nav('desk');
 assert.equal(await metric('open').innerText(),'1');
 await tap('fb-open','comments');await tap('fb-item-write','c-0');await field('fbText').fill('Texte temporaire de test');
 const afterRestore=nReads();
 await field('fbText').evaluate(e=>e.setSelectionRange(3,8));
 await hideAndResume();assert.equal(await field('fbText').inputValue(),'Texte temporaire de test');
 assert.deepEqual(await field('fbText').evaluate(e=>[e.selectionStart,e.selectionEnd]),[3,8]);
 assert.equal(nReads(),afterRestore);await verify('resume-manual');await hideAndResume();
 assert.equal(await field('fbText').inputValue(),'Texte temporaire de test');
 fb.resumeError=true;await hideAndResume();assert.equal(await field('fbText').count(),0);delete fb.resumeError;
 assert.equal(nReads(),afterRestore);assert.match(await root.locator('#flash').innerText(),/accès a changé/);
 assert.deepEqual(await page.evaluate(()=>[localStorage,sessionStorage].map(s=>/Merci pour votre visite|Texte temporaire de test|ancien menu/.test(JSON.stringify(s)))),[false,false]);
 stage='AI review';fb.story=true;
 await nav('desk');await tap('fb-open','reviews');await tap('fb-item-reopen','r-0');await tap('fb-item-write','r-0');
 assert.equal(await field('fbStyle').inputValue(),'direction');
 await field('fbText').fill('Brouillon à préserver');fb.aiFail=true;await tap('fb-item-ai');
 assert.match(await root.locator('.fb-editor').innerText(),/Plafond mensuel atteint/);assert.equal(await field('fbText').inputValue(),'Brouillon à préserver');
 fb.aiFail=false;await tap('fb-item-ai');assert.match(await field('fbText').inputValue(),/notre lunch/);
 await tap('fb-item-undo');assert.equal(await field('fbText').inputValue(),'Brouillon à préserver');
 await tap('fb-item-ai');assert.equal(fb.variant,1);assert.equal(fb.style,'direction');
 assert.match(await root.locator('.fb-editor').innerText(),/Proposition maison/);
 await field('fbStyle').selectOption('court');await tap('fb-item-ai');
 assert.match(await root.locator('.fb-editor').innerText(),/Brouillon IA/);
 await tap('fb-item-undo');assert.equal(await field('fbStyle').inputValue(),'direction');
 assert.match(await root.locator('.fb-editor').innerText(),/Proposition maison/);
 await verify('restore-house');
 const aiBeforeLocal=fb.nDraft;
 await field('fbText').fill('Ma version à garder.');
 await tap('fb-item-local');assert.match(await field('fbText').inputValue(),/Notre lunch/);
 await view(320,690);await verify('house-free');
 await tap('fb-item-local');assert.match(await field('fbText').inputValue(),/plat du jour/);
 assert.equal(await doAct('fb-item-local').count(),0);
 await tap('fb-item-undo');await tap('fb-item-undo');
 assert.equal(await field('fbText').inputValue(),'Ma version à garder.');
 assert.equal(fb.nDraft,aiBeforeLocal);assert.equal(fb.actions.filter(a=>a==='reply_publish').length,1);
 await verify('house-restore');await view(1440,940);
 await verify('ai-desktop');await shot('ai-desktop');
 await view(320,680);await verify('ai-small');await shot('ai-small');
 await view(834,960);await verify('ai-tablet');await view(1440,940);
 await field('fbText').fill('Réponse relue et modifiée.');fb.noThread=true;await tap('fb-item-review');
 assert.equal(await field('fbText').inputValue(),'Réponse relue et modifiée.');
 assert.equal(await doAct('fb-item-review').count(),0);assert.equal(await doAct('fb-item-copy').count(),1);
 assert.equal(fb.actions.filter(a=>a==='reply_publish').length,1);fb.noThread=false;
 await tap('fb-item-back');await tap('fb-read');await tap('fb-item-write','r-0');
 await tap('fb-item-ai');await field('fbText').fill('Réponse relue et modifiée.');await tap('fb-item-review');
 assert.equal(await doAct('fb-item-ai').count(),0);assert(await doAct('fb-item-publish').isDisabled());
 // Lose the response after acceptance. Only an internal status read may follow.
 const reviewReads=nReads();fb.lostReceipt=true;
 await verify('ai-review-approval');await field('fbApprove').check();await tap('fb-item-publish');
 assert.equal(nReads(),reviewReads);assert.match(await root.locator('#flash').innerText(),/Facebook a confirmé.*Traités/);
 assert.match(await results.innerText(),/Réponse publiée/);
 assert.equal(fb.confirmed,'Réponse relue et modifiée.');assert.equal(fb.statuses.r0,'published');
 assert.equal(fb.actions.filter(a=>a==='reply_publish').length,2);
 stage='Facebook incomplete and unavailable';
 await view(320,690);
 fb.read.reviews=[{ref:'r0',at:'2026-12-03T11:00Z',opinion:'negative',body:'Avis sans confirmation'},
 {ref:'r9',body:'Partie visible',truncated:true,canDraft:false}];
 fb.statuses.r0='unknown';
 const beforeUnavailable=fb.nDraft;
 await tap('fb-read');await verify('fb-uncertain-and-clipped');
 assert.match(await results.innerText(),/Un deuxième envoi est bloqué/);
 assert.match(await results.innerText(),/Texte coupé/);
 assert.equal(await results.locator('a[href="https://www.facebook.invalid/111111111/reviews/"]').count(),2);
 assert.equal(await doAct('fb-item-write').count(),0);
 assert.equal(await doAct('fb-item-ignore').count(),1);
 await nav('messages');
 fb.problem='offline';await tap('fb-read');
 assert.match(await results.innerText(),/sur un ancien menu/);assert.match(await panel.innerText(),/dernière lecture reste visible/);
 assert.equal(await doAct('fb-item-write').count(),0);assert.equal(await doAct('fb-item-ignore').count(),0);
 await verify('fb-temporary-outage');
 delete fb.problem;await tap('fb-read');
 assert.equal(await doAct('fb-item-write').count(),1);
 assert.doesNotMatch(await panel.innerText(),/dernière lecture reste visible/);
 await verify('fb-recovered');
 fb.problem='expired';await tap('fb-read');assert.equal(await results.count(),0);
 assert.doesNotMatch(await root.innerText(),/sur un ancien menu/);
 delete fb.problem;
 assert.equal(fb.nDraft,beforeUnavailable);assert.equal(fb.actions.filter(a=>a==='reply_publish').length,2);
 await view(1440,940);
 await nav('settings');assert.equal(api.filter(k=>k==='create').length,beforeRead);
 delete fb.statuses;delete fb.read;
 await tap('facebook','disconnect');assert.equal(fb.stage,'ready');
 await nav('reviews');await tap('fb-read');assert.match(await panel.innerText(),/Connecte la Page/);
 assert.equal(await results.count(),0);
 fb.stage='offline';await tap('fb-read');assert.match(await panel.innerText(),/indisponible/);
 fb.stage='ready';fb.noCases=false;
 const readCount=fb.actions.length;
 fb.restricted=true;await tap('refresh');assert.equal(await doAct('fb-read').count(),0);
 await nav('messages');assert.equal(await doAct('fb-read').count(),0);assert.equal(fb.actions.length,readCount);
 fb.restricted=false;await tap('refresh');await view(1440,940);await nav('settings');
 stage='rights';await tap('settings','team');await field('person').selectOption(db.actors[2]);await field('access').check();await field('all').check();await submit();assert((await db.rpc('team')).find(e=>e.id===db.actors[2]).rights.includes('reply'));
 await tap('settings','instructions');await field('instructions').fill('Rester courtois.');await submit();assert.equal((await db.rpc('settings')).instructions,'Rester courtois.');
 await tap('settings','cost');await field('cap').fill('4');await submit();assert.equal((await db.rpc('settings')).cap_cents,400);
 stage='new';await nav('desk');await tap('popup','create');await field('customer').fill('Visiteur test');await field('subject').fill('Réservation à préparer');await field('body').fill('Exemple <b>réservation</b>');await submit();await root.locator('.bubble').waitFor();
 await tap('popup','request');await field('day').fill('2026-11-28');await field('time').selectOption('19:30');await field('covers').fill('6');await field('name').fill('Test Un');await submit();
 stage='carnet';await tap('booking');await page.locator('#sf93BookingForm').waitFor();
 assert.equal(await page.locator('#sf93BookingForm [name=name]').inputValue(),'Test Un');assert.equal(await page.locator('#sf93BookingForm [name=date]').inputValue(),'2026-11-28');assert.equal(await page.locator('#sf93BookingForm [name=covers]').inputValue(),'6');
 assert.equal(await page.locator('#sf93BookingForm [name=arrival]').inputValue(),'19:30');
 assert(!fixture.calls.includes('reservations_service_confirm'));assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 console.log(engine,checks,'checks',api.length,'calls',failures.length,'layout errors',JSON.stringify(failures.slice(0,8)));
 }catch(e){await shot('fail');console.log(stage,api.slice(-9),errors.slice(0,5),failed.slice(0,5),JSON.stringify(failures.slice(0,4)),e.message.slice(0,570));throw e}
};
(async()=>{for(const eng of (process.env.STOPFLOW_RC_ENGINES||'chromium,webkit').split(',')){api=[];await setupData();try{await scenario(eng,'owner')}finally{await db.dispose()}}if(failures.length)process.exitCode=1})().catch(err=>{console.error(err.message.slice(0,260));process.exit(1)});
