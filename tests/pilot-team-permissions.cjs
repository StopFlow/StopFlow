'use strict';
// Exercise the shipped team form on a blank page. No login, network or real users.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=process.env.STOPFLOW_AUTH_DIRECTORY||path.resolve(__dirname,'..');
const out=process.env.STOPFLOW_TEAM_OUTPUT;
const read='temperatures.readings.use',manage='temperatures.equipment.manage',alias='temperatures.use';
const history='history.view',inventory='inventory.use';
async function run(browser) {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:'block'});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.abort());
  await page.setContent('<main><section id="sfPilotTeam"></section></main>');
  await page.evaluate(()=>{
    window.session={id:'fixture-owner'};
    window.stopflowEnvironment={environment:'development',supabaseUrl:'https://mmrdpyhoawwoplbzqwag.supabase.co'};
    window.loadAuthenticatedProfile=async()=>{};
    window.page=()=>{};
    window.stopflowDialogs={confirm:async()=>true};
    window.calls=0;
    window.supabaseClient={rpc:async(name,p)=>{
      if(name==='pilot_team_context')return {data:{status:'approved',is_owner:true,requests:[structuredClone(window.row)]}};
      if(name!=='pilot_review_request'||p.p_version!==row.version||p.p_profile!==row.profile_id)return {error:{code:'40001'}};
      window.calls++;
      const approved=p.p_decision==='approved';
      row.version++;
      row.status=p.p_decision;
      row.role=p.p_role;
      row.permissions=approved?[...p.p_permissions].reverse():[];
      row.reservations=Object.fromEntries(Object.entries(p.p_reservations).map(([k,v])=>[k,approved&&v]));
      row.reservations.active=approved;
      if(window.dropReading)row.permissions=row.permissions.filter(x=>x.permission_key!=='temperatures.readings.use');
      return {data:{status:row.status,version:row.version}};
    }};
  });
  await page.addScriptTag({path:path.join(root,'stopflow-pilot-team.js')});
  const form=page.locator('#sfPilotReview');
  const box=key=>form.locator('[data-pilot-permission="'+key+'"][data-scope="cuisine"]');
  async function load(keys,role='employe'){
    await page.evaluate(async({keys,role})=>{
      window.row={profile_id:'fixture',first:'Test',last:'Cuisine',role,status:'approved',version:1,
        permissions:keys.map(permission_key=>({permission_key,scope:'cuisine'})),
        reservations:{active:true,can_view:true,can_view_bookings:true,can_manage_bookings:false,
          can_manage_rooms:false,can_manage_tables:false,can_manage_layouts:false}};
      await stopflowPilotTeam.refresh();
      await stopflowPilotTeam.open();
    },{keys,role});
    await page.locator('#sfPilotReview[data-version="1"]').waitFor();
    assert.equal(await box(read).isChecked(),keys.includes(read));
    assert.equal(await box(manage).isChecked(),keys.includes(manage));
    assert.equal(await box(alias).count(),0);
  }
  async function save(expected,revoked=false){
    const v=Number(await form.getAttribute('data-version'));
    await form.locator(revoked?'[data-pilot-action="revoke"]':'button[type="submit"]').tap();
    await page.locator('#sfPilotReview[data-version="'+(v+1)+'"]').waitFor();
    assert.match(await page.locator('#sfPilotTeamStatus').textContent(),/Droits relus/);
    const row=await page.evaluate(()=>window.row);
    assert.deepEqual(row.permissions.map(x=>x.scope+'.'+x.permission_key).sort(),expected.map(k=>'cuisine.'+k).sort());
    assert.equal(row.reservations.can_view_bookings,!revoked);
    assert.equal(row.reservations.can_manage_bookings,false);
    assert.equal(await box(read).isChecked(),expected.includes(read));
    assert.equal(await box(manage).isChecked(),expected.includes(manage));
  }
  for(const role of ['employe','responsable']){
    await load([inventory,alias,read],role);
    await box(history).check();
    await save([inventory,history,read,alias]);
    await box(history).uncheck();
    await save([inventory,read,alias]);
  }
  await load([alias]);
  await box(history).check();
  await save([alias,history]);
  await load([inventory]);
  await save([inventory]);
  await box(manage).check();
  await save([inventory,alias,manage]);
  await box(read).check();
  await save([inventory,alias,read,manage]);
  await box(manage).uncheck();
  await save([inventory,alias,read]);
  await box(read).uncheck();
  await save([inventory]);
  await save([],true);
  await load([alias,read]);
  await page.evaluate(()=>{window.dropReading=true;});
  await form.locator('button[type="submit"]').tap();
  await page.locator('#sfPilotTeamStatus[role="alert"]').waitFor();
  assert.match(await page.locator('#sfPilotTeamStatus').textContent(),/non confirmé/);
  assert.equal(await form.locator('button[type="submit"]').isDisabled(),true);
  assert.equal(await box(read).isChecked(),true);
  assert.deepEqual(errors,[]);
  const calls=await page.evaluate(()=>window.calls);
  assert.equal(calls,12);
  return {resultat:'PASS',donnees:'FICTIVES',navigateur:'Chromium',decisions_simulees:calls,
    controles:['historique','responsable','employe','ancien raccourci','aucun droit','appareils seuls','deux droits','retrait','relecture divergente']};
}
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try {
    const report=await run(browser);
    if(out){fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'resultat.json'),JSON.stringify(report));}
    console.log(JSON.stringify(report));
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
