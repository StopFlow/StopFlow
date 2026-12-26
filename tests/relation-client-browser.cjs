'use strict';
// Synthetic login, real UI and SDK. All network traffic intercepted, PostgreSQL on loopback.
const {setup}=require('./relation-client-db.cjs');
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),crypto=require('crypto'),pw=require('playwright-core');
const {fixture}=require('./pilot-service-shell-browser.cjs');
const ROOT=path.resolve(process.env.STOPFLOW_AUTH_DIRECTORY||'.stopflow-dist');
const OUT=path.resolve(process.env.STOPFLOW_RC_OUTPUT||'.rc-test');
fs.mkdirSync(OUT,{recursive:true});
const ORIGIN='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app',TARGET='https://mmrdpyhoawwoplbzqwag.supabase.co',ACTOR='99999999-1111-4111-8111-111111111111';
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.json':'application/json'};
async function scenario(engine,profile){const browser=await pw[engine].launch({headless:true,...(engine==='chromium'?{channel:'chromium',args:['--no-sandbox','--disable-dev-shm-usage']}:{})}),ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,isMobile:true,serviceWorkers:'block',locale:'fr-BE',timezoneId:'Europe/Brussels'}),f=fixture(),errors=[],failed=[],unknown=new Set();f.setManager(true);
 await ctx.addInitScript(()=>{const Real=Date,start=Real.now(),fixed=Real.parse('2026-11-23T09:00:00Z');globalThis.Date=class extends Real{constructor(...a){super(...(a.length?a:[fixed+Real.now()-start]));}static now(){return fixed+Real.now()-start;}};});const user={id:ACTOR,email:'fiction@example.invalid',aud:'authenticated',role:'authenticated',email_confirmed_at:'2026-11-23T08:00Z',user_metadata:{},app_metadata:{provider:'email'}};
 const token=()=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:ACTOR,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'SYNTHETIC_SIGNATURE'].join('.');
 const json=(r,b,status=200)=>r.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,accept,accept-profile,content-profile,range,x-supabase-api-version,cache-control,pragma','access-control-allow-methods':'GET,POST,PATCH,PUT,DELETE,OPTIONS'},body:JSON.stringify(b)});
 const fb={stage:'setup',actions:[]};
 const facebookStub=({action,id})=>{
  fb.actions.push(action);
  const page={id:'111111111',page:'Page de démonstration'};
  const timing=()=>({expiresAt:fb.expiresAt,remainingMs:fb.remainingMs??600000});
  if(action==='status')return {stage:fb.stage,...(['waiting','returned','checking','confirm'].includes(fb.stage)?timing():{}),...(fb.stage==='confirm'?page:{})};
  if(action==='start'){
   fb.expiresAt='2026-11-23T09:10:57.000Z';
   return {stage:fb.stage='waiting',...timing(),url:'https://www.facebook.com/v26.0/dialog/oauth?response_type=code&redirect_uri='+encodeURIComponent(TARGET+'/functions/v1/stopflow-facebook-retour')};
  }
  if(action==='finish'&&fb.early)return {stage:'waiting',...timing()};
  if(action==='finish'&&fb.failure){fb.stage='ready';return {error:fb.failure}}
  if(action==='finish')return {stage:fb.stage='confirm',...timing(),...page};
  if(action==='confirm'){assert.equal(id,page.id);return {stage:fb.stage='connected',...page}}
  if(action==='preview')return {stage:fb.stage,...page,preview:{reviews:[{at:'2026-11-23T09:00Z',opinion:'positive',body:'<img src=x> Avis fictif'}],comments:[{at:'2026-11-23T10:00Z',post:'Menu',body:'Test'.repeat(160)}]}};
  if(['disconnect','cancel'].includes(action))return {stage:fb.stage='ready'};
  throw Error('Action Facebook inattendue');
 };
 const serve=async route=>{try{const req=route.request(),u=new URL(req.url());
 if(u.origin===TARGET && req.method()==='POST' && u.pathname==='/functions/v1/stopflow-facebook'){
  assert.match(req.headers().authorization,/^Bearer /);
  if(fb.stage==='offline')return json(route,{error:'unavailable'},503);
  return json(route,facebookStub(req.postDataJSON()));
 }
 if(u.origin===TARGET && req.method()!=='OPTIONS' && u.pathname.includes('pilot_relation'))return rcApi(route,json,req,u);
 if(u.origin===ORIGIN && u.pathname==='/api/teo-journal')return require('./fixtures/teo-rights.cjs')(route);
 if(u.origin===TARGET){if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,accept,accept-profile,content-profile,range,x-supabase-api-version','access-control-allow-methods':'GET,POST,OPTIONS'}});if(u.pathname==='/auth/v1/token')return json(route,{access_token:token(),refresh_token:'ISOLATED_SYNTHETIC_REFRESH_TOKEN',token_type:'bearer',expires_in:3600,user});if(u.pathname==='/auth/v1/user')return json(route,user);if(u.pathname==='/auth/v1/logout')return route.fulfill({status:204});if(u.pathname.startsWith('/rest/v1/rpc/'))return json(route,await f.rpc(u.pathname.split('/').at(-1),req.postDataJSON()||{}));if(req.method()!=='GET')throw Error('UNEXPECTED_REST_WRITE');const name=u.pathname.split('/').at(-1);if(name==='profiles')return json(route,req.headers().accept?.includes('vnd.pgrst.object')?{id:ACTOR,email:user.email,prenom:'Équipe',nom:'Fictive',role:f.isManager()?'admin':'employe',actif:true}:[]);if(name==='app_settings')return json(route,{id:1,establishment:'Fixture StopFlow',manager:'Équipe fictive',footer:'Test uniquement'});if(!['orders','articles','suppliers','profile_permissions','proposal_notifications','team_banners','department_content','temperature_readings','checklist_runs','profile_card_preferences','article_categories','checklist_suggestions','profile_departments'].includes(name))unknown.add(name);return json(route,[]);}
 if(u.origin!==ORIGIN){failed.push({categorie:'ORIGINE_EXTERNE',hote:u.hostname});return route.abort();}const file=u.pathname==='/'?'index.html':u.pathname.slice(1),p=path.resolve(ROOT,file);if(!p.startsWith(ROOT+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){failed.push({categorie:'RESSOURCE_ABSENTE',fichier:file});return route.fulfill({status:404,body:''});}return route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(p)});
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
const rcApi=async(route,json,req,url)=>{
 try{
 if(url.pathname.endsWith('pilot_relation_home')){api.push('home');return json(route,await db.home())}
 const {p_action,p_data}=req.postDataJSON();api.push(p_action);let r=await db.rpc(p_action,p_data);return json(route,r);
 }catch(e){failures.push(e.message);console.log('db',e.message);return json(route,{code:e.code,message:e.message},400)}
};
const rcTest=async(page,ctx,fixture,errors,failed,engine,fb)=>{
 page.setDefaultTimeout(5000);page.on('dialog',d=>d.accept());let stage='home',checks=0;
 const root=page.locator('#sfRelation'),doAct=(a,v)=>root.locator('[data-act="'+a+'"]'+(v!==undefined?'[data-v="'+v+'"]':'')).filter({visible:true}).first();
 const tap=async(a,v)=>{await doAct(a,v).tap();await idle()};
 const idle=async()=>{await page.waitForTimeout(140);await page.waitForFunction(()=>{const e=document.getElementById('sfRelation');return !e||e.firstElementChild.shadowRoot.querySelector('[aria-busy]')===null});};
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
 await verify('fb-confirm');await tap('facebook','confirm');await tap('facebook','preview');
 await verify('fb-320');
 assert.match(await root.locator('.fb-results').innerText(),/<img src=x> Avis fictif/);
 assert.equal(await root.locator('.fb-results img').count(),0);
 await view(390,844);await verify('fb-390');await shot('facebook');
 await tap('facebook','clear');assert.equal(await root.locator('.fb-results').count(),0);
 await view(1440,940);await tap('facebook','preview');await verify('fb-desktop');
 await tap('settings','cost');await tap('settings','connections');assert.equal(await root.locator('.fb-results').count(),0);
 await tap('facebook','disconnect');assert.equal(fb.stage,'ready');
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

