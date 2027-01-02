'use strict';
// Application assemblée avec SDK réel. Les seuls appels Recettes vont dans PGlite.
// Les autres parcours sont simulés par la même fixture que le service.
const {setup,actor}=require('./fixtures/recipe-db.cjs');
const {fixture}=require('./pilot-service-shell-browser.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const pw=require(process.env.STOPFLOW_PLAYWRIGHT_MODULE||'playwright-core');
const root=path.resolve(process.env.STOPFLOW_AUTH_DIRECTORY||path.join(__dirname,'../.stopflow-dist'));
const origin='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app';
const target='https://mmrdpyhoawwoplbzqwag.supabase.co';
const type={'.html':'text/html;charset=utf-8','.js':'application/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.woff':'font/woff'};
const user={id:'99999999-1111-4111-8111-111111111111',role:'authenticated',aud:'authenticated',email:'recettes@example.invalid',email_confirmed_at:'2026-01-01T10:00:00Z',app_metadata:{provider:'email'},user_metadata:{}};
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=[enc({alg:'HS256',typ:'JWT'}),enc({sub:user.id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600}),enc('synthetic')].join('.');
async function scenario(browser,db,width,role){
 const journal=process.env.STOPFLOW_JOURNAL_ONLY==='1';
 const kitchen=role==='kitchen',manager=role==='owner',rights=kitchen?['recipes.view']:[];
 await db.use(manager?1:2,rights);
 const grants=rights.map(permission_key=>({permission_key,scope:'global'}));
 if(journal){
   await require('./journal-browser.cjs').prepare(db,role,grants);
 }
 const f=fixture();f.setManager(manager);
 const mock=require('./fixtures/recipe-server.cjs').server(db.db);
 const ctx=await browser.newContext({viewport:{width,height:width===1024?768:875},hasTouch:true,isMobile:true,serviceWorkers:'block',locale:'fr-BE'});
 const errors=[];
 let nRead=0;
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url()),p=url.pathname,name=p.split('/').pop();
  const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,accept,accept-profile,content-profile,range,x-supabase-api-version','access-control-allow-methods':'GET,POST,OPTIONS'};
  const json=body=>r.fulfill({json:body,headers});
  try{
   if(url.origin===origin){
    if(p==='/api/recipe-sheet'){
      const v=await mock.run(req.postDataJSON(),req.headers().authorization);
      if(v.file)return r.fulfill({body:v.file,contentType:'application/pdf'});
      return r.fulfill({status:v.http,json:v.data});
    }
    if(p==='/api/teo-journal')return require('./fixtures/teo-rights.cjs')(r);
    const file=path.resolve(root,p==='/'?'index.html':p.slice(1));assert(file.startsWith(root+path.sep));
    return r.fulfill({body:fs.readFileSync(file),contentType:type[path.extname(file)]||'application/octet-stream'});
   }
   assert.equal(url.origin,target);
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
   if(p==='/auth/v1/token')return json({access_token:token,refresh_token:'SYNTHETIC_ONLY',token_type:'bearer',expires_in:3600,user});
   if(p==='/auth/v1/user')return json(user);
   if(p.startsWith('/rest/v1/rpc/')){
    const a=req.postDataJSON()||{};
    if(name==='pilot_atelier'||name==='pilot_price_moves'||name==='pilot_purchase_snapshot')return json(await require('./atelier-browser.cjs').rpc(db.db,name,a));
    if(name==='pilot_service_priorities'&&journal)return json((await db.db.query('select public.pilot_service_priorities() data')).rows[0].data);
    if(name==='pilot_journal'&&journal)return json((await db.db.query('select public.pilot_journal($1,$2) data',[a.p_action,a.p_data])).rows[0].data);
    if(name==='pilot_recipe_book'){nRead++;return json(await db.book());}
    if(name==='pilot_recipe_save')return json(await db.save(a.p_id,a.p_revision,a.p_changes));
    if(name==='pilot_team_context'&&manager)return json({is_owner:true,status:'approved',profile:{first:'Fictif',role:'admin'},pending_count:0,requests:[
     {profile_id:'99999999-1111-4111-8111-111111111112',first:'Profil',last:'Test',email:'fixture@example.invalid',role:'employe',status:'approved',version:2,permissions:[],reservations:{}}]});
    return json(await f.rpc(name,a));
   }
   assert.equal(req.method(),'GET');
   if(name==='profiles')return json(req.headers().accept?.includes('vnd.pgrst.object')?{id:user.id,prenom:'Profil',nom:'Test',email:user.email,role:manager?'admin':'employe',actif:true}:[]);
   if(name==='profile_permissions')return json(grants);
   if(name==='app_settings')return json({id:1,establishment:'Restaurant · Démonstration',manager:'Profil Test',footer:''});
   if(name==='pilot_relation_home')return json([{summary:{access:false}}]);
   return json([]);
  }catch(e){errors.push([name,e.code||e.message?.slice(0,100)]);return r.fulfill({status:400,headers,json:{code:'ERROR'}});}
 });
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(7500);
 const box=p.locator('#sf137Recipes'),field=k=>box.locator('[data-rfield="'+k+'"]');
 const tap=a=>box.locator('[data-rec="'+a+'"]').first().tap();
 const home=()=>p.locator('[data-pilot-action=home]').first().tap();
 const card=k=>p.locator('[data-sf70-card="'+k+'"]').first();
 async function tapCard(k){
   const el=card(k);await el.waitFor();await p.waitForTimeout(330);
   await el.evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
   await p.waitForTimeout(330);
   await p.waitForFunction(()=>Date.now()-(window.stopflow070MobileCardTouch?.state?.recentScrollAt||0)>260);
   const loc=await el.boundingBox();
   await p.touchscreen.tap(loc.x+loc.width/2,loc.y+loc.height/2);
 }
 async function check(name){
   await p.waitForTimeout(140);
   assert.deepEqual(errors,[]);
   const overflow=await box.evaluate(el=>[el,...el.querySelectorAll('.r-shell,.r-panel,.r-row,.r-item,.r-pair,.r-stat,.r-layout')].filter(n=>n.scrollWidth>n.clientWidth+3).map(n=>n.className));
   assert.deepEqual(overflow,[],name);
   if(process.env.RECIPE_CAPTURES)await p.screenshot({path:process.env.RECIPE_CAPTURES+'/'+width+'-'+role+'-'+name+'.png'});
 }
 try{
  await p.goto(origin,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.stopflowAuthStatus?.().ready);
  await p.locator('#email').fill(user.email);await p.locator('#password').fill('EXAMPLE_ONLY');await p.locator('#loginButton').tap();
  await p.locator('#app[data-sf80-startup-ready="1"]').waitFor();await p.locator('#sf70Home').waitFor();
  await p.waitForTimeout(400);
  if(journal){await require('./journal-browser.cjs').exercise({p,role,width,home,card,tapCard,tap,field,errors});return;}
  if(!manager){assert.equal(await card('zone:chacroque').count(),0);}
  if(role==='none'){assert.equal(await card('zone:cuisine').count(),0);assert.equal(nRead,0);return;}
  if(manager){
   await tapCard('zone:chacroque');await box.getByText('En travaux',{exact:true}).waitFor();await check('brand');
   if(process.env.STOPFLOW_ATELIER_ONLY==='1'){
     await require('./atelier-browser.cjs').exercise({p,box,check,width,tap,home,tapCard});
     return;
   }
   await tap('list');
  }else{
   await tapCard('zone:cuisine');await tapCard('recipes.view');
  }
  await box.locator('[data-list]').waitFor();await check('library');
  if(kitchen)assert.equal(await box.locator('[data-rec=new]').count(),0);
  const review=async()=>{
    const draft='faire fondre le chocolat incorporer delicatement la creme';
    await field('notes').fill(draft);
    await tap('correct');await p.locator('[data-dialog-cancel]').tap();
    assert.equal(mock.calls.length,0);
    for(const choice of ['reject','apply','apply']){
      await tap('correct');await p.locator('[data-dialog-accept]').tap();
      await box.locator('[data-rec=apply]').waitFor();assert.equal(await field('notes').inputValue(),draft);
      assert.equal(await box.locator('.r-review li').count(),2);await check('review');
      await tap(choice);
      if(choice==='reject')assert.equal(await field('notes').inputValue(),draft);
      else if(mock.calls.length===2){await tap('undo');assert.equal(await field('notes').inputValue(),draft);}
    }
    assert.equal(await field('notes').inputValue(),'Faire fondre le chocolat.\n\nIncorporer délicatement la crème.');
    assert.equal(mock.calls.length,3);
  };
  if(manager&&width===1366){
   await tap('new');await field('title').fill('Mousse au chocolat');await field('servings').fill('40');await field('unit').first().selectOption('portion');
   await field('sale').fill('5');await field('extra').fill('4,8');
   await field('notes').fill('Faire fondre le chocolat. Incorporer délicatement la crème.');
   for(const [label,qty,size,unit] of [['Chocolat','800','2,5','kg'],['oeufs','20','30','piece'],['Sucre','200'],['Crème','500']]){
    await tap('pick');await box.locator('[data-query]').fill(label);await tap('add');
    if(unit==='kg'){
      await tap('use-format');
      assert.equal(await field('content').last().inputValue(),'2.5');
      assert.equal(await field('contentUnit').last().inputValue(),'kg');
      await field('unit').last().selectOption('g');
    }else if(size){await field('content').last().fill(size);await field('contentUnit').last().selectOption(unit);}
    await field('qty').last().fill(qty);
   }
   assert.equal(await field('hourlyRate').inputValue(),'');
   await field('workMinutes').fill('90');assert.match(await box.locator('[data-time]').innerText(),/Tarif à renseigner/);
   assert.match(await box.locator('.r-total').innerText(),/—/);
   await field('hourlyRate').fill('30');
   assert.match(await box.locator('[data-time]').innerText(),/1 h 30 min.*45,00/);
   assert.match(await box.locator('.r-total').innerText(),/65,00/);
   await box.locator('.r-work').scrollIntoViewIfNeeded();await check('work');
   await check('edit');await review();await tap('save');
  }else await tap('detail');
  await field('target').waitFor();await field('target').fill('80');
  await check('detail');assert.match(await box.locator('[data-time]').innerText(),/3 h/);
  assert.equal(await box.locator('.r-steps li').count(),2);
  if(width===1366)assert.equal(mock.snapshots.length,1);
  // Chromium sans visionneuse PDF télécharge la fiche ouverte dans un onglet.
  const download=p.waitForEvent('download');await tap('pdf');const file=await download;
  assert.equal(fs.readFileSync(await file.path()).subarray(0,5).toString(),'%PDF-');
  const copy=box.locator('a[download]');assert.match(await copy.getAttribute('download'),/v\d+\.pdf$/);
  if(kitchen){
    const fromLink=p.waitForEvent('download');await copy.tap();
    assert.match((await fromLink).suggestedFilename(),/v\d+\.pdf$/);
  }
  assert.match(await box.locator('[data-amount]').first().textContent(),/1\s?600 g/);
  if(kitchen){
    assert.equal(await box.locator('[data-totals],[data-rec=edit],[data-value],[data-rec=correct],textarea').count(),0);
    assert(!/€|marge|prix|HTVA/i.test(await box.innerText()));
  }else{
    assert.match(await box.locator('.r-total').innerText(),/130,00/);
    await tap('edit');await check('edit');
    assert.equal(await field('workMinutes').inputValue(),'90');
    assert.equal(await field('hourlyRate').inputValue(),'30');
    await box.locator('.r-work').scrollIntoViewIfNeeded();await check('work');
    if(width===390){await review();await field('notes').fill('Faire fondre le chocolat.\n\nAjouter la crème délicatement.');await tap('save');}
    else await tap('cancel');
    await field('target').waitFor();
    await home();await tapCard('zone:cuisine');await tapCard('recipes.view');await tap('detail');await field('target').waitFor();
    assert.match(await box.locator('.r-total').innerText(),/65,00/);
    await home();await p.evaluate(()=>window.stopflowPilotTeam.open());
    const all=p.locator('[aria-label="Tout le module Recettes"]'),perm=k=>p.locator('[data-pilot-permission="recipes.'+k+'"]');
    await all.check();assert(await perm('sales').isChecked());await all.uncheck();
    await perm('view').check();assert(!await perm('manage').isChecked());
    await perm('view').uncheck();await perm('manage').check();assert(await perm('view').isChecked());
    await perm('view').uncheck();assert(!await perm('manage').isChecked());
    await perm('margin').check();assert(await perm('costs').isChecked()&&await perm('view').isChecked());
    assert(!await perm('manage').isChecked()&&!await perm('sales').isChecked());
    await perm('view').uncheck();assert(!await perm('margin').isChecked());
    assert(!await p.locator('[data-pilot-permission="chacroque.view"]').isChecked());
   }
   assert.deepEqual(errors,[]);
 }catch(e){console.error(width,role,errors,(await p.locator('body').innerText()).slice(-900));throw e;}
 finally{await ctx.close();}
}
(async()=>{
 const db=await setup();
 if(process.env.STOPFLOW_JOURNAL_ONLY==='1')await require('./fixtures/priorities.cjs')(db.db);
 const atelier=process.env.STOPFLOW_ATELIER_ONLY==='1';
 if(atelier){
   await require('./atelier-browser.cjs').prepare(db.db);
   await db.use(1);
   await db.save(actor(776),0,{title:'Base sucrée',servings:10,unit:'portion',notes:'Mélanger.',items:[{offer:actor(13),qty:1,unit:'kg'}],extra:2});
 }
 const browser=await pw.chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--disable-dev-shm-usage']});
 try{
 for(const [width,role] of [[1366,'owner'],[390,'owner'],[1024,'owner'],[320,'owner'],[390,'kitchen'],[390,'none']]){
   if(atelier&&role!=='owner')continue;
   await scenario(browser,db,width,role);console.log('PASS',width,role);
 }
 }finally{await browser.close();await db.db.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
