'use strict';
// Full application + real browser/SDK. Every Auth/REST endpoint is intercepted.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),crypto=require('crypto'),pw=require('playwright-core');
const {fixture}=require('./pilot-service-shell-browser.cjs');
const ROOT=path.resolve(process.env.STOPFLOW_AUTH_DIRECTORY||'.stopflow-dist'),OUT=path.resolve(process.env.STOPFLOW_HARMONY_OUTPUT||'/vercel/harmony-shots');fs.mkdirSync(OUT,{recursive:true});
const ORIGIN='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app',TARGET='https://mmrdpyhoawwoplbzqwag.supabase.co',ACTOR='99999999-1111-4111-8111-111111111111';
const profiles={owner:null,cuisine:[['inventory.use','cuisine'],['temperatures.use','cuisine'],['temperatures.readings.use','cuisine'],['monthly_suggestions.view','cuisine'],['checklists.run','cuisine'],['ideas.share','global']],salle:[['inventory.use','salle'],['checklists.run','salle'],['ideas.share','global']],nettoyage:[['inventory.use','nettoyage'],['checklists.run','nettoyage']],responsable:['cuisine','salle','nettoyage'].flatMap(d=>['orders.manage','history.view','inventory.use','articles.manage','suppliers.manage','alerts.view','checklists.review'].map(k=>[k,d])).concat([['ideas.share','global']])};
function operations(){const product={id:crypto.randomUUID(),name:'Produit fictif 2,5 kg',category:'Épicerie',unit:'kg',target:8,active:true,version:1},vendor={id:crypto.randomUUID(),name:'Fournisseur fictif',order_email:'commande@example.invalid',active:true,version:1};const offer={id:crypto.randomUUID(),product_id:product.id,supplier_id:vendor.id,pack_quantity:2.5,pack_unit:'kg',pack_price:5.75,price_basis:'HT',currency:'EUR',active:true,version:1};product.preferred_offer_id=offer.id;const extra=Array.from({length:7},(_,i)=>({...product,id:crypto.randomUUID(),name:'Produit fictif '+(i+2),category:i%2?'Froid':'Épicerie',target:0,preferred_offer_id:null}));const ctx={products:[product,...extra],offers:[offer],suppliers:[vendor],runs:[]},runs=new Map(),receipts=new Map(),docs=[],ideas=[];return {ctx,ideas,docs,async rpc(a){const p=a.p_payload;if(a.p_action==='context')return structuredClone(ctx);if(a.p_action==='documents')return structuredClone(docs);if(a.p_action==='inventory_read')return structuredClone(runs.get(p.id));if(a.p_action==='receipt')return {found:receipts.has(a.p_request),result:receipts.get(a.p_request)};if(receipts.has(a.p_request))return receipts.get(a.p_request);let r;if(a.p_action==='inventory_save'){r={id:p.id,revision:(runs.get(p.id)?.revision||0)+1,payload:p,phase:'draft'};runs.set(p.id,r);ctx.runs=[{id:p.id,revision:r.revision,phase:r.phase,updated_at:new Date().toISOString()}];}else if(a.p_action==='prepare'){r={...runs.get(p.id),phase:'prepared',revision:p.version+1};runs.set(p.id,r);docs.push({order:{id:crypto.randomUUID(),supplier:vendor.name,status:'Brouillon',revision:1,note:'Note fictive'},snapshot:{lines:[{name:product.name,stock:0,target:8,need:8,packs:4,pack_quantity:2.5,pack_unit:'kg',ordered:10,price:5.75,total:23,basis:'HT',unit:'kg',email:vendor.order_email}]}});}else if(a.p_action==='transition'){r=docs.find(d=>d.order.id===p.id).order;r.status='À valider';r.revision++;}else throw Error('FIXTURE_OPERATION_UNKNOWN');receipts.set(a.p_request,structuredClone(r));return structuredClone(r);}};}
// Exercise the installed shell at a phone viewport with a simulated system inset.
async function checkInstalledHome(page, context) {
  const size = page.viewportSize();
  const cdp = await context.newCDPSession(page);
  // A browser tab does not expose installed display mode through CDP.
  // Activate the app's own standalone media rules, preserving their width conditions.
  const mediaRules = await page.evaluateHandle(() => {
    const changed = [];
    for (const sheet of document.styleSheets) {
      if (sheet.href && new URL(sheet.href).origin !== location.origin) continue;
      for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSMediaRule)) continue;
        const original = rule.media.mediaText;
        const simulated = original.replace(/\(display-mode:\s*standalone\)/g, '(min-width: 0px)');
        if (simulated === original) continue;
        changed.push([rule, original]);
        rule.media.mediaText = simulated;
      }
    }
    return changed;
  });
  try {
    assert(await mediaRules.evaluate(rules => rules.length > 0), 'STANDALONE_RULES_MISSING');
    await page.setViewportSize({width: 390, height: 844});
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets: {top: 47}});
    const name = page.locator('#sf70Home .sf101-establishment strong');
    await name.waitFor({state: 'visible'});
    const home = await page.evaluate(() => ({
      bar: document.querySelector('#sfPilotToolbar').getBoundingClientRect().toJSON(),
      controls: document.querySelector('#sfPilotToolbar [data-pilot-tools]').getBoundingClientRect().toJSON(),
      title: document.querySelector('#sf70Home .sf101-establishment strong').getBoundingClientRect().toJSON()
    }));
    assert(Math.abs(home.bar.top) <= 1, 'HOME_DOUBLE_SYSTEM_INSET');
    assert(home.controls.top >= 47 && home.controls.bottom <= home.bar.bottom + 1, 'HOME_UNSAFE_TOOLBAR');
    assert(home.title.top >= home.bar.bottom - 1, 'HOME_TITLE_UNDER_TOOLBAR');
    const settled = () => page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    for (const [width, height, top] of [[390, 844, 47], [402, 870, 59]]) {
      await page.setViewportSize({width, height});
      await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets: {top, bottom: 34}});
      for (const zone of ['cuisine', 'salle', 'general']) {
        if (width === 402) await page.evaluate(() => {
          for (let n = document.querySelector('#sf70Home'); n; n = n.parentElement) n.scrollTop = 34;
        });
        // The dashboard replaces its loading placeholder above the cards. Wait
        // for the fixture before measuring the scroll guard and sending one tap.
        await page.locator('#sf70Home .sf131-total b').waitFor({state:'visible'});
        const entry = page.locator('#sf70Home [data-sf70-card="zone:' + zone + '"]');
        await settled();
        await page.locator('#sf70Home .sf131-dock [data-home-go=modules]').tap();
        await settled();
        // Wait until layout and scroll have settled. The card must be entirely
        // visible between the header and dock before the single navigation tap.
        await page.waitForFunction(zone=>{
          const el=document.querySelector('#sf70Home [data-sf70-card="zone:'+zone+'"]');
          if(!el)return false;
          const r=el.getBoundingClientRect();
          const bar=document.querySelector('#sfPilotToolbar').getBoundingClientRect();
          const dock=document.querySelector('.sf131-dock')?.getBoundingClientRect();
          return r.top>=bar.bottom-1 && r.bottom<=dock?.top+1 &&
            el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) &&
            Date.now()-(window.stopflow070MobileCardTouch?.state?.recentScrollAt||0)>250;
        },zone);
        const hit=await entry.boundingBox();
        await page.touchscreen.tap(hit.x+hit.width/2,hit.y+hit.height/2);
        await page.locator('#sf70ZonePage [data-sf70-card]').first().waitFor({state: 'visible'});
        await settled();
        const layout = await page.evaluate(() => {
          const box = n => n.getBoundingClientRect().toJSON();
          return {
            bar: box(document.querySelector('#sfPilotToolbar')),
            tools: box(document.querySelector('#sfPilotToolbar [data-pilot-tools]')),
            cards: [...document.querySelectorAll('#sf70ZonePage [data-sf70-card]')].slice(0, 2).map(box),
            zone: window.stopflow070CardNavigation.runtime.currentZone
          };
        });
        const label = zone + ' ' + width + 'px ' + JSON.stringify(layout);
        assert.equal(layout.zone, zone);
        assert(Math.abs(layout.bar.top) <= 1 && layout.tools.top >= top &&
          layout.tools.bottom <= layout.bar.bottom + 1, 'MENU_SYSTEM_INSET ' + label);
        assert(layout.cards.length === 2 && layout.cards.every(card =>
          card.width > 0 && card.top >= layout.bar.bottom && card.bottom <= height - 34 &&
          card.left >= -1 && card.right <= width + 1), 'MENU_CARDS_CLIPPED ' + label);
        assert(await page.evaluate(()=>{
          const rect=n=>n.getBoundingClientRect();
          const title=rect(document.querySelector('#sfPilotToolbar .sf101-header-title'));
          const tools=rect(document.querySelector('#sfPilotToolbar [data-pilot-tools]'));
          return title.width>0 && title.right<=tools.left+1 &&
            !document.querySelector('#sfPilotToolbar .sf131-brand')?.getClientRects().length &&
            [...document.querySelectorAll('#sf70ZonePage [data-sf70-card]')].every(card=>{
              const icon=rect(card.querySelector('.sf70-card-icon')),name=rect(card.querySelector('.sf70-card-title'));
              return icon.bottom<=name.top+1 || icon.right<=name.left+1;
            });
        }), 'MENU_COLLISION '+label);
        if(width===402 && zone==='general'){
          const codes=page.locator('#sf70ZonePage [data-sf70-card=installation]');
          await codes.scrollIntoViewIfNeeded();
          await settled();
          await page.waitForFunction(()=>Date.now()-(window.stopflow070MobileCardTouch?.state?.recentScrollAt||0)>250);
          await codes.tap();
          const qr=page.locator('dialog.sf125QR[open]');
          await qr.locator('[data-fb-bug]').waitFor({state:'visible'});
          assert(await qr.evaluate(d=>{
            const bug=d.querySelector('[data-fb-bug]'),r=bug.getBoundingClientRect();
            const p=d.querySelector('p').getBoundingClientRect();
            return r.width>=44 && r.height>=44 && r.bottom<=p.top+1 &&
              d.querySelector('h2').getBoundingClientRect().right<=r.left &&
              bug.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
          }),'QR_BUTTON_OBSCURED');
          await qr.locator('[data-q=close]').tap();
          await qr.waitFor({state:'detached'});
        }
        if(width===390 && zone==='general'){
          const team=page.locator('#sf70ZonePage [data-sf70-card=users]');
          await team.scrollIntoViewIfNeeded();
          await settled();
          await page.waitForFunction(()=>Date.now()-(window.stopflow070MobileCardTouch?.state?.recentScrollAt||0)>250);
          await team.tap();
          await page.locator('#sfPilotTeam:not(.hidden) .sfPilotTeamGrid').waitFor();
        }
        console.log('PHONE_MENU_LAYOUT', zone, width, 'barBottom', layout.bar.bottom,
          'cardTops', layout.cards.map(card => card.top).join(','));
        await page.locator('#sfPilotToolbar [data-pilot-action=home]').tap();
        await name.waitFor({state: 'visible'});
        await settled();
        assert(await name.evaluate(n => n.getBoundingClientRect().top >=
          document.querySelector('#sfPilotToolbar').getBoundingClientRect().bottom - 1), 'HOME_RETURN ' + label);
      }
    }
    // Le décalage système est appliqué une fois, même dans Réservations.
    await page.evaluate(()=>window.stopflow070CardNavigation.openZone('reservations'));
    await page.locator('#sf93Service .sf93-plan-footer').waitFor();
    for(const [width,height] of [[390,844],[320,568],[768,1024]]){
      await page.setViewportSize({width,height});
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:width<740?47:0,bottom:width<740?34:0}});
      await settled();
      if(width===390)await page.locator('[data-service-action=period][data-id=soir]').tap();
      await settled();
      const bounds=await page.evaluate(()=>{
        const rect=selector=>document.querySelector(selector).getBoundingClientRect();
        const header=rect('#sfPilotToolbar'),nav=rect('.sf93-date-nav'),footer=rect('.sf93-plan-footer');
        const panel=rect('.sf93-floor-panel'),legend=rect('.sf93-legend'),zoom=rect('.sf93-zoom');
        return {date:nav.top>=header.bottom-1,inside:footer.bottom<=panel.bottom+1 && legend.top>=footer.top-1 &&
          legend.bottom<=footer.bottom+1 && (legend.bottom<=zoom.top+1 || legend.right<=zoom.left+1),
          controls:[...document.querySelectorAll('.sf93-date-nav button,.sf93-toolbar-actions button,.sf93-plan-footer button')]
            .every(b=>{const r=b.getBoundingClientRect();return r.height>=44 && r.left>=-1 && r.right<=innerWidth+1;})};
      });
      assert(Object.values(bounds).every(Boolean),'SERVICE_PHONE '+width+' '+JSON.stringify(bounds));
    }
    await page.locator('#sfPilotToolbar [data-pilot-action=home]').tap();
    await name.waitFor({state:'visible'});
  } finally {
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets: {}});
    await mediaRules.evaluate(rules => { for (const [rule, original] of rules) rule.media.mediaText = original; });
    await mediaRules.dispose();
    await cdp.detach();
    await page.setViewportSize(size);
  }
}
const results=[];
async function scenario(engine,profile){const browser=await pw[engine].launch({headless:true,...(engine==='chromium'?{channel:'chromium',args:['--no-sandbox','--disable-dev-shm-usage']}:{})}),ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,isMobile:true,serviceWorkers:'block',locale:'fr-BE'}),f=fixture(),ops=operations(),errors=[],failed=[],checks=[];let stage='START';f.setManager(profile==='owner');const permissions=(profiles[profile]||[]).map(([permission_key,scope])=>({profile_id:ACTOR,permission_key,scope}));
 await ctx.addInitScript(()=>{const Real=Date,start=Real.now(),fixed=Real.parse('2026-11-23T09:00:00Z');globalThis.Date=class extends Real{constructor(...a){super(...(a.length?a:[fixed+Real.now()-start]));}static now(){return fixed+Real.now()-start;}};});const user={id:ACTOR,email:'fiction@example.invalid',aud:'authenticated',role:'authenticated',email_confirmed_at:'2026-11-23T08:00Z',user_metadata:{},app_metadata:{provider:'email'}};
 const token=()=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:ACTOR,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'SYNTHETIC_SIGNATURE'].join('.');
 const cold={equipment:[],rounds:[],readings:[],writes:0};
 const json=(r,b,status=200)=>r.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,accept,accept-profile,content-profile,range,x-supabase-api-version','access-control-allow-methods':'GET,POST,PATCH,PUT,DELETE,OPTIONS'},body:JSON.stringify(b)});
 await ctx.route('**/*',async route=>{try{const req=route.request(),u=new URL(req.url());
 if(u.origin===ORIGIN && u.pathname==='/api/teo-journal')return require('./fixtures/teo-rights.cjs')(route);
 if(u.protocol==='blob:'&&u.origin===ORIGIN)return route.continue();if(u.origin===TARGET){if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,accept,accept-profile,content-profile,range,x-supabase-api-version','access-control-allow-methods':'GET,POST,PATCH,PUT,DELETE,OPTIONS'}});if(u.pathname==='/auth/v1/token')return json(route,{access_token:token(),refresh_token:'SYNTHETIC_REFRESH',token_type:'bearer',expires_in:3600,user});if(u.pathname==='/auth/v1/user')return json(route,user);if(u.pathname==='/auth/v1/logout')return route.fulfill({status:204});if(u.pathname==='/rest/v1/temperature_equipment'&&req.method()==='POST'){
   const body=req.postDataJSON();
   assert.equal(body.equipment_type,'freezer');
   assert.equal(body.min_allowed,-22.5);assert.equal(body.max_allowed,-18);
   cold.equipment.push({...body,id:'cold-1'});return json(route,[],201);
  }if(u.pathname.startsWith('/rest/v1/rpc/')){const name=u.pathname.split('/').at(-1),a=req.postDataJSON()||{};if(name==='load_temperature_dashboard_070')return json(route,cold);
  if(name==='save_temperature_round_070'){
   cold.writes++;
   assert.deepEqual(a.p_readings,[{equipment_id:'cold-1',temperature:-18.5,note:''}]);
   cold.rounds.push({id:'r-1',equipment_count:1,anomaly_count:0,completed_at:new Date().toISOString(),performed_by_name:'Fictif'});
   cold.readings.push({...a.p_readings[0],round_id:'r-1',equipment:'Congélateur fictif',anomaly:false});
   return json(route,{anomaly_count:0});
  }if(name==='pilot_inventory'&&a.p_action==='catalogue')return json(route,{origins:{}});if(name==='pilot_inventory'&&a.p_action==='context')return json(route,{...ops.ctx,lists:[],groups:[],targets:[],packs:[],inventories:[]});if(name==='pilot_kitchen_menus'||name==='pilot_weekly_lunch')return json(route,[]);
 if(name==='pilot_room_usage')return json(route,{'plan-a':3,'plan-b':0});
 if(name==='reservations_read'&&stage==='PLANS_ACTIFS_ARCHIVES')return json(route,{rooms:[{id:'plan-a',name:'Plan A',active:true},{id:'plan-b',name:'Plan B',active:true},{id:'plan-c',name:'Plan C',active:false}],tables:[],layouts:[],elements:[]});
 if(name==='pilot_price_moves')return json(route,[]);
 if(name==='pilot_purchase_snapshot'){
  const stamp='f'.repeat(64);
  assert.deepEqual(a,{p_previous:ops.purchasesSeen?stamp:null});
  if(ops.purchasesSeen){ops.revalidated=true;return json(route,{stamp,unchanged:true});}
  ops.purchasesSeen=true;
  const p=ops.ctx.products[0],v=ops.ctx.suppliers[0],o=ops.ctx.offers[0];
  const h=[['2026-01-08','TEST-A',5,2.5,'kg','HT',2,'invoice','applied',false,'test-a'],
           ['2026-12-11','TEST-B',5.75,2.5,'kg','HT',3,'invoice','applied',true,'test-b']];
  return json(route,{stamp,book:{services:['cuisine'],asof:'2026-12-30',
   vendors:[[v.id,v.name,true,['cuisine'],true,null]],
   rows:[[p.id,p.name,'cuisine',p.unit,p.category,v.id,'REF-TEST','kg',2.5,5.75,'2026-12-11','HT',null,null,h,o.id,true,'EUR',null,[]]]}});
 }
 if(name==='pilot_supplier_card'){
  const vendor=ops.ctx.suppliers.find(x=>x.id===a.p_supplier);assert(vendor);
  if(a.p_changes){assert.deepEqual(a.p_changes,{email:'contact@example.invalid'});assert.equal(a.p_version,vendor.version);Object.assign(vendor,a.p_changes);vendor.version++;}
  return json(route,{...vendor,suggestions:[{key:'email',value:'contact@example.invalid',day:'23/11/2026',number:'FAUX-01'}]});
 }
 if(name==='pilot_feedback'){ops.feedback||=require('./feedback-http-fixture.cjs')(ops.ideas,ACTOR,profile==='owner');try{return json(route,ops.feedback.rpc(a));}catch(e){return json(route,{code:e.code||'FIXTURE',message:'Refus simulé'},400);}}if(name==='pilot_operations'){if(ops.interruptRead&&a.p_action==='inventory_read'){ops.interruptRead=false;return route.abort();}if(ops.rejectNext&&a.p_action==='inventory_save'){ops.rejectNext=false;return json(route,{code:'40001',message:'Refus synthétique'},400);}const result=await ops.rpc(a);if(ops.loseNext&&a.p_action==='inventory_save'){ops.loseNext=false;return route.abort();}return json(route,result);}if(name==='pilot_share_idea'){ops.ideas.push({id:a.p_id,title:a.p_title,description:a.p_description,category:a.p_category,priority:a.p_priority,created_at:new Date().toISOString()});return json(route,{id:a.p_id});}return json(route,await f.rpc(name,a));}if(req.method()!=='GET')throw Error('UNEXPECTED_WRITE');const name=u.pathname.split('/').at(-1);if(name==='profiles')return json(route,req.headers().accept?.includes('vnd.pgrst.object')?{id:ACTOR,email:user.email,prenom:'Fictif',nom:profile,role:profile==='owner'?'admin':profile==='responsable'?'responsable':'employe',actif:true}:[]);if(name==='app_settings')return json(route,{id:1,establishment:'Établissement fictif',manager:'Responsable fictif'});if(name==='profile_permissions')return json(route,permissions);if(name==='profile_departments')return json(route,[]);if(name==='pilot_ideas')return json(route,req.headers().accept?.includes('vnd.pgrst.object')?ops.ideas.at(-1):ops.ideas);return json(route,[]);}if(u.origin!==ORIGIN){failed.push('EXTERNAL_ORIGIN');return route.abort();}const file=u.pathname==='/'?'index.html':u.pathname.slice(1),p=path.resolve(ROOT,file);if(!p.startsWith(ROOT+path.sep)||!fs.existsSync(p)){failed.push(file);return route.fulfill({status:404,body:''});}return route.fulfill({contentType:({'.js':'application/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'})[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(p)});}catch(e){errors.push(e.message);return json(route,{code:'FIXTURE',message:'Synthetic failure'},400);}});
 await ctx.routeWebSocket('**/*',r=>r.close());const page=await ctx.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
 const shot=async(name)=>{await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'PAGE_HORIZONTAL_OVERFLOW');assert(await page.evaluate(()=>[...document.querySelectorAll('#sf100Operations:not(.hidden) input')].filter(n=>n.getClientRects().length).every(n=>{const r=n.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.width>=40;})),'INPUT_CLIPPED');if((await page.viewportSize()).width===390)assert(await page.locator('#sf73MobileBack').isHidden(),'FLOATING_OLD_BACK');await page.screenshot({path:path.join(OUT,`${profile}-${engine}-${name}.png`)});};
 try{await page.goto(ORIGIN);await page.waitForFunction(()=>window.stopflowAuthStatus?.().ready);await page.locator('#email').fill(user.email);await page.locator('#password').fill('SYNTHETIC_ONLY');await page.locator('#loginButton').tap();await page.locator('#app[data-sf80-startup-ready="1"]').waitFor({state:'visible'});await page.locator('#sf70Home').waitFor({state:'visible'});await page.waitForFunction(()=>document.body.classList.contains('sf101-harmony'));assert(await page.locator('[data-pilot-action=home]').isHidden());await shot('accueil-1024');checks.push('ACCUEIL_DROITS_ENVELOPPE');
  if (profile === 'owner') {
    stage='MENU_ACCUEIL_STABLE_AU_DEMARRAGE';
    const menu=page.locator('#sfPilotToolbar .sfPilotMore');
    const toggle=menu.locator('summary');
    await toggle.tap();
    await menu.locator('[data-pilot-menu]').waitFor({state:'visible'});
    // Rejouer le rappel différé du catalogue sans dépendre de la vitesse de connexion.
    await page.evaluate(()=>restoreRememberedStopFlowPage());
    assert(await menu.evaluate(n=>n.open),'MENU_FERME_PAR_RESTAURATION');
    await toggle.tap();
    await menu.locator('[data-pilot-menu]').waitFor({state:'hidden'});
    checks.push(stage);
  }
  if (engine === 'chromium' && profile === 'owner') {
    stage = 'ACCUEIL_TELEPHONE_INSTALLE';
    await checkInstalledHome(page, ctx);
    checks.push(stage, 'MENUS_TELEPHONE_INSTALLE_CUISINE_SALLE_GENERAL');
  }
  stage='PROFILE';if(profile!=='owner'){const dep=profile==='responsable'?'cuisine':profile;assert(await page.locator(`[data-sf70-card="zone:${dep}"]`).isVisible());if(profile!=='responsable')for(const other of ['cuisine','salle','nettoyage'].filter(d=>d!==dep))assert.equal(await page.locator(`[data-sf70-card="zone:${other}"]`).count(),0);if(dep==='nettoyage'){assert(await page.locator('[data-sf70-card="zone:nettoyage"]').isDisabled());checks.push('ENTRETIEN_EN_TRAVAUX_DONNEES_PRESERVEES');return;}await page.locator(`[data-sf70-card="zone:${dep}"]`).tap();await page.locator('[data-sf70-card="inventory.use"]').tap();await page.locator('[data-inv=start]').waitFor();await page.evaluate(d=>stopflowOperations.openLegacy(d),dep);await page.locator('[data-op=new-count]').tap();await page.locator('[data-op=select-product]').first().tap();await page.locator('[data-line=stock]').first().waitFor();assert.equal(await page.locator('[data-line=stock]').first().inputValue(),'');await page.setViewportSize({width:390,height:844});await shot('comptage-390');checks.push('PROFIL_DEPARTEMENT_ET_COMPTAGE_MOBILE');return;}
  stage='GENERAL';await page.locator('[data-sf70-card="zone:general"]').tap();assert.equal(await page.locator('#sf70ZonePage [data-sf70-card]').count(),11);await shot('general-1024');assert(await page.locator('[data-sf70-card=installation]').isVisible());checks.push('ONZE_FONCTIONS_GENERAL');
  stage='COMPTAGE';await page.evaluate(()=>stopflowOperations.openLegacy('cuisine'));await page.locator('[data-op=new-count]').tap();await page.locator('[data-op=select-product]').first().tap();await page.locator('[data-line=stock]').first().waitFor();await page.locator('[data-line=stock]').first().fill('5');await page.locator('[data-op=plus]').first().tap();assert.equal(await page.locator('[data-line=stock]').first().inputValue(),'6');await page.locator('[data-op=save]').tap();await page.getByText('Enregistrement confirmé et relu sur le serveur.',{exact:true}).waitFor();assert.equal(await page.locator('.sf100-draft').count(),0);await page.reload();await page.waitForFunction(()=>window.stopflowAuthStatus?.().ready);await page.locator('#app[data-sf80-startup-ready="1"]').waitFor({state:'visible'});await page.locator('#sf70Home').waitFor({state:'visible'});await page.evaluate(()=>stopflowOperations.openLegacy('cuisine'));await page.locator('[data-resume]').selectOption(ops.ctx.runs[0].id);await page.waitForFunction(()=>document.querySelector('[data-line=stock]')?.value==='6');checks.push('CLAVIER_PLUS_BROUILLON_SERVEUR_ET_REPRISE');
  ops.loseNext=true;await page.locator('[data-line=stock]').first().fill('7');await page.locator('[data-op=save]').tap();await page.getByText('Un envoi doit être réconcilié.',{exact:false}).waitFor();const savedRequest=await page.evaluate(()=>stopflowOperations.state.intent.current.id);await page.locator('[data-line=stock]').first().fill('8');ops.rejectNext=true;await page.locator('[data-op=retry]').tap();await page.waitForFunction(()=>document.querySelector('[data-op-status]')?.textContent.includes('Le document ou le catalogue a changé'));assert.equal(await page.evaluate(()=>stopflowOperations.state.intent.current.id),savedRequest);assert.equal(await page.locator('[data-line=stock]').first().inputValue(),'8');await page.locator('[data-op=reconcile]').tap();await page.waitForFunction(()=>!stopflowOperations.state.intent.current);assert.equal(await page.locator('[data-line=stock]').first().inputValue(),'8');checks.push('REPONSE_PERDUE_REFUS_ULTERIEUR_RECU_ET_SAISIES_PRESERVES');
  // Une sauvegarde acquittée, mais dont la relecture échoue, reste récupérable.
  ops.interruptRead=true;
  await page.locator('[data-op=save]').tap();
  await page.locator('[data-op=reconcile]').waitFor();
  assert.equal(await page.evaluate(()=>{
    const s=stopflowOperations.state;
    const draft=JSON.parse(localStorage.getItem('stopflow-product-draft:'+s.actor+':'+s.dep));
    return s.dirty&&s.intent.current.uncertain&&draft.lines[0].stock==='8';
  }),true);
  await page.locator('[data-op=reconcile]').tap();
  await page.waitForFunction(()=>!stopflowOperations.state.intent.current);
  checks.push('BROUILLON_CONSERVE_SI_RELECTURE_INTERROMPUE');
  for(const input of await page.locator('[data-line=stock]').all())await input.fill('0');await page.locator('[data-op=save]').tap();await page.getByText('Enregistrement confirmé et relu sur le serveur.',{exact:true}).waitFor();await shot('inventaire-1024');await page.locator('[data-op=offers]').first().tap();await page.locator('[data-offer]').waitFor();assert(await page.getByText('4 conditionnement(s)',{exact:true}).isVisible());await shot('offres-1024');checks.push('CONVERSION_ET_CHOIX_HABITUEL');
  stage='COMMANDES';await page.locator('[data-op=prepare]').tap();await page.locator('[data-op=pdf]').waitFor();assert.equal(ops.docs.length,1);const popup=page.waitForEvent('popup');await page.locator('[data-op=pdf]').tap();const pdf=await popup;await pdf.close();assert.equal(ops.docs[0].order.status,'Brouillon');await shot('commandes-1024');checks.push('BONS_GROUPES_PDF_SANS_ENVOI');
  stage='IDEES';await page.evaluate(()=>page('suggestions'));await page.locator('[data-idea-tab=new]').tap();await page.locator('#suggestionForm').waitFor({state:'visible'});await page.locator('#sugTitle').fill('Idée fictive');await page.locator('#sugDesc').fill('Vérification isolée, sans écriture pilote.');await page.locator('#suggestionForm [type=submit]').tap();await page.getByText('Idée partagée et relue sur le serveur du pilote.',{exact:true}).waitFor();await page.locator('[data-idea-tab=history]').tap();await page.getByText('Idée fictive',{exact:true}).waitFor();await shot('idees-1024');checks.push('PARTAGE_ET_HISTORIQUE_RLS_HTTP_SIMULES');
  for(const [width,height] of [[1180,820],[834,1194],[390,844]]){await page.setViewportSize({width,height});await page.evaluate(()=>stopflow070CardNavigation.openHome());await shot('accueil-'+width);await page.evaluate(()=>stopflow070CardNavigation.openZone('general'));await shot('general-'+width);await page.evaluate(()=>stopflowOperations.openLegacy('cuisine'));await page.locator('[data-line=stock]').first().waitFor();await shot('inventaire-'+width);}checks.push('PAYSAGE_PORTRAIT_TELEPHONE_SANS_DEBORDEMENT');
  stage='LIMITES_NEGATIVES';
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>window.stopflow080TemperatureEquipmentUx?.active&&window.stopflow070TemperatureV3MobileKeypad?.active);
  await page.evaluate(()=>stopflow070TemperatureV3.open());
  await page.waitForFunction(()=>!stopflow070TemperatureV3.state.loading);
  const temp=page.locator('#sf70TemperatureV3');
  await temp.locator('[data-view=equipment]').tap();
  await temp.locator('[data-sf80-equipment-open=add]').tap();
  await page.locator('#sf80EquipmentName').fill('Congélateur fictif');
  await page.locator('[data-sf80-equipment-type=freezer]').tap();
  const minimum=page.locator('#sf80EquipmentMin'),maximum=page.locator('#sf80EquipmentMax');
  assert.equal(await minimum.inputValue(),'');assert.equal(await maximum.inputValue(),'');
  await minimum.fill('22,5');await page.locator('#sf80EquipmentMin + .sf70-sign').tap();
  assert.equal(await minimum.inputValue(),'-22,5');
  await page.locator('#sf80EquipmentMax + .sf70-sign').tap();
  assert.equal(await maximum.inputValue(),'-');await maximum.pressSequentially('18');
  assert.equal(await maximum.inputValue(),'-18');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'TEMPERATURE_EDITOR_OVERFLOW');
  await page.locator('#sf80EquipmentPageSave').tap();
  await temp.locator('[data-sf80-equipment-open=edit]').waitFor();
  assert.equal(cold.equipment.length,1);
  await temp.locator('[data-sf80-equipment-open=edit]').tap();
  assert.equal(await minimum.inputValue(),'-22,5');assert.equal(await maximum.inputValue(),'-18');
  await page.locator('#sf80EquipmentPageClose').tap();
  await page.waitForFunction(()=>!stopflow070TemperatureV3.state.loading);
  await temp.locator('[data-view=readings]').tap();
  stage='RELEVE_NEGATIF';
  const reading=temp.locator('.sf70-tv3-value'),save=temp.locator('[data-tv3-action=save-round]'),pad=page.locator('#sf70TempKeypadOverlay');
  await reading.tap();await pad.waitFor();
  const padClose=await pad.getByRole('button',{name:'Fermer le pavé numérique'}).boundingBox();
  assert(padClose.width>=44 && padClose.height>=44,'PAVE_FERMETURE_TACTILE');
  assert.equal(await reading.inputValue(),'','PAVE_OUVERT_SANS_CHIFFRE');
  assert(await save.isDisabled(),'CHAMP_VIDE');
  await pad.locator('[data-key=minus]').tap();
  assert.equal(await reading.inputValue(),'-');
  assert(await save.isDisabled(),'SIGNE_SEUL');
  for(const key of ['1','8','decimal','5'])await pad.locator('[data-key="'+key+'"]').tap();
  await pad.locator('[data-keypad-action=next]').tap();
  assert.equal(await reading.inputValue(),'-18.5');assert(await save.isEnabled());
  assert((await temp.locator('.sf70-tv3-live-status').innerText()).includes('Conforme'));
  await page.setViewportSize({width:1024,height:768});
  await page.waitForFunction(()=>!document.querySelector('.sf70-tv3-value').readOnly);
  await reading.fill('18,5');assert.equal(await temp.locator('.sf70-tv3-reading.alert').count(),1);
  await temp.locator('.sf70-sign').tap();assert.equal(await reading.inputValue(),'-18,5');
  assert.equal(await temp.locator('.sf70-tv3-reading.ok').count(),1);
  // One tap flips the sign once. No submission occurs during the round trip.
  await temp.locator('.sf70-sign').tap();
  assert.equal(await reading.inputValue(),'18,5');
  await temp.locator('.sf70-sign').tap();
  assert.equal(await reading.inputValue(),'-18,5');
  assert.equal(cold.writes,0);
  stage='HISTORIQUE_CONGELATEUR';
  await save.tap();
  await temp.locator('.sf70-tv3-history-line').waitFor({state:'attached'});
  assert.equal(cold.writes,1);assert.match(await temp.locator('.sf70-tv3-history-line').textContent(),/-18[.,]5/);
  checks.push('CONGELATEUR_LIMITES_SIGNE_MOBILE_ET_RELEVE_NEGATIF_RELUS');
  stage='AUTRES_ESPACES';await page.setViewportSize({width:1024,height:768});await page.evaluate(()=>stopflowOperations.open('cuisine','articles'));
  const book=page.locator('#sf136-host');
  assert.doesNotMatch(await page.locator('#sf100Operations').innerText(),/Ce comptage a déjà|Bons préparés/);
  await book.locator('button.catalog').first().tap();
  await book.locator('[data-a="return"]').tap();
  await book.locator('button.catalog').first().waitFor();
  assert(await book.locator('button.catalog').first().evaluate(n=>n.getRootNode().activeElement===n));
  checks.push('RETOUR_ARTICLE_ET_MAINTIEN_DU_FOCUS');
  await book.locator('button.catalog').first().tap();
  assert.equal(await page.evaluate(()=>stopflowOperations.state.context),null);
  await book.locator('#plot svg').waitFor();
  assert.equal(await book.locator('#plot circle[fill=transparent]').count(),2);
  assert((await book.locator('.impact').innerText()).includes('2,25'));
  await book.locator('[data-a="point:0"]').first().waitFor({state:'attached'});
  await book.locator('.point button').first().tap();
  assert((await book.locator('.point').innerText()).includes('08/01/2026'));
  await book.locator('nav [data-a="nav:analysis"]').tap();
  assert.equal(await book.locator('button.rank').count(),1);
  await book.locator('nav [data-a="nav:vendors"]').tap();
  await book.locator('[data-a="stab:docs"]').tap();
  assert.equal(await book.locator('button[data-a^="bill:"]').count(),2);
  await book.locator('nav [data-a="nav:review"]').tap();
  await book.locator('nav [data-a="nav:list"]').tap();
  await book.locator('[data-a="legacy"]').tap();
  checks.push('ACHATS_PIECES_DATEES_ECART_FACTURES_ET_RETOUR_CATALOGUE');
  await page.locator('[data-op=article-detail]').first().tap();await page.locator('[data-op=edit-product]').first().tap();await page.locator('#sf100Edit').waitFor();await shot('fiche-article-1024');await page.locator('[data-op=cancel-form]').tap();await page.evaluate(()=>stopflowOperations.open('cuisine','suppliers'));
  await book.locator('.directory button').first().tap();
  assert.equal(ops.revalidated,true);
  checks.push('ACHATS_UNE_LECTURE_SANS_CATALOGUE_CLASSIQUE_REVALIDATION_SERVEUR');
  await book.locator('[data-a="stab:info"]').tap();
  await book.locator('[data-use="0"]').waitFor();
  assert.equal(await page.evaluate(()=>stopflowOperations.state.context),null);
  await book.locator('[data-a="legacy"]').tap();
  await page.locator('[data-op=supplier-list]').tap();
  await page.locator('.sf129-tile').first().tap();await page.locator('[data-use="0"]').waitFor();await shot('fournisseurs-1024');
 await page.locator('[data-use="0"]').tap();await page.locator('.sf129-edit [type=submit]').tap();
 await page.locator('[data-contact-card] [role=status]').filter({hasText:'Coordonnées enregistrées'}).waitFor();
 assert.equal(await page.locator('.sf129-detected').count(),0);
 await page.setViewportSize({width:390,height:844});await shot('fournisseur-390');await page.locator('[data-op=supplier-list]').tap();await shot('fournisseurs-390');
 await page.setViewportSize({width:1024,height:768});checks.push('COORDONNEES_FOURNISSEUR_CONFIRMEES');
 await page.locator('[data-op=legacy-suppliers]').tap();await page.locator('#suppliers').waitFor({state:'visible'});checks.push('FICHE_FOURNISSEUR_COMPLETE_EXISTANTE_ACCESSIBLE');
  for(const [action,name] of [['temperatures','temperatures'],['checklists','checklists'],['lunchs','lunchs'],['suggestions-month','suggestions-cuisine']]){await page.evaluate(a=>SF54.action(a,'cuisine'),action);await shot(name+'-1024');}
  await page.evaluate(()=>page('settings'));await shot('parametres-1024');await page.evaluate(()=>page('installation'));await shot('installation-1024');checks.push('FICHE_ARTICLE_ET_ESPACES_EXISTANTS_CONSERVES');
  stage='HUIT_RESERVATIONS';for(let i=0;i<3;i++)f.rows.push({...f.rows[0],id:crypto.randomUUID(),contact_name:'Nom fictif assez long '+i,starts_at:'2026-11-23T15:'+String(i*10).padStart(2,'0')+':00+01:00'});await page.evaluate(()=>stopflowReservations.open());await page.locator('[data-service-action=period]').filter({hasText:'Midi'}).tap();await page.waitForFunction(()=>document.querySelectorAll('.sf93-booking').length===8);await shot('reservations-1024');const bounds=await page.locator('.sf93-booking').evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().bottom));assert(bounds.every(n=>n<=768),'EIGHT_BOOKINGS_NOT_VISIBLE');assert.equal(await page.locator('[data-service-table]').count(),25);assert.equal(await page.locator('[data-mark]').count(),3);await page.locator('[data-service-action=select]').last().tap();
  const inlineTools=page.locator('.sf93-booking').last().locator('.sf-quick-actions');
  assert(await inlineTools.isVisible());
  assert.equal(await page.locator('.sf93-booking').count(),8);
  assert(await page.locator('.sf93-floor .sf93-plan').isVisible());
  for(const action of ['presence','edit','cancel','place'])assert(await inlineTools.locator('[data-service-action='+action+']').isVisible(),action);
  await inlineTools.locator('[data-service-action=booking-detail]').tap();
  assert(await page.locator('.sf93-detail-actions').isVisible());checks.push('HUIT_RESERVATIONS_VISIBLES_DETAIL_25_TABLES_3_EMP');
 stage='PLANS_ACTIFS_ARCHIVES';await page.evaluate(()=>document.querySelector('#sf91Reservations [data-action=manage]').click());
 await page.locator('[data-action=archive-room][data-id="plan-b"]').waitFor();
 assert.equal(await page.locator('[data-action=archive-room][data-id="plan-a"]').count(),0);await shot('plans-actifs-1024');
 await page.locator('[data-action=old-plans]').tap();await page.locator('[data-action=archive-room][data-id="plan-c"]').waitFor();
 assert.equal(await page.locator('.sf129-plan').count(),1);checks.push('PLAN_UTILISE_PROTEGE_ET_ARCHIVES_SEPAREES');assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 }catch(e){process.exitCode=1;errors.push(stage+':'+e.message.slice(0,2000));console.log(JSON.stringify(await page.evaluate(()=>({visible:[...document.querySelectorAll('.page:not(.hidden)')].map(n=>n.id),modals:[...document.querySelectorAll('[role=dialog],#modal')].map(n=>({id:n.id,cls:n.className,text:n.textContent.slice(0,150)})),installation:document.querySelector('[data-sf70-card=installation]')?.outerHTML,inputs:[...document.querySelectorAll('#sf100Operations input')].map(n=>({name:n.dataset.line||n.dataset.filter,r:JSON.stringify(n.getBoundingClientRect()),parent:n.parentElement.className,style:getComputedStyle(n.parentElement).display})),table:document.querySelector('#sf100Operations table')?.outerHTML.slice(0,150)}))));await page.screenshot({path:path.join(OUT,`${profile}-${engine}-ECHEC.png`)}).catch(()=>{});}
 finally{results.push({browser:engine,version:browser.version(),profile,checks,errors,resources_failed:failed,resultat:errors.length||failed.length?'ECHEC':'PASS',backend:'HTTP_SIMULE',supabase_reel:false});fs.writeFileSync(path.join(OUT,'resultat.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results.at(-1)));await ctx.close();await browser.close();}}
(async()=>{for(const engine of (process.env.STOPFLOW_HARMONY_ENGINES||'chromium,webkit').split(','))for(const p of (process.env.STOPFLOW_HARMONY_PROFILES||'owner,cuisine,salle,nettoyage,responsable').split(','))await scenario(engine,p);})();
