'use strict';
// Complete built application, real SDK, Auth/PostgREST HTTP entirely intercepted.
// The saved plan geometry is mirrored with synthetic IDs; no pilot API is contacted.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('node:assert/strict');
const pw=require(process.env.STOPFLOW_PLAYWRIGHT_MODULE||'playwright-core'),{backend}=require('./fixtures/pilot-touch.cjs');
const ROOT=path.resolve(process.env.STOPFLOW_AUTH_DIRECTORY||path.join(__dirname,'../.stopflow-dist')),OUT=path.resolve(process.env.STOPFLOW_SERVICE_OUTPUT||'/out/service');if(require.main===module)fs.mkdirSync(OUT,{recursive:true});
const ORIGIN='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app',TARGET='https://mmrdpyhoawwoplbzqwag.supabase.co',DAY='2026-11-23',ACTOR='99999999-1111-4111-8111-111111111111';
const snapshot=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/service-saved-plan.json'))),summary={resultat:'PASS',page:'INDEX_COMPLET_ENVELOPPE_ET_MODULES_REELS',transport:'AUTH_ET_RPC_HTTP_SIMULES',donnees_pilote_modifiees:false,tests:[]};
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.json':'application/json'};
function fixture(){const b=backend(),d=structuredClone(snapshot.data);for(const name of ['rooms','layouts','tables','elements'])b.state.data[name].push(...d[name]);const room=d.rooms[0],est=room.establishment_id,table=n=>d.tables.find(t=>t.label===n);const prior=b.state.data.rooms.find(r=>r.name==='Premier étage'),legacy=b.state.data.tables.find(t=>t.room_id===prior.id);for(const name of ['rooms','layouts','tables','elements'])for(const x of b.state.data[name])x.establishment_id=est;
 const group={id:crypto.randomUUID(),establishment_id:est,room_id:room.id,name:'Jumelage fictif 2 + 3',table_ids:[table('2').id,table('3').id],active:true,version:1};b.state.groups.push(group);
 const booking=(name,start,ids,date=DAY)=>{const t=b.state.data.tables.find(t=>t.id===ids[0]);return {id:crypto.randomUUID(),establishment_id:est,room_id:t.room_id,table_id:t.id,member_table_ids:ids,contact_name:name,phone:'+32470000001',contact_phone:'+32470000001',email:'',covers:2,status:'confirmed',version:1,starts_at:date+'T'+start+':00+01:00',ends_at:date+'T'+String(Number(start.slice(0,2))+2).padStart(2,'0')+start.slice(2)+':00+01:00'};};
 let rows=[booking('Essai Équipe A','12:00',[table('4').id]),booking('Essai Équipe B','12:30',[table('5').id]),booking('Essai Équipe C','13:00',[table('6').id]),booking('Essai Équipe D','13:30',group.table_ids),booking('Essai Équipe E','14:00',[table('31').id]),booking('Essai Équipe Soir A','19:00',[table('4').id]),booking('Essai Équipe Soir B','19:30',[table('6').id]),booking('Autre plan fictif','12:00',[legacy.id],'2026-11-24')];rows[1].note='Note fictive du test';
 const baseline=JSON.stringify(b.state.data);let manager=true,forceUnplaced=false,forceGroup=false;const calls=[],closures=[],receipts=new Map();
 const directoryClient={id:'a0000000-0000-4000-8000-000000000123',name:'Élodie Exemple',phone:'+12025550147',email:null,created_at:null};
 const perMeal=new Map();
 async function rpc(n,a){calls.push(n);
 if(n==='pilot_service_priorities')return {day:DAY,checklists:{},deliveries:{}};
 if(n==='load_temperature_dashboard_070'){
  assert.deepEqual(a,{});
  return {can_read:manager,equipment:[],readings:[]};
 }
 if(n==='reservations_service_positions_save'){
  if(!manager)throw {code:'42501'};
  const key=[a.p_day,a.p_room,a.p_period].join('/');
  assert.equal(a.p_revision,perMeal.get(key)?.revision||0);assert.equal(a.p_est,est);assert.equal(a.p_room,room.id);
  assert(['midi','soir'].includes(a.p_period));
  const value={day:a.p_day,room_id:a.p_room,period:a.p_period,layout_id:a.p_layout,layout_version:a.p_version,positions:structuredClone(a.p_positions),revision:a.p_revision+1};
  perMeal.set(key,value);return {revision:value.revision};
 }
 if(n==='reservations_client_directory'){
   assert.equal(a.p_est,est);assert.equal(a.p_offset,0);
   const items=['','elo','0147'].includes(a.p_query)?[directoryClient]:[];
   return {total:items.length,items};
 }
 if(n==='reservations_service_clients'&&a.p_phone===directoryClient.phone)return {client:directoryClient,history:[]};
 if(n==='reservations_service_state')return {position_day:a.p_day,service_positions:[...perMeal.values()].filter(r=>r.day===a.p_day),closures:structuredClone(closures.filter(c=>c.first_day<=a.p_day&&a.p_day<=c.last_day)),hidden_plans:b.state.data.rooms.filter(r=>['Premier étage','Salle arrière','Test'].includes(r.name)).map(r=>r.id),can_close:manager};
 if(n==='reservations_service_preview'){const p=a.p_payload,reservations=rows.filter(x=>x.id!==p.id&&x.status==='confirmed'&&x.presence_state!=='departed'&&x.member_table_ids.some(id=>p.ids.includes(id))).map(x=>({id:x.id,name:x.contact_name,start:x.starts_at,end:x.ends_at,covers:x.covers,overlap:true,version:x.version}));const ev={reservations,capacity:p.ids.reduce((sum,id)=>sum+b.state.data.tables.find(t=>t.id===id).capacity,0),covers:p.covers};return {...ev,token:crypto.createHash('sha256').update(JSON.stringify(ev)).digest('hex')};}
 if(n==='reservations_service_close'){if(!manager)throw {code:'42501'};if(a.p_payload.mode==='day'){if(receipts.has(a.p_request))return receipts.get(a.p_request);const p=a.p_payload,matching=closures.filter(c=>c.active&&c.first_day<=p.day&&c.last_day>=p.day&&['tous',p.service].includes(c.service)),sort=xs=>xs.slice().sort((a,b)=>a.id.localeCompare(b.id));if(JSON.stringify(sort(matching.map(c=>({id:c.id,version:c.version}))))!==JSON.stringify(sort(p.expected)))throw {code:'40001'};if(p.active&&!matching.length)closures.push({id:crypto.randomUUID(),first_day:p.day,last_day:p.day,service:p.service,active:true,version:1});if(!p.active)for(const c of matching){c.active=false;c.version++;const part=(first,last,service)=>closures.push({id:crypto.randomUUID(),first_day:first,last_day:last,service,active:true,version:1});const shift=(d,n)=>{const t=new Date(d+'T12:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)};if(c.first_day<p.day)part(c.first_day,shift(p.day,-1),c.service);if(c.last_day>p.day)part(shift(p.day,1),c.last_day,c.service);if(c.service==='tous')part(p.day,p.day,p.service==='midi'?'soir':'midi');}const r={day:p.day,service:p.service,closed:p.active};receipts.set(a.p_request,r);return r;}if(receipts.has(a.p_request))return receipts.get(a.p_request);const p=a.p_payload,old=closures.find(c=>c.id===p.id),c={id:p.id,first_day:p.first,last_day:p.last,service:p.service,active:p.active,version:(old?.version||0)+1};if(old)closures.splice(closures.indexOf(old),1);closures.push(c);receipts.set(a.p_request,c);return c;}
 if(n==='reservations_service_presence'){if(receipts.has(a.p_request))return receipts.get(a.p_request);const b=rows.find(b=>b.id===a.p_id);if(b.version!==a.p_version)throw {code:'40001'};b.presence_state=a.p_state;b[a.p_state==='arrived'?'arrived_at':'departed_at']=DAY+'T12:00:00Z';b.version++;receipts.set(a.p_request,structuredClone(b));return b;}
 if(n==='reservations_service_confirm'){if(receipts.has(a.p_request))return receipts.get(a.p_request);const p=a.p_payload,old=rows.find(x=>x.id===p.id);let ids=[];if(p.mode==='manual')ids=p.ids;else if(p.mode==='keep')ids=old.member_table_ids;else if(forceGroup){ids=group.table_ids;forceGroup=false;}else if(!forceUnplaced){const choices=d.tables.filter(t=>t.room_id===p.room&&t.active&&t.capacity>=p.covers&&!rows.some(x=>x.id!==p.id&&x.status==='confirmed'&&x.presence_state!=='departed'&&x.member_table_ids.includes(t.id)&&x.starts_at.slice(0,10)===p.start.slice(0,10)&&(x.starts_at.slice(11,16)>='16:30')===(p.start.slice(11,16)>='16:30'))).sort((a,b)=>a.capacity-b.capacity||a.label.localeCompare(b.label));if(choices.length)ids=[choices[0].id];}forceUnplaced=false;
 const row={id:p.id,establishment_id:est,room_id:p.room,table_id:ids[0]||null,member_table_ids:ids,contact_name:p.name,phone:p.phone,contact_phone:p.phone.replace(/^0/,'+32'),email:p.email,covers:p.covers,status:'confirmed',version:(p.version||0)+1,note:p.note,invoice_payment:p.invoice_payment??old?.invoice_payment??false,restomax_client_ready:p.restomax_client_ready??old?.restomax_client_ready??false,departure_explicit:p.departure_explicit,assignment_mode:p.mode==='manual'?'manual':'automatic',placement_state:ids.length?'assigned':'unplaced',starts_at:p.start+':00+01:00',ends_at:p.end?p.end+':00+01:00':(old&&!old.departure_explicit?old.ends_at:null),presence_state:old?.presence_state||'expected',arrived_at:old?.arrived_at||null,departed_at:old?.departed_at||null};rows=rows.filter(x=>x.id!==row.id).concat(row);receipts.set(a.p_request,row);return row;}
if(n==='pilot_team_context')return {status:'approved',is_owner:manager,profile:{id:ACTOR,first:'Équipe',last:'Fictive',role:manager?'admin':'employe'},pending_count:0,requests:[]};if(n==='reservations_context')return {establishments:[{id:est,name:'Établissement fictif',can_view:true,can_manage_layouts:manager,can_manage_rooms:manager,can_manage_tables:manager}]};if(n==='reservations_booking_context')return {can_view:true,can_manage:true,timezone:'Europe/Brussels'};if(n==='reservations_service_day')return rows.filter(x=>x.starts_at.slice(0,10)===a.p_day);if(n==='reservations_service_clients')return {client:null,history:[]};if(n==='reservations_service_available')return d.tables.filter(t=>t.active&&t.capacity>=a.p_covers&&!rows.some(x=>x.status==='confirmed'&&x.presence_state!=='departed'&&x.member_table_ids.includes(t.id)&&x.id!==a.p_exclude&&x.starts_at.slice(0,16)<a.p_end&&a.p_start<x.ends_at.slice(0,16))).map(t=>({kind:'table',id:t.id,name:'Table '+t.label,room_id:t.room_id,seats:t.capacity,ids:[t.id]}));
 if(n==='reservations_service_save'){const t=b.state.data.tables.find(t=>t.id===a.p_resource);const row={id:a.p_id,establishment_id:est,room_id:t.room_id,table_id:t.id,member_table_ids:a.p_members,contact_name:a.p_name,phone:a.p_phone,contact_phone:a.p_phone.replace(/^0/,'+32'),email:a.p_email,covers:a.p_covers,status:'confirmed',version:(a.p_version||0)+1,starts_at:a.p_start+':00+01:00',ends_at:a.p_end+':00+01:00'};rows=rows.filter(x=>x.id!==row.id).concat(row);return row;}
 if(n==='reservations_booking_one')return rows.find(x=>x.id===a.p_id)||null;const r=await b.rpc(n,a);if(r.error)throw r.error;return r.data;}
 return {b,d,est,room,prior,legacy,table,group,baseline,calls,rpc,closures,get rows(){return rows},unplaceNext:()=>forceUnplaced=true,groupNext:()=>forceGroup=true,setManager:v=>manager=v,isManager:()=>manager};}
async function scenario(engine,employee=false){const f=fixture();const browser=await pw[engine].launch({headless:true,...(engine==='chromium'?{channel:'chromium',args:['--no-sandbox','--disable-dev-shm-usage']}:{})}),ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,isMobile:true,deviceScaleFactor:1,serviceWorkers:'block',locale:'fr-BE'}),errors=[],failed=[],unknown=new Set();f.setManager(!employee);let stage='DEMARRAGE';const result={engine,profil:employee?'EMPLOYE':'PROPRIETAIRE_SIMULE',version:browser.version(),etapes:[],erreurs:errors,ressources_echec:failed};
 const clock=()=>{const Real=Date,start=Real.now(),fixed=Real.parse('2026-11-23T09:00:00Z');globalThis.Date=class extends Real{constructor(...args){super(...(args.length?args:[fixed+Real.now()-start]));}static now(){return fixed+Real.now()-start;}};};
 const json=(route,body,status=200)=>route.fulfill({status,contentType:'application/json; charset=utf-8',headers:{'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,accept,accept-profile,content-profile,range,x-supabase-api-version','access-control-allow-methods':'GET,POST,PATCH,OPTIONS'},body:JSON.stringify(body)});
 const user={id:ACTOR,aud:'authenticated',role:'authenticated',email:'equipe-fixture@example.invalid',email_confirmed_at:DAY+'T09:00:00Z',app_metadata:{provider:'email'},user_metadata:{},created_at:DAY+'T08:00:00Z'};
 const jwt=()=>{const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),s=enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:ACTOR,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.parse(DAY+'T12:00Z')/1000)});return s+'.'+crypto.createHmac('sha256','ISOLATED_FIXTURE_ONLY').update(s).digest('base64url');};
 const serve=async route=>{try{const req=route.request(),u=new URL(req.url());
 if(u.origin===ORIGIN && u.pathname==='/api/teo-journal')return require('./fixtures/teo-rights.cjs')(route);
 if(u.origin===TARGET){if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':ORIGIN,'access-control-allow-headers':'authorization,apikey,content-type,x-client-info,prefer,accept,accept-profile,content-profile,range,x-supabase-api-version','access-control-allow-methods':'GET,POST,OPTIONS'}});if(u.pathname==='/auth/v1/token')return json(route,{access_token:jwt(),refresh_token:'ISOLATED_SYNTHETIC_REFRESH_TOKEN',token_type:'bearer',expires_in:3600,user});if(u.pathname==='/auth/v1/user')return json(route,user);if(u.pathname==='/auth/v1/logout')return route.fulfill({status:204});if(u.pathname.startsWith('/rest/v1/rpc/'))return json(route,await f.rpc(u.pathname.split('/').at(-1),req.postDataJSON()||{}));if(req.method()!=='GET')throw Error('UNEXPECTED_REST_WRITE');const name=u.pathname.split('/').at(-1);if(name==='pilot_relation_home')return json(route,[{summary:{access:false}}]);if(name==='profiles')return json(route,req.headers().accept?.includes('vnd.pgrst.object')?{id:ACTOR,email:user.email,prenom:'Équipe',nom:'Fictive',role:f.isManager()?'admin':'employe',actif:true}:[]);if(name==='app_settings')return json(route,{id:1,establishment:'Fixture StopFlow',manager:'Équipe fictive',footer:'Test uniquement'});if(!['orders','articles','suppliers','profile_permissions','proposal_notifications','team_banners','department_content','temperature_readings','checklist_runs','profile_card_preferences','article_categories','checklist_suggestions','profile_departments'].includes(name))unknown.add(name);return json(route,[]);}
 if(u.origin!==ORIGIN){failed.push({categorie:'ORIGINE_EXTERNE',hote:u.hostname});return route.abort();}const file=u.pathname==='/'?'index.html':u.pathname.slice(1),p=path.resolve(ROOT,file);if(!p.startsWith(ROOT+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){failed.push({categorie:'RESSOURCE_ABSENTE',fichier:file});return route.fulfill({status:404,body:''});}return route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(p)});
 }catch(e){errors.push('TRANSPORT_'+(e.code||e.name));return json(route,{code:e.code||'FIXTURE_FAILURE',message:'Erreur synthétique'},400);}};
 async function intercept(context){
  await context.addInitScript(clock);
  await context.route('**/*',serve);
  await context.routeWebSocket('**/*',route=>route.close());
 }
 await intercept(ctx);
 const page=await ctx.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.name+':'+e.message.slice(0,120)));page.on('dialog',d=>d.accept());const action=a=>page.locator('[data-service-action="'+a+'"]');const accept=async()=>{await page.locator('.sf97-dialog').waitFor({state:'visible'});await page.locator('.sf97-dialog [data-dialog-accept]').tap();};
 async function openRoom(page){
  await page.goto(ORIGIN,{waitUntil:'domcontentloaded'});stage='AUTH_FICTIVE_SDK_REEL';await page.waitForFunction(()=>window.stopflowAuthStatus?.().ready);await page.locator('#email').fill(user.email);await page.locator('#password').fill('FICTION_ONLY_NOT_A_PASSWORD');await page.locator('#loginButton').tap();await page.locator('#app[data-sf80-startup-ready="1"]').waitFor({state:'visible'});await page.locator('#sf70Home').waitFor({state:'visible'});
  stage='OUVERTURE_SERVICE';await page.locator('#sf70Home [data-sf70-zone="reservations"],#sf70Home [data-sf70-card="zone:reservations"]').first().tap();await page.locator('#sf93Service .sf93-table').first().waitFor();await page.waitForFunction(()=>!document.querySelector('#sf93Service [role=status]')?.textContent?.includes('Chargement'));await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 }
 try{await openRoom(page);result.etapes.push('CONNEXION_FICTIVE_SDK_REEL_ENVELOPPE_COMPLETE');
 assert.equal(await page.locator('[name=servicePlan]').inputValue(),f.room.id);assert.equal(await page.locator('[data-service-table]').count(),25);assert.equal(await page.locator('[data-mark]').count(),3);await page.locator('#sf80NotificationBellDesktop').waitFor({state:'visible'});assert.equal(await page.locator('#sf80NotificationBellDesktop').count(),1);assert(await page.locator('#sf80NotificationBellDesktop>span:first-child').evaluate(n=>getComputedStyle(n).maskImage!=='none'&&n.getBoundingClientRect().width===24));assert(await page.locator('#sf80NotificationBellDesktop').isVisible());assert(await page.locator('[data-pilot-action=home]').isVisible());assert(await page.locator('#app .topbar').isHidden());assert(await page.locator('.sf91-filters').isHidden());assert(await page.locator('.sf91-views').isHidden());result.etapes.push('DEUX_BANDEAUX_PLAN_ENREGISTRE_UNIQUE_25_TABLES_3_EMP');


 if(process.env.STOPFLOW_SERVICE_BILLING_ONLY==='1'){stage='FACTURATION_ET_NOTES';await require('./service-invoice-browser-scenario.cjs')({page,f,action,result,engine,out:OUT,day:DAY});result.resultat='PASS';return;}
 if(process.env.STOPFLOW_SERVICE_CONTROLS_ONLY==='1'){
 stage='FICHE_CINQ_ACTIONS';const first=f.rows.find(b=>b.contact_name==='Essai Équipe A');await page.locator('[data-service-action=select][data-id="'+first.id+'"]').tap();assert(await page.locator('.sf-quick-actions').isVisible());assert(await page.locator('.sf93-floor .sf93-plan').isVisible());await action('booking-detail').tap();const buttons=page.locator('.sf93-detail-actions button');assert.deepEqual(await buttons.allTextContents(),['Modifier','Modifier le placement','Marquer arrivé','Marquer parti','Annuler la réservation']);await page.locator('.sf93-detail').evaluate(n=>n.scrollTop=n.scrollHeight);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));const measures=await buttons.evaluateAll(ns=>ns.map(n=>{const r=n.getBoundingClientRect(),p=n.parentElement.getBoundingClientRect(),d=n.closest('.sf93-detail').getBoundingClientRect(),range=document.createRange();range.selectNodeContents(n);const t=range.getBoundingClientRect();return {label:n.textContent.trim(),x:r.x,y:r.y,w:r.width,h:r.height,parentW:p.width,visible:r.top>=d.top&&r.bottom<=d.bottom+1,contained:t.left>=r.left&&t.right<=r.right+1&&t.top>=r.top&&t.bottom<=r.bottom,centered:Math.abs((t.left+t.right-r.left-r.right)/2)<2,color:getComputedStyle(n).color,background:getComputedStyle(n).backgroundColor};}));assert(measures.every(x=>x.h>=48&&Math.abs(x.w-x.parentW)<1&&x.visible&&x.contained&&x.centered),JSON.stringify(measures));assert(measures.every((x,i)=>!i||x.y>=measures[i-1].y+measures[i-1].h+9));const red=value=>{const a=value.match(/[\d.]+/g).map(Number);return a[0]>a[1]*1.3&&a[0]>a[2]*1.3;};assert(measures.slice(0,-1).every(x=>!red(x.color)&&!red(x.background)));assert(red(measures.at(-1).color));await page.screenshot({path:path.join(OUT,'fiche-actions-'+engine+'-1024x768.png')});result.etapes.push('CINQ_ACTIONS_COLONNE_TEXTE_CONTENU_CENTRE_48PX');await action('presence').tap();await accept();await page.waitForFunction(()=>document.querySelector('.sf93-detail .sf93-presence')?.textContent.includes('Arrivé'));assert.equal(await buttons.count(),5);assert(await action('undo-arrival').isVisible());assert.equal(await page.locator('.sf93-detail-actions [data-service-action=presence]').textContent(),'Marquer parti');await action('close-detail').tap();
 stage='SERVICES_DISTINCTS';assert.equal(await page.locator('button button').count(),0);assert.equal(await page.locator('.sf93-toolbar [data-service-action=closures]').count(),0);const toggle=svc=>page.locator('[data-service-action=toggle-service][data-id="'+svc+'"]');const choose=svc=>page.locator('[data-service-action=period][data-id="'+svc+'"]');await choose('tous').tap();await toggle('midi').tap();await page.locator('.sf97-dialog [data-dialog-cancel]').tap();assert.equal(f.closures.length,0);await toggle('midi').tap();await accept();await page.waitForFunction(()=>document.querySelector('[data-service-state=midi]')?.classList.contains('is-closed'));assert.equal(await choose('tous').getAttribute('aria-pressed'),'true');assert(await action('new').isEnabled());assert.equal(await page.locator('.sf93-closed-watermark').textContent(),'MIDI FERMÉ');await action('new').tap();const hours=await page.locator('#sf93BookingForm [name=arrival] option').evaluateAll(ns=>ns.filter(n=>n.value&&!n.disabled).map(n=>n.value));assert(hours.every(h=>h>='16:30'));assert(hours.includes('16:30')&&hours.includes('22:30'));await page.locator('#sf93BookingForm [name=name]').fill('Saisie date fictive');await page.locator('#sf93BookingForm [name=arrival]').selectOption('19:00');f.closures.push({id:crypto.randomUUID(),first_day:'2026-11-26',last_day:'2026-11-26',service:'soir',active:true,version:1});await page.locator('#sf93BookingForm [name=date]').fill('2026-11-26');await page.waitForFunction(()=>!document.querySelector('#sf93BookingForm')?.textContent.includes('Vérification des services'));assert.equal(await page.locator('#sf93BookingForm [name=name]').inputValue(),'Saisie date fictive');assert.equal(await page.locator('#sf93BookingForm [name=arrival]').inputValue(),'19:00');assert(await page.locator('#sf93BookingForm [type=submit]').isDisabled());const futureHours=await page.locator('#sf93BookingForm [name=arrival] option').evaluateAll(ns=>ns.filter(n=>n.value&&!n.disabled).map(n=>n.value));assert(futureHours.length&&futureHours.every(h=>h<'16:30'));await action('close').tap();await accept();await choose('midi').tap();assert(await action('new').isDisabled());assert((await action('new').getAttribute('class')).includes('sf93-closed-action'));await choose('tous').tap();await toggle('soir').tap();await accept();await page.waitForFunction(()=>document.querySelector('[data-service-state=soir]')?.classList.contains('is-closed'));assert(await action('new').isDisabled());assert.equal(await page.locator('.sf93-closed-watermark').textContent(),'FERMÉ');assert.equal(f.rows.filter(x=>x.status==='confirmed').length,8);await page.screenshot({path:path.join(OUT,'services-fermes-'+engine+'-1024x768.png')});result.etapes.push('FERMETURES_CIBLES_DISTINCTES_TOUS_PARTIEL_ET_JOURNEE_BLOQUEE');
 stage='REOUVERTURE_DATE_UNIQUE';const period={id:crypto.randomUUID(),first_day:'2026-11-22',last_day:'2026-11-24',service:'tous',active:true,version:1};f.closures.push(period);await action('refresh').tap();await page.waitForFunction(()=>!document.querySelector('#sf93Service')?.textContent.includes('Chargement du service'));await toggle('midi').tap();await accept();await page.waitForFunction(()=>!document.querySelector('[data-service-state=midi]')?.classList.contains('is-closed'));assert(await action('new').isEnabled());assert((await choose('soir').textContent()).includes('Fermé'));const coverage=(day,svc)=>f.closures.some(c=>c.active&&c.first_day<=day&&c.last_day>=day&&['tous',svc].includes(c.service));assert(!coverage(DAY,'midi')&&coverage(DAY,'soir')&&coverage('2026-11-22','midi')&&coverage('2026-11-24','midi'));result.etapes.push('REOUVERTURE_UN_JOUR_SERVICE_PERIODE_ET_AUTRE_SERVICE_PRESERVES');
 stage='MENU_DATES_WEBKIT';await page.locator('.sfPilotMore summary').tap();await page.locator('[data-pilot-action=service-closures]').tap();for(const size of [{width:1024,height:768},{width:1024,height:480}]){await page.setViewportSize(size);for(const name of ['first','last']){const field=page.locator('#sf93ClosureForm [name='+name+']');await field.scrollIntoViewIfNeeded();await field.fill('2026-12-24');const r=await field.evaluate(n=>{const r=n.getBoundingClientRect(),p=n.closest('label').getBoundingClientRect();return {width:r.width,parent:p.width,left:r.left,pl:p.left,right:r.right,pr:p.right,scroll:n.closest('.sf93-closure-panel').scrollWidth,client:n.closest('.sf93-closure-panel').clientWidth};});assert(r.width<=r.parent+1&&r.left>=r.pl-1&&r.right<=r.pr+1&&r.scroll<=r.client+1,JSON.stringify(r));}}await page.setViewportSize({width:1024,height:768});await page.locator('.sf93-closure-panel').evaluate(n=>n.scrollTop=0);await page.screenshot({path:path.join(OUT,'periodes-dates-'+engine+'-1024x768.png')});await action('closures-close').tap();result.etapes.push('MENU_PERIODES_DATES_SANS_DEBORDEMENT_HAUTEURS_768_ET_480');
 stage='AUJOURDHUI_BROUILLON';const plan=await page.locator('[name=servicePlan]').inputValue();await page.locator('[name=day]').fill('2026-11-25');await choose('soir').tap();await action('new').tap();await page.locator('#sf93BookingForm [name=name]').fill('Brouillon fictif conservé');await action('today').tap();await page.locator('.sf97-dialog [data-dialog-cancel]').tap();assert.equal(await page.locator('#sf93BookingForm [name=name]').inputValue(),'Brouillon fictif conservé');assert.equal(await page.locator('[name=day]').inputValue(),'2026-11-25');await action('today').tap();await accept();await page.waitForFunction(()=>document.querySelector('[name=day]')?.value==='2026-11-23'&&!document.querySelector('#sf93BookingForm'));assert.equal(await choose('tous').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('[name=servicePlan]').inputValue(),plan);assert.equal(JSON.stringify(f.b.state.data),f.baseline);assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);await page.screenshot({path:path.join(OUT,'aujourdhui-'+engine+'-1024x768.png')});result.etapes.push('AUJOURDHUI_BRUXELLES_TOUS_PLAN_CONSERVE_BROUILLON_PROTEGE');result.resultat='PASS';return;
 }
 if(process.env.STOPFLOW_BOOKING_PLACEMENT_ONLY==='1'){
 stage='CORDES_DE_RESERVATION';
 const rope=page.locator('.sf93-plan .sf93-rope');
 const checkRope=async ids=>{
  // The form closes before the refreshed day arrives.
  await page.locator('#sf93Service [role=status]').filter({hasText:'Chargement du service'}).waitFor({state:'hidden'});
  assert.equal(await rope.count(),1);
  assert.deepEqual(await rope.evaluate(n=>[n.dataset.from,n.dataset.to].sort()),[...ids].sort());
  assert(await rope.locator('*').evaluateAll(ns=>ns.length>0&&ns.every(n=>getComputedStyle(n).pointerEvents==='none')));
 };
 await checkRope(f.group.table_ids);
 await action('period').filter({hasText:'Soir'}).tap();
 assert.equal(await rope.count(),0); // The saved combination exists but is not occupied.
 await action('period').filter({hasText:'Tous'}).tap();
 await checkRope(f.group.table_ids);
 result.etapes.push('CORDES_SELON_SERVICE_SANS_INTERCEPTION_TACTILE');
 stage='DISPOSITION_DU_SERVICE';
 {
  const tbl=page.locator('[data-service-table="'+f.table('2').id+'"]'),cord=rope.locator('.sf93-rope-core');
  const startPlan=await tbl.getAttribute('transform'),members=JSON.stringify(f.rows),base=JSON.stringify(f.b.state.data.elements);
  const oldWrites=f.calls.filter(n=>['reservations_service_confirm','reservations_service_plan_save'].includes(n)).length;
  const seven=page.locator('[data-service-table="'+f.table('7').id+'"] .sf93-table-top');
  const svg=page.locator('svg[data-sf127-camera]');
  const frame=()=>svg.evaluate(async el=>{
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const rect=n=>{const b=n.getBoundingClientRect();return [b.x,b.y,b.width,b.height]};
   const m=el.querySelector('[data-service-zone] > g').getScreenCTM();
   return [...rect(el),m.a,m.d,m.e,m.f];
  });
  async function unchanged(ref){
   const now=await frame();
   assert(now.every((v,i)=>Math.abs(v-ref[i])<.01),'Cadrage modifié '+JSON.stringify({ref,now}));
  }
  // A map-sized lock icon used to enlarge the button over table 25 on desktop.
  async function checkLockBounds(editing){
   await frame();
   const info=await action(editing?'layout-lock':'layout-open').evaluate((button,tableId)=>{
    const rect=n=>n.getBoundingClientRect();
    const bar=rect(button.closest('.sf93-floor-heading')),btn=rect(button),icon=rect(button.querySelector('svg'));
    const room=button.closest('.sf93-floor-panel'),plan=rect(room.querySelector('.sf93-plan'));
    const table=room.querySelector('[data-service-table="'+tableId+'"]');
    const t=rect(table.querySelector('.sf93-table-top'));
    const inside=(inner,outer)=>inner.top>=outer.top-.5&&inner.bottom<=outer.bottom+.5&&inner.left>=outer.left-.5&&inner.right<=outer.right+.5;
    const controls=[...room.querySelectorAll('.sf126-btn')].map(rect);
    return {width:innerWidth,buttonHeight:btn.height,iconSize:[icon.width,icon.height],contained:inside(icon,btn)&&controls.every(b=>inside(b,bar)&&b.bottom<=plan.top+.5),
     clear:controls.every(b=>b.right<=t.left||b.left>=t.right||b.bottom<=t.top||b.top>=t.bottom)};
   },f.table('25').id);
   assert(info.contained&&info.clear&&info.buttonHeight===44&&info.iconSize.every(n=>n===20),'Dimensions du cadenas '+JSON.stringify(info));
   result.etapes.push('CADENAS_DANS_BANDEAU_TABLE_25_DEGAGEE_'+info.width+'_'+(editing?'OUVERT':'FERME'));
  }
  // Tous stays locked. Its single lock explains how to select a service.
  stage='CADENAS_TOUS_INFORMATION';
  const explain=async mode=>{
   const initial=await frame(),writeCount=f.calls.filter(n=>n==='reservations_service_positions_save').length;
   const lock=action('layout-open'),info=page.locator('dialog.sf126-info');
   assert.equal(await lock.count(),1);
   await checkLockBounds(false);
   assert.equal(await page.locator('[data-service-action="period"][data-id="tous"]').getAttribute('aria-pressed'),'true');
   await lock.locator('svg')[mode]();
   await info.waitFor({state:'visible'});
   assert.equal((await info.locator('h2 svg').boundingBox()).height,20);
   assert.match(await info.textContent(),/Plan verrouillé.*Tous.*Midi.*Soir.*cadenas/);
   assert.equal(await page.locator('[data-sf126-surface]').count(),0);
   assert.equal(await page.locator('[data-service-action="period"][data-id="tous"]').getAttribute('aria-pressed'),'true');
   await info.getByRole('button',{name:'Compris',exact:true})[mode]();await info.waitFor({state:'detached'});
   await unchanged(initial);
   assert.equal(f.calls.filter(n=>n==='reservations_service_positions_save').length,writeCount);
  };
  if(engine==='chromium'){
   await page.setViewportSize({width:1360,height:810});
   await explain('click');
   result.etapes.push('TOUS_CADENAS_EXPLIQUE_MIDI_SOIR_SANS_CHANGER_DE_SERVICE');
   stage='CADENAS_SOIR_SOURIS';
   await action('period').filter({hasText:'Soir'}).click();
   await checkLockBounds(false);
   await action('layout-open').locator('svg').click();
   await page.locator('[data-sf126-surface]').waitFor();
   assert.match(await action('layout-lock').getAttribute('aria-label'),/soir/);
   await checkLockBounds(true);
   for(const noCapture of [false,true]){
    const still=await frame(),rect=await seven.boundingBox();
    if(noCapture)await svg.evaluate(el=>{
     el.closest('.sf93-plan').setPointerCapture=()=>{throw new DOMException('Test','NotFoundError')};
    });
    const center={x:rect.x+rect.width/2,y:rect.y+rect.height/2};
    await page.mouse.move(center.x,center.y);await page.mouse.down();
    await page.mouse.move(center.x+rect.width*.8,center.y,{steps:5});await page.mouse.up();
    assert((await seven.boundingBox()).x>rect.x+rect.width*.5,'Table 7 déplacée à la souris');
    await unchanged(still);
    await action('layout-undo').click();
    assert(Math.abs((await seven.boundingBox()).x-rect.x)<.1);
   }
   await action('layout-lock').click();await action('period').filter({hasText:'Tous'}).click();
   result.etapes.push('SOIR_SOURIS_TABLE_MOBILE_AVEC_ET_SANS_CAPTURE');
   stage='CADENAS_TOUS_TACTILE_ETROIT';
   await page.setViewportSize({width:900,height:768});
   await explain('tap');
   await action('period').filter({hasText:'Midi'}).tap();
   await action('layout-open').tap();await page.locator('[data-sf126-surface]').waitFor();
   assert.match(await action('layout-lock').getAttribute('aria-label'),/midi/);
   await checkLockBounds(true);
   const still=await frame(),rect=await seven.boundingBox(),input=await ctx.newCDPSession(page);
   const moveTouch=(type,dx)=>input.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:type==='End'?[]:[{x:rect.x+rect.width/2+dx,y:rect.y+rect.height/2,id:31}]});
   await moveTouch('Start',0);await moveTouch('Move',rect.width*.8);await moveTouch('End',0);
   assert((await seven.boundingBox()).x>rect.x+rect.width*.5,'Déplacement sur écran tactile étroit');
   await unchanged(still);await input.detach();
   const covered=await action('layout-undo').evaluate(b=>{
    const rect=n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round)};
    const r=b.getBoundingClientRect(),at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return b.contains(at)?null:[rect(b),rect(b.parentElement),rect(b.closest('.sf93-floor-heading')),at?.tagName,window.visualViewport?.scale];
   });
   assert.equal(covered,null,'Bouton annuler accessible '+JSON.stringify(covered));
   await action('layout-undo').tap();
   await page.setViewportSize({width:390,height:844});await checkLockBounds(true);
   await page.setViewportSize({width:1024,height:768});await checkLockBounds(true);
   result.etapes.push('TOUS_EXPLICATION_PUIS_MIDI_DEPLACEMENT_TACTILE_900');
  }else{
   await explain('tap');await action('period').filter({hasText:'Midi'}).tap();await action('layout-open').tap();
  }
  stage='DISPOSITION_DU_SERVICE';
  async function checkView(editing){
   if(engine!=='chromium')return;
   const input=await ctx.newCDPSession(page);
   const send=(type,...ps)=>input.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:ps.map(({x,y},i)=>({x,y,id:i+11}))});
   const shift=(p,x,y=0)=>({x:p.x+x,y:p.y+y});
   const read=()=>svg.evaluate(el=>el.getAttribute('viewBox').split(' ').map(Number));
   const coords=p=>svg.evaluate((el,p)=>{const a=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM().inverse());return [a.x,a.y]},p);
   const tables=()=>page.locator('[data-service-table]').evaluateAll(els=>els.map(e=>e.dataset.serviceTable+e.getAttribute('transform')).sort());
   const base=await read(),positions=await tables(),r=await seven.boundingBox();
   const a={x:r.x+r.width/2,y:r.y+r.height/2},m=shift(a,20),before=await coords(m);
   await send('Start',a,shift(a,40));await send('Move',shift(a,-20),shift(a,60));await send('End');
   const zoom=await read(),after=await coords(m);
   if(editing)assert.deepEqual(zoom,base,'Zoom figé pendant les déplacements');
   else assert(Math.abs(base[2]/zoom[2]-2)<.08,'Pincement autour de la table 7');
   assert(Math.hypot(before[0]-after[0],before[1]-after[1])<4,'Point de zoom stable');
   const freePoint=()=>svg.evaluate(el=>{
    const r=el.getBoundingClientRect();
    for(let x=r.x+r.width*.2;x<r.right-55;x+=10)for(let y=r.y+r.height*.2;y<r.bottom-45;y+=10){
     const free=([dx,dy])=>{const n=document.elementFromPoint(x+dx,y+dy);return n&&el.contains(n)&&!n.closest('[data-service-table]')};
     if([[0,0],[6,0],[-6,0],[0,6],[0,-6]].every(free))return {x,y};
    }
   });
   const blank=await freePoint();assert(blank);
   await send('Start',blank);await send('Move',shift(blank,40,25));await send('End');
   const panned=await read();
   if(editing)assert.deepEqual(panned,base,'Fond figé pendant les déplacements');
   else assert(panned[0]<zoom[0]-5&&panned[1]<zoom[1]-5);
   assert.deepEqual(await tables(),positions);assert.equal(await page.locator('.sf93-placement').count(),0);
   if(editing){
    for(const actionName of ['plan-center','plan-zoom-in','plan-zoom-out','expand-plan'])assert(await action(actionName).isDisabled());
    await page.mouse.move(blank.x,blank.y);await page.mouse.wheel(0,-120);
    await page.mouse.down();await page.mouse.move(blank.x+30,blank.y+20);await page.mouse.up();
    assert.deepEqual(await read(),base);
    assert(await action('layout-undo').isDisabled());
    const region=await svg.boundingBox(),edge={x:region.x+3,y:region.y+3};
    await send('Start',a);await send('Move',edge);await send('End');
    const left=await seven.boundingBox();
    assert(left.x>=region.x&&left.x<region.x+14&&left.y>=region.y&&left.y<region.y+14,'Deux bords du fond accessibles');
    await action('layout-undo').tap();assert.deepEqual(await tables(),positions);
   }else{
    // Navigate before opening the lock, then move one table in this precise view.
    const magnified=await frame();
    await action('layout-open').tap();await unchanged(magnified);
    assert.deepEqual(await read(),panned);
    // Panning moved the tables under the old screen coordinates.
    const emptyNow=await freePoint();assert(emptyNow);
    await send('Start',emptyNow);await send('Move',shift(emptyNow,35,20));await send('End');
    await unchanged(magnified);assert.deepEqual(await tables(),positions);
    assert(await action('layout-undo').isDisabled());
    const table=await seven.boundingBox();
    const grab={x:table.x+table.width/2,y:table.y+table.height/2};
    await send('Start',grab);await send('Move',shift(grab,32));await send('End');
    assert((await seven.boundingBox()).x>table.x+16);
    await unchanged(magnified);await action('layout-undo').tap();
    assert.deepEqual(await tables(),positions);
    await action('layout-lock').tap();await action('layout-open').waitFor();
    await unchanged(magnified);
    assert.deepEqual(await read(),panned);assert(await action('plan-center').isEnabled());
    await action('plan-center').tap();assert.deepEqual(await read(),base);
   }
   await input.detach();
   result.etapes.push(editing?'CADENAS_OUVERT_VUE_FIXE_TACTILE_SOURIS_ET_BORDS':'CADENAS_FERME_ZOOM_PAN_PUIS_DEPLACEMENT_TABLE_CADRAGE_CONSTANT');
  }
  await checkView(true);
  const firstCord=await cord.getAttribute('points');
  const start=await tbl.evaluate(el=>{const r=el.querySelector('.sf93-table-top').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,scale:el.getScreenCTM().a}});
  const end={x:start.x+start.scale*87,y:start.y-start.scale*27};
  const move=async e=>page.mouse.move(e.x,e.y);
  if(engine==='chromium'){
   const touchLayout=await ctx.newCDPSession(page);
   const finger=(type,p)=>touchLayout.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p.x,y:p.y,id:8}]:[]});
   await finger('touchStart',start);await finger('touchMove',end);
   await page.waitForFunction(old=>document.querySelector('.sf93-rope-core')?.getAttribute('points')!==old,firstCord);
   await finger('touchEnd');await touchLayout.detach();
  }else{
   await move(start);await page.mouse.down();await move(end);await page.mouse.up();
  }
  assert.notEqual(await cord.getAttribute('points'),firstCord);
  const moved=await tbl.getAttribute('transform');assert.notEqual(moved,startPlan);
  const beforeSave=await frame();
  await action('layout-lock').tap();await action('layout-open').waitFor();
  assert.equal(await tbl.getAttribute('transform'),moved);
  await unchanged(beforeSave);
  await checkView(false);
  await action('period').filter({hasText:'Soir'}).tap();assert.equal(await tbl.getAttribute('transform'),startPlan);
  await action('period').filter({hasText:'Midi'}).tap();assert.equal(await tbl.getAttribute('transform'),moved);
  await action('layout-open').tap();await action('layout-original').tap();
  await action('layout-lock').tap();await action('layout-open').waitFor();
  assert.equal(await tbl.getAttribute('transform'),startPlan);
  assert.equal(JSON.stringify(f.rows),members);assert.equal(JSON.stringify(f.b.state.data.elements),base);
  assert.equal(f.calls.filter(n=>['reservations_service_confirm','reservations_service_plan_save'].includes(n)).length,oldWrites);
  assert.equal(f.calls.filter(n=>n==='reservations_service_positions_save').length,2);
  if(engine==='chromium'){
   // Separate profiles cannot share BroadcastChannel or local storage.
   // Their only common state is the intercepted, synthetic RPC fixture.
   stage='SYNCHRONISATION_DEUX_APPAREILS';
   const other=await browser.newContext({viewport:{width:1360,height:810},hasTouch:true,locale:'fr-BE',serviceWorkers:'block'});
   await intercept(other);
   const peer=await other.newPage();
   peer.setDefaultTimeout(12000);
   peer.on('pageerror',e=>errors.push('AUTRE_APPAREIL_'+e.name));
   await openRoom(peer);
   stage='RECEPTION_PLAN_VERROUILLE';
   const peerAction=n=>peer.locator('[data-service-action="'+n+'"]');
   const peerTable=peer.locator('[data-service-table="'+f.table('2').id+'"]');
   await peerAction('period').filter({hasText:'Midi'}).tap();
   assert.equal(await peerTable.getAttribute('transform'),startPlan);
   const change=async original=>{
    await peerAction('layout-open').tap();
    await peer.locator('[data-sf126-surface]').waitFor();
    if(original)await peerAction('layout-original').tap();
    else await peerTable.press('Shift+ArrowRight');
    const value=await peerTable.getAttribute('transform');
    await peerAction('layout-lock').tap();
    await peerAction('layout-open').waitFor();
    return value;
   };
   const received=value=>page.waitForFunction(({id,value})=>
    document.querySelector('[data-service-table="'+id+'"]')?.getAttribute('transform')===value,
    {id:f.table('2').id,value},{timeout:13000});
   const originalList=await page.locator('#sf93Service [name="search"]').elementHandle();
   const dayReads=()=>f.calls.filter(n=>n==='reservations_service_day').length;
   const before=dayReads();
   const first=await change(false);
   assert.notEqual(first,startPlan);
   await received(first);
   assert(await originalList.evaluate(el=>el.isConnected));
   assert.equal(dayReads(),before);
   await checkRope(f.group.table_ids);
   stage='CONFLIT_DEUX_APPAREILS';
   await action('layout-open').tap();
   await action('layout-original').tap();
   const second=await change(false);
   assert.notEqual(second,first);
   await page.waitForFunction(()=>document.querySelector('.sf93-drag-hint')?.textContent.includes('changé ailleurs'));
   assert.equal(await tbl.getAttribute('transform'),startPlan);
   assert(await action('layout-lock').isDisabled());
   assert.equal(f.calls.filter(n=>n==='reservations_service_positions_save').length,4);
   await action('layout-cancel').tap();await accept();
   await received(second);
   stage='RETOUR_PLAN_INITIAL_DISTANT';
   assert.equal(await change(true),startPlan);
   await received(startPlan);
   assert.equal(f.calls.filter(n=>n==='reservations_service_positions_save').length,5);
   assert.equal(JSON.stringify(f.rows),members);assert.equal(JSON.stringify(f.b.state.data.elements),base);
   await other.close();
   result.etapes.push('DEUX_APPAREILS_PLAN_AUTOMATIQUE_CONFLIT_BROUILLON_PROTEGE_RETOUR_PLAN_INITIAL');
  }
  await action('period').filter({hasText:'Tous'}).tap();
  result.etapes.push('CADENAS_SERVICE_CORDE_EN_DIRECT_MIDI_SOIR_RESTAURATION_SANS_CHANGER_PLACEMENTS');
 }
 stage='SELECTION_FORMULAIRE';await action('period').filter({hasText:'Midi'}).tap();await action('new').tap();for(const [n,v] of Object.entries({phone:'0470000001',name:'Fictif choix initial',covers:'2'}))await page.locator('#sf93BookingForm [name='+n+']').fill(v);await page.locator('#sf93BookingForm [name=arrival]').selectOption('15:00');await action('form-placement').tap();const free=f.table('7');await page.locator('[data-service-table="'+free.id+'"]').tap();assert((await page.locator('.sf93-selection-chips').textContent()).includes('Table 7'));await page.locator('#sf93BookingForm button[type=submit]').tap();await page.waitForFunction(()=>!document.querySelector('#sf93BookingForm'));assert.deepEqual(f.rows.find(b=>b.contact_name==='Fictif choix initial').member_table_ids,[free.id]);result.etapes.push('CHOIX_FORMULAIRE_ENREGISTRE_ET_RELU');
 const groupBooking=f.rows.find(b=>b.contact_name==='Essai Équipe D'),source=groupBooking.member_table_ids[0],retained=groupBooking.member_table_ids[1],destination=f.table('8');
 await page.evaluate(()=>{window.__dragTrace=[];for(const n of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','contextmenu'])document.addEventListener(n,e=>{window.__dragTrace.push({type:n,target:e.target.closest?.('[data-booking-grip]')?.dataset.bookingGrip||e.target.tagName,trusted:e.isTrusted,pointer:e.pointerId});if(window.__dragTrace.length>30)window.__dragTrace.shift();},true)});const touch=engine==='chromium'?await ctx.newCDPSession(page):null;const grip=id=>page.locator('[data-booking-grip="'+id+'"]');
 async function touchDrag(from,to,{hold=true,cancel=false,outside=false,upOutside=false}={}){await page.waitForTimeout(550);const a=await grip(from).boundingBox(),b=to?await page.locator('[data-service-table="'+to+'"]').boundingBox():null;assert(a);const start={x:a.x+a.width/2,y:a.y+a.height/2},end=outside?{x:2,y:2}:b?{x:b.x+b.width/2,y:b.y+b.height/2}:start;if(touch)await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:start.x,y:start.y,id:44}]});else await grip(from).dispatchEvent('pointerdown',{pointerId:44,pointerType:'touch',isPrimary:true,button:0,buttons:1,clientX:start.x,clientY:start.y});if(hold)await page.waitForTimeout(570);if(touch)await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:end.x,y:end.y,id:44}]});else await page.locator('#sf93Service').dispatchEvent('pointermove',{pointerId:44,pointerType:'touch',isPrimary:true,button:0,buttons:1,clientX:end.x,clientY:end.y});if(to&&!outside&&hold&&!cancel){if(!await page.locator('.sf93-drop-target').count())throw Error('GESTURE_TRACE '+JSON.stringify(result.gesture=await page.evaluate(({start,end})=>({startHit:document.elementFromPoint(start.x,start.y)?.closest?.('[data-booking-grip]')?.dataset.bookingGrip,endHit:document.elementFromPoint(end.x,end.y)?.closest?.('[data-service-table]')?.dataset.serviceTable,hint:document.querySelector('.sf93-drag-hint')?.textContent,events:window.__dragTrace}),{start,end})));assert.equal(await page.locator('.sf93-drop-target').getAttribute('data-service-table'),to);}if(upOutside){const pointer=await page.evaluate(()=>window.__dragTrace.findLast(x=>x.type==='pointerdown')?.pointer);await page.locator('#sf93Service').dispatchEvent('pointerup',{pointerId:pointer,pointerType:'touch',isPrimary:true,button:0,buttons:0,clientX:2,clientY:2});}if(touch)await touch.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});else if(!upOutside)await page.locator('#sf93Service').dispatchEvent(cancel?'pointercancel':'pointerup',{pointerId:44,pointerType:'touch',isPrimary:true,button:0,buttons:0,clientX:end.x,clientY:end.y});await page.waitForTimeout(550);}
 stage='GESTES_ABANDONNES';let writes=f.calls.filter(x=>x==='reservations_service_confirm').length;await touchDrag(source,destination.id,{hold:false});assert.equal(await page.locator('.sf93-placement').count(),0);await touchDrag(source,destination.id,{cancel:true});assert.equal(await page.locator('.sf93-placement').count(),0);await touchDrag(source,null,{outside:true});assert.equal(await page.locator('.sf93-placement').count(),0);await touchDrag(source,destination.id,{upOutside:true});assert.equal(await page.locator('.sf93-placement').count(),0);assert.equal(f.calls.filter(x=>x==='reservations_service_confirm').length,writes);result.etapes.push('GESTE_COURT_ANNULE_HORS_DESTINATION_SANS_ECRITURE');
 stage='GLISSER_JUMELAGE_ZOOM';await action('plan-zoom-in').tap();await touchDrag(source,destination.id);assert.equal(f.calls.filter(x=>x==='reservations_service_confirm').length,writes);assert((await page.locator('.sf93-new-selection').textContent()).includes('8'));assert.equal(await page.locator('.sf93-selection-chips span').count(),2);await page.screenshot({path:path.join(OUT,'glisser-placement-'+engine+'-1024x768.png')});await action('placement-confirm').tap();await page.waitForFunction(()=>!document.querySelector('.sf93-placement'));assert.deepEqual([...f.rows.find(b=>b.id===groupBooking.id).member_table_ids].sort(),[retained,destination.id].sort());result.etapes.push('GLISSER_ZOOME_PROPOSE_PUIS_REMPLACE_SOURCE_SEULE_ET_RELIT');
 await checkRope([retained,destination.id]);
 result.etapes.push('CORDE_SUIT_LE_PLACEMENT_CONFIRME');
 stage='TABLE_PARTAGEE_CHOIX_RESERVATION';await action('plan-center').tap();await action('period').filter({hasText:'Midi'}).tap();const shared=f.table('4'),first=f.rows.find(b=>b.contact_name==='Essai Équipe A');f.rows.push({...structuredClone(first),id:crypto.randomUUID(),contact_name:'Autre partage fictif'});await action('refresh').tap();await page.waitForFunction(()=>!document.querySelector('#sf93Service')?.textContent.includes('Chargement du service'));await touchDrag(shared.id,null);assert.equal(await action('drag-choose').count(),2);const chosen=f.rows.find(b=>b.contact_name==='Autre partage fictif');await action('drag-choose').filter({hasText:chosen.contact_name}).tap();await touchDrag(shared.id,f.table('9').id);await action('placement-close').tap();assert.deepEqual(f.rows.find(b=>b.id===chosen.id).member_table_ids,[shared.id]);assert.equal(f.calls.filter(x=>x==='reservations_service_confirm').length,writes+1);await page.locator('[data-service-action=select][data-id="'+first.id+'"]').first().tap();await touchDrag(shared.id,null);assert.equal(await action('drag-choose').count(),2);await action('close-detail').tap();result.etapes.push('SOURCE_PARTAGEE_CHOIX_EXPLICITE_ET_ABANDON_SANS_ECRITURE');
 stage='PARTAGE_CONFIRMATION_UNIQUE';await touchDrag(destination.id,shared.id);const beforeShare=f.calls.filter(x=>x==='reservations_service_confirm').length;await action('placement-confirm').tap();await page.locator('.sf97-dialog [data-dialog-cancel]').tap();assert.equal(f.calls.filter(x=>x==='reservations_service_confirm').length,beforeShare);assert(await page.locator('.sf93-placement').isVisible());await action('placement-confirm').tap();await accept();await page.waitForFunction(()=>!document.querySelector('.sf93-placement'));assert.deepEqual([...f.rows.find(b=>b.id===groupBooking.id).member_table_ids].sort(),[retained,shared.id].sort());result.etapes.push('PARTAGE_REFUSE_SANS_ECRITURE_PUIS_CONFIRMATION_EXPLICITE');
 assert.equal(JSON.stringify(f.b.state.data),f.baseline);assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);result.etapes.push('GEOMETRIE_IDENTIFIANTS_ET_DROITS_INCHANGES');result.resultat='PASS';return;
 }
 await action('period').filter({hasText:'Midi'}).tap();const overlaps=await page.locator('.sf93-table.reserved').evaluateAll(ns=>ns.map(t=>{const a=t.querySelector('.sf93-table-number').getBBox(),b=t.querySelector('.sf93-table-guest').getBBox(),c=t.querySelector('.sf93-table-party').getBBox();const d=t.querySelector('.sf93-table-capacity').getBBox();return {capacityTop:d.y,capacityBottom:d.y+d.height,numberBottom:a.y+a.height,nameTop:b.y,nameBottom:b.y+b.height,partyTop:c.y};}).filter(x=>x.numberBottom>x.capacityTop||x.capacityBottom>x.nameTop||x.nameBottom>x.partyTop));assert.equal(overlaps.length,0,JSON.stringify(overlaps));if(!employee){await page.screenshot({path:path.join(OUT,'service-'+engine+'-1024x768.png')});await page.screenshot({path:path.join(OUT,'service-'+engine+'-1024x768.jpg'),type:'jpeg',quality:55});}
 result.surface=await page.evaluate(()=>{const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,ratio:r.width*r.height/(innerWidth*innerHeight)};};const svg=document.querySelector('.sf93-plan svg').getBoundingClientRect();return {navigation:box('#sfPilotToolbar'),commandes:box('.sf93-toolbar'),liste:box('.sf93-reservations'),plan:box('.sf93-floor'),svg:box('.sf93-plan'),outside:document.documentElement.scrollWidth>innerWidth+1,objectsOutside:[...document.querySelectorAll('[data-service-table],[data-mark]')].filter(n=>{const r=n.getBoundingClientRect();return r.left<svg.left-1||r.right>svg.right+1||r.top<svg.top-1||r.bottom>svg.bottom+1;}).length};});assert(result.surface.plan.ratio>.55);assert(result.surface.liste.width/(result.surface.liste.width+result.surface.plan.width)>=.28&&result.surface.liste.width/(result.surface.liste.width+result.surface.plan.width)<=.30);assert(!result.surface.outside);assert.equal(result.surface.objectsOutside,0);const collisions=await page.locator('[data-service-table],[data-mark]').evaluateAll(ns=>ns.flatMap((n,i)=>{const a=n.getBoundingClientRect();return ns.slice(i+1).filter(m=>{const b=m.getBoundingClientRect();return Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;}).map(m=>[n.dataset.serviceTable||n.dataset.mark,m.dataset.serviceTable||m.dataset.mark]);}));assert.deepEqual(collisions,[]);assert.equal(await page.locator('.sf93-booking').count(),5);for(const n of await page.locator('.sf93-booking').all()){const r=await n.boundingBox();assert(r.y+r.height<=768,JSON.stringify({y:r.y,height:r.height,bottom:r.y+r.height}));const cols=await n.evaluate(row=>{const a=row.querySelector('.sf93-booking-time').getBoundingClientRect(),b=row.querySelector('.sf93-booking-name').getBoundingClientRect();return {timeRight:a.right,nameLeft:b.left};});assert(cols.timeRight+2<=cols.nameLeft,JSON.stringify(cols));}result.etapes.push('PROPORTIONS_ET_28_OBJETS_VISIBLES_5_RESERVATIONS');if(employee){assert.equal(await action('editor').count(),0);assert.equal(await page.locator('#sfPilotTeamButton').count(),0);assert(await action('new').isVisible());await page.locator('.sfPilotMore summary').tap();assert(await page.locator('[data-pilot-action=profile]').isVisible());assert(await page.locator('[data-pilot-action=logout]').isVisible());assert.equal(f.calls.filter(n=>n.includes('save')).length,0);assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);result.etapes.push('EMPLOYE_SANS_EDITEUR_NI_EQUIPE_RESERVATION_ACCESSIBLE');result.resultat='PASS';return;}
 stage='RECHERCHE_ET_SELECTION';await page.locator('[name=search]').fill('Équipe B');assert.equal(await page.locator('.sf93-booking').count(),1);await page.locator('[name=search]').fill('table 31');assert.equal(await page.locator('.sf93-booking').count(),1);await page.locator('[name=search]').fill('');const groupRow=f.rows.find(r=>r.member_table_ids.length===2);await page.locator('[data-service-action=select][data-id="'+groupRow.id+'"]').tap();assert.equal(await page.locator('.sf93-table.selected').count(),2);assert(await action('edit').isVisible());assert(await action('cancel').isVisible());await action('booking-detail').tap();await action('close-detail').tap();assert.equal(await page.locator('[name=planTime]').count(),0);assert.equal(await page.locator('[data-service-table="'+f.table('4').id+'"]').getAttribute('data-occupied'),'true');assert.equal(await page.locator('[data-service-table="'+f.table('26').id+'"]').getAttribute('data-occupied'),'false');result.etapes.push('RECHERCHE_SELECTION_JUMELAGE_DETAIL');
 stage='DATE_ET_ANCIEN_PLAN';await action('next-day').tap();await page.waitForFunction(()=>document.querySelector('[name=dayDisplay]')?.value==='24/11/2026'&&document.querySelectorAll('.sf93-booking').length===1);assert.equal(await page.locator('.sf93-booking').count(),1);await page.locator('[data-service-action=select]').tap();assert.equal(await page.locator('[name=servicePlan]').inputValue(),f.room.id);assert(await page.getByText('Autre plan fictif',{exact:true}).isVisible());assert.equal(await action('presence').count(),0);await action('booking-detail').tap();assert.equal(f.calls.filter(n=>n==='reservations_service_save').length,0);await action('close-detail').tap();await action('previous-day').tap();await page.waitForFunction(()=>document.querySelector('[name=dayDisplay]')?.value==='23/11/2026'&&document.querySelectorAll('.sf93-booking').length===5);await page.locator('[name=servicePlan]').selectOption(f.room.id);await action('period').filter({hasText:'Soir'}).tap();assert.equal(await page.locator('.sf93-booking').count(),2);await action('period').filter({hasText:'Tous'}).tap();assert.equal(await page.locator('.sf93-booking').count(),7);result.etapes.push('DATE_SERVICES_RESERVATION_ANCIEN_PLAN_CONSERVEE');
 stage='RESERVATION_FICTIVE';await page.locator('[name=search]').fill('Équipe A');await action('expand-plan').tap();await action('new').tap();for(const [name,value]of Object.entries({phone:'0470000001',name:'Essai créé dans Service',covers:'2'}))await page.locator('#sf93BookingForm [name="'+name+'"]').fill(value);await page.locator('[name=arrival]').selectOption('16:30');await page.locator('[name=note]').fill('Note saisie dans le formulaire');await page.screenshot({path:path.join(OUT,'formulaire-bas-'+engine+'-1024x768.png')});await page.locator('#sf93BookingForm').evaluate(n=>n.scrollTop=0);await page.screenshot({path:path.join(OUT,'formulaire-'+engine+'-1024x768.png')});const overflow=await page.locator('#sf93BookingForm').evaluate(n=>({scroll:n.scrollWidth,client:n.clientWidth,fields:[...n.querySelectorAll('input,select,textarea')].some(x=>x.getBoundingClientRect().right>n.getBoundingClientRect().right+1)}));assert(overflow.scroll<=overflow.client+1&&!overflow.fields);await page.locator('#sf93BookingForm [type=submit]').tap();await page.getByText('Réservation enregistrée et relue.',{exact:true}).waitFor();assert.equal(f.rows.filter(r=>r.contact_name==='Essai créé dans Service').length,1);await page.getByText('Essai créé dans Service',{exact:true}).waitFor();assert(await page.getByText('Essai créé dans Service',{exact:true}).isVisible());assert.equal(JSON.stringify(f.b.state.data),f.baseline);result.etapes.push('CREATION_ET_RELECTURE_SIMULEES_SANS_CHANGER_PLAN');
 stage='NOUVELLES_REGLES_SERVICE';assert(f.rows.find(x=>x.contact_name==='Essai créé dans Service').note==='Note saisie dans le formulaire');assert(await page.locator('.sf93-table-guest').count()>0);
 await action('period').filter({hasText:'Midi'}).tap();await action('new').tap();assert.equal(await page.locator('[name=arrival] option[value="16:30"]').count(),0);assert.equal(await page.locator('[name=arrival] option[value="19:00"]').count(),0);await action('close').tap();await action('period').filter({hasText:'Soir'}).tap();await action('new').tap();assert.equal(await page.locator('[name=arrival] option[value="16:30"]').count(),1);assert.equal(await page.locator('[name=arrival] option[value="16:00"]').count(),0);await action('close').tap();await action('period').filter({hasText:'Tous'}).tap();result.etapes.push('LIMITES_MIDI_SOIR_16H30_FORMULAIRE_SANS_DEBORDEMENT');
 async function reserve(name,arrival='19:00',covers='2'){await action('new').tap();for(const [field,value]of Object.entries({phone:'0470000001',name,covers}))await page.locator('#sf93BookingForm [name="'+field+'"]').fill(value);await page.locator('[name=arrival]').selectOption(arrival);await page.locator('#sf93BookingForm [type=submit]').tap();await page.waitForFunction(()=>!document.querySelector('#sf93BookingForm'));}
 f.groupNext();await reserve('Jumelage fictif confirmé','19:00','4');assert.equal(f.rows.find(x=>x.contact_name==='Jumelage fictif confirmé').member_table_ids.length,2);result.etapes.push('CONFIRMATION_JUMELAGE_AUTORISE_SIMULE');
 f.unplaceNext();await reserve('Réservation à placer','12:00');const unplaced=f.rows.find(x=>x.contact_name==='Réservation à placer');assert(unplaced.placement_state==='unplaced');await page.locator('[data-service-action=place][data-id="'+unplaced.id+'"]').tap();await page.locator('[data-service-table="'+f.table('4').id+'"]').tap();const before=f.calls.filter(n=>n==='reservations_service_confirm').length;await action('placement-confirm').tap();await page.locator('.sf97-dialog [data-dialog-cancel]').tap();assert.equal(f.calls.filter(n=>n==='reservations_service_confirm').length,before);assert(await page.locator('.sf93-new-selection').isVisible());await page.screenshot({path:path.join(OUT,'placement-'+engine+'-1024x768.png')});await action('placement-confirm').tap();await accept();await page.waitForFunction(()=>!document.querySelector('.sf93-placement'));assert.equal(f.rows.find(x=>x.id===unplaced.id).assignment_mode,'manual');assert(await page.locator('.sf93-multi').count()>0);await page.locator('[data-service-table="'+f.table('4').id+'"]').tap();assert(await page.locator('.sf93-table-booking').count()>=2);await action('close-detail').tap();result.etapes.push('A_PLACER_SELECTION_TACTILE_PARTAGE_EXPLICITE_DETAIL_MULTIPLE');
 stage='PRESENCE_ET_CONFIRMATIONS';await page.locator('[data-service-action=select][data-id="'+unplaced.id+'"]').tap();const writesBefore=f.calls.filter(n=>n==='reservations_cancel_booking').length;await action('cancel').tap();await page.locator('.sf97-dialog [data-dialog-cancel]').tap();assert.equal(f.calls.filter(n=>n==='reservations_cancel_booking').length,writesBefore);await action('cancel').tap();await page.keyboard.press('Escape');assert.equal(f.calls.filter(n=>n==='reservations_cancel_booking').length,writesBefore);
 await action('presence').tap();await accept();await page.getByText('Arrivée enregistrée.',{exact:true}).waitFor();await page.locator('.sf93-table.arrived').first().waitFor({state:'visible'});await action('presence').tap();await accept();await page.getByText('Départ enregistré. Les tables de cette réservation sont libérées.',{exact:true}).waitFor();assert.equal(f.rows.find(x=>x.id===unplaced.id).presence_state,'departed');assert.equal(await page.locator('[data-service-table="'+f.table('4').id+'"]').getAttribute('data-occupied'),'true');assert.equal(await action('presence').count(),0);result.etapes.push('ARRIVE_PARTI_PARTAGE_CONSERVE_ET_ANNULATION_ANNULEE_SANS_ECRITURE');
 stage='REMPLACEMENT_EXACT';await action('period').filter({hasText:'Midi'}).tap();await reserve('Remplacement fictif','12:30','6');const replacing=f.rows.find(x=>x.contact_name==='Remplacement fictif');await page.locator('[data-service-action=select][data-id="'+replacing.id+'"]').tap();await action('place').tap();for(const id of [...replacing.member_table_ids])await page.locator('[data-service-table="'+id+'"]').tap();for(const n of ['1','2','3'])await page.locator('[data-service-table="'+f.table(n).id+'"]').tap();await action('placement-confirm').tap();await accept();await page.waitForFunction(()=>!document.querySelector('.sf93-placement'));await page.locator('[data-service-action=select][data-id="'+replacing.id+'"]').tap();await action('place').tap();assert(await page.getByText('Tables actuelles : 1 + 2 + 3',{exact:true}).isVisible());await page.locator('[data-service-table="'+f.table('2').id+'"]').tap();await page.locator('[data-service-table="'+f.table('5').id+'"]').tap();assert(await page.getByText('Nouvelle sélection : 1 + 3 + 5',{exact:true}).isVisible());await page.screenshot({path:path.join(OUT,'placement-'+engine+'-1024x768.png')});await action('placement-close').tap();assert.deepEqual([...f.rows.find(x=>x.id===replacing.id).member_table_ids].sort(),['1','2','3'].map(n=>f.table(n).id).sort());await page.locator('[data-service-action=select][data-id="'+replacing.id+'"]').tap();await action('place').tap();await page.locator('[data-service-table="'+f.table('2').id+'"]').tap();await page.locator('[data-service-table="'+f.table('5').id+'"]').tap();await action('placement-confirm').tap();await accept();await page.waitForFunction(()=>!document.querySelector('.sf93-placement'));assert.deepEqual([...f.rows.find(x=>x.id===replacing.id).member_table_ids].sort(),['1','3','5'].map(n=>f.table(n).id).sort());result.etapes.push('REMPLACEMENT_EXACT_123_VERS_135_ANNULER_PRESERVE_INITIAL');
   await action('period').filter({hasText:'Soir'}).tap();await page.locator('.sfPilotMore summary').tap();await page.locator('[data-pilot-action=service-closures]').tap();assert.equal(await page.locator('#sf93ClosureForm [name=service]').inputValue(),'soir');assert.equal(await page.getByText('Anciens plans conservés').count(),0);await page.screenshot({path:path.join(OUT,'fermetures-'+engine+'-1024x768.png')});await page.locator('#sf93ClosureForm [type=submit]').tap();await page.getByText('Fermeture mise à jour et relue.',{exact:true}).waitFor();assert(await page.locator('.sf93-closed-watermark').isVisible());assert(await action('new').isDisabled());await page.locator('[data-service-action=toggle-service][data-id=soir]').tap();await accept();await page.waitForFunction(()=>!document.querySelector('.sf93-closed-watermark'));assert(await action('new').isEnabled());await action('period').filter({hasText:'Midi'}).tap();result.etapes.push('FERMETURE_REOUVERTURE_SANS_ANNULATION_FORMULAIRE_BLOQUE');
 // A reduced viewport represents the keyboard taking screen space, not a physical iPad test.
 await action('new').tap();await page.setViewportSize({width:1024,height:480});await page.locator('[name=phone]').focus();assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth));assert(await page.locator('#sf93BookingForm').evaluate(n=>n.scrollHeight>n.clientHeight&&n.scrollWidth<=n.clientWidth+1));await action('close').tap();await page.setViewportSize({width:1024,height:768});result.etapes.push('CLAVIER_HAUTEUR_REDUITE_DEFILEMENT_VERTICAL_SEUL');
 stage='NAVIGATION_REGROUPEE';await page.locator('#sf80NotificationBellDesktop').tap();await page.locator('#sf80NotificationModal').waitFor({state:'visible'});await page.locator('#sf80NotificationClose').tap();await page.locator('.sfPilotMore summary').tap();await page.locator('[data-pilot-action=profile]').tap();assert(await page.getByRole('dialog').isVisible());await page.getByRole('dialog').getByRole('button',{name:'Fermer'}).tap();await page.locator('.sfPilotMore summary').tap();await page.locator('[data-pilot-action=install]').tap();assert(await page.getByRole('dialog').isVisible());await page.getByRole('dialog').getByRole('button',{name:'Fermer'}).tap();await page.locator('.sfPilotMore summary').tap();await page.locator('[data-pilot-action=service-clients]').tap();
 const journal=page.locator('#sf123Directory'),entry=journal.locator('[data-client-id]').first();
 await entry.waitFor({state:'visible'});
 const search=journal.getByPlaceholder('Tél. / Nom');
 const verifyField=async()=>{
   const field=await search.boundingBox(),lens=await journal.locator('.sf123-bar label svg').boundingBox();
   assert.ok(field&&field.width>=100&&field.height>=44,'Champ de recherche accessible');
   assert.ok(lens&&lens.width<=20&&lens.height<=20,'Loupe indépendante du plan');
 };
 await verifyField();
 await search.fill('introuvable');await journal.getByText('Aucune fiche trouvée.').waitFor();
 await search.fill('elo');await entry.waitFor();await journal.getByRole('button',{name:'Filtrer'}).tap();
 await journal.locator('[data-order=newest]').tap();await entry.waitFor();
 assert.match(await entry.innerText(),/inconnue/);
 await journal.locator('.sf123-help').tap();await journal.getByRole('dialog').getByText(/Aucune suppression/).waitFor();
 await journal.getByRole('button',{name:'Fermer'}).tap();
 await page.setViewportSize({width:390,height:844});await verifyField();await search.fill('0147');await search.press('Enter');
 await entry.tap();await journal.locator('.sf123-reserve').waitFor();
 assert.equal(await journal.locator('.sf123-list').isVisible(),false);
 assert.ok(await journal.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
 await journal.locator('.sf123-back').tap();await entry.waitFor();
 await page.setViewportSize({width:1024,height:768});
 await action('service').tap();result.etapes.push('MENU_PROFIL_INSTALLATION_FICHES_CLIENTS');
 stage='EDITEUR_ET_BROUILLON';await action('editor').tap();assert(await page.locator('.sf94-editor').isVisible());assert.equal(await page.locator('[data-plan-name]').textContent(),'Restaurant & Taverne');assert.equal(await page.locator('[data-plan-item]').count(),28);const rect=await page.locator('.sf94-editor').boundingBox();assert.equal(rect.height,768);if(await page.evaluate(()=>!!window.stopflowFeedback?.active)){const bug=page.locator('.sf94-editor [data-fb-bug]');await bug.waitFor({state:'visible'});assert(await bug.evaluate(n=>{const r=n.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('[data-fb-bug]')===n;}));await bug.tap();await page.locator('#sf122Bug [data-fb=bug-cancel]').tap();await page.locator('#sf122Bug').waitFor({state:'detached'});assert(await page.locator('.sf94-editor').isVisible());}await page.locator('[data-plan-action=properties]').tap();await page.locator('[data-plan-item]').first().tap();const x=page.locator('[data-plan-field=x]');await x.fill(String(Number(await x.inputValue())+1));await x.press('Tab');await page.locator('[data-plan-action=exit]').tap();await accept();await action('editor').tap();assert(await page.getByText('Brouillon local retrouvé.',{exact:true}).isVisible());await page.locator('[data-plan-action=abandon]').tap();await accept();await page.locator('[data-plan-action=exit]').tap();assert.equal(JSON.stringify(f.b.state.data),f.baseline);result.etapes.push('EDITEUR_PLEINE_PAGE_BROUILLON_PRESERVE_AUCUNE_CREATION_DOUBLE');
 await page.setViewportSize({width:1440,height:900});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));await page.screenshot({path:path.join(OUT,'service-'+engine+'-1440x900.png')});result.etapes.push('ORDINATEUR_SANS_DEBORDEMENT');
 stage='POLICE_DEJAVU';await page.addStyleTag({content:'.sf93-table text{font-family:"DejaVu Sans",sans-serif!important}'});await page.evaluate(()=>document.fonts.ready);const fontOverlap=await page.locator('.sf93-table.reserved').evaluateAll(ns=>ns.filter(n=>{const b=c=>{const r=n.querySelector(c).getBBox();return {top:r.y,bottom:r.y+r.height};},a=b('.sf93-table-number'),c=b('.sf93-table-capacity'),d=b('.sf93-table-guest'),e=b('.sf93-table-party');return a.bottom>c.top||c.bottom>d.top||d.bottom>e.top;}));assert.equal(fontOverlap.length,0);result.etapes.push('POLICE_DEJAVU_QUATRE_LIGNES_SANS_CHEVAUCHEMENT');
 stage='ACCUEIL';await page.locator('[data-pilot-action=home]').tap();assert(await page.locator('#sf70Home').isVisible());assert.equal(f.calls.filter(n=>n==='reservations_save_table'||n==='reservations_save_room'||n==='reservations_service_plan_save').length,0);assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);result.etapes.push('ACCUEIL_DROITS_ET_PLAN_INCHANGES');result.resultat='PASS';
 }catch(e){summary.resultat='ECHEC';process.exitCode=1;result.resultat='ECHEC';result.erreur={etape:stage,type:e.name,message:e.message.slice(0,600)};result.ancetres=await page.evaluate(()=>['#app','#sf91Reservations','#sf93Service','.sf93-layout','.sf93-floor','.sf93-plan','.sf93-plan svg'].map(s=>{const n=document.querySelector(s),r=n?.getBoundingClientRect(),c=n&&getComputedStyle(n);return {selector:s,hidden:n?.classList.contains('hidden'),display:c?.display,visibility:c?.visibility,width:r?.width,height:r?.height,viewBox:n?.getAttribute('viewBox')};})).catch(()=>[]);result.page={dialogs:await page.locator('.sf97-dialog').allTextContents(),url:page.url(),title:await page.title(),login:await page.locator('#loginMessage').textContent().catch(()=>null),service:await page.locator('.sf93-status').textContent().catch(()=>null),jour:await page.locator('[name=dayDisplay]').inputValue().catch(()=>null),visible:await page.locator('.page:not(.hidden)').evaluateAll(ns=>ns.map(n=>n.id)).catch(()=>[]),rpc:f.calls.slice(-10)};await page.screenshot({path:path.join(OUT,'echec-service-'+engine+(employee?'-employe':'')+'.png')}).catch(()=>{});}
 finally{result.lectures_inattendues=[...unknown];await ctx.close();await browser.close();result.nettoyage='CONTEXTE_ET_NAVIGATEUR_FERMES';summary.tests.push(result);fs.writeFileSync(path.join(OUT,'resultat-'+engine+(employee?'-employe':'')+'.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));}}
module.exports={fixture};
if(require.main===module)(async()=>{for(const engine of (process.env.STOPFLOW_SERVICE_ENGINES||'chromium,webkit').split(',')){if(process.env.STOPFLOW_SERVICE_BILLING_ONLY==='1'){await scenario(engine,true);continue;}await scenario(engine);if(process.env.STOPFLOW_BOOKING_PLACEMENT_ONLY!=='1'&&process.env.STOPFLOW_SERVICE_CONTROLS_ONLY!=='1')await scenario(engine,true);}})().catch(e=>{summary.resultat='ECHEC';summary.erreur_type=e.name;process.exitCode=1;}).finally(()=>{fs.writeFileSync(path.join(OUT,'resultat.json'),JSON.stringify(summary,null,2));});

