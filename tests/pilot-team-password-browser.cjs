'use strict';
// Mock the account list and HTTP transport, including Supabase Auth. No outbound traffic.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');
const root=process.env.STOPFLOW_AUTH_DIRECTORY||path.resolve(__dirname,'../.stopflow-dist');
const url='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app/';

async function run(browser) {
  const page=await browser.newPage({viewport:{width:820,height:1024},hasTouch:true,serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.name));
  page.setDefaultTimeout(6000);
  await page.route('**/*',route=>route.request().url()===url && route.request().isNavigationRequest()
    ?route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}</style><main><section id="sfPilotTeam"></section></main>'})
    :route.abort());
  await page.goto(url);
  await page.addStyleTag({path:path.join(root,'stopflow-pilot-team.css')});
  await page.evaluate(()=>{
    window.STOPFLOW_RUNTIME_CONFIG={
      schemaVersion:1,environment:'development',supabaseUrl:'https://mmrdpyhoawwoplbzqwag.supabase.co',
      supabasePublicKey:'sb_publishable_'+'fake'.repeat(10),appOrigins:[location.origin]
    };
    window.session={id:crypto.randomUUID(),email:'owner@example.invalid'};
    window.loadAuthenticatedProfile=async()=>{};
    window.page=()=>{};
    const row={profile_id:crypto.randomUUID(),first:'Tablette',last:'Test',email:'device@example.invalid',
      role:'employe',status:'approved',version:3,permissions:[],reservations:{can_view:true,can_view_bookings:true}};
    const rows=[row,...['pending','revoked'].map(status=>({...row,profile_id:crypto.randomUUID(),status})),
      {...row,profile_id:session.id,role:'admin'}];
    const state=window.fixture={owner:false,reauth:false,writes:0,logouts:0,result:'updated',errors:[],
      newText:crypto.randomUUID(),currentText:crypto.randomUUID(),row};
    function reply(body,proof=false) {
      if(body.profileId!==row.profile_id||body.version!==row.version||JSON.stringify(body).includes(state.currentText)) state.errors.push('target');
      if(state.reauth&&!proof)return {status:'reauth'};
      if(body.action==='check')return {status:'ready',revision:'1234'};
      if(body.action!=='reset'||body.password!==state.newText||body.revision!=='1234')state.errors.push('body');
      state.writes++;
      return {status:state.result};
    }
    window.supabaseClient={
      rpc:async name=>{
        if(name!=='pilot_team_context')state.errors.push('rpc');
        return {data:{status:'approved',is_owner:state.owner,requests:structuredClone(rows)}};
      },
      functions:{invoke:async(name,options)=>{
        if(name!=='stopflow-team-password')state.errors.push('function');
        const result=reply(options.body);
        if(result.status==='stale')return {error:{context:Response.json(result,{status:409})}};
        return {data:result};
      }}
    };
    // Exercise the shipped SDK for reauthentication, using only generated test data.
    const token=btoa(JSON.stringify({typ:'JWT',alg:'HS256'})).replace(/=/g,'')+'.'+btoa(JSON.stringify({sub:session.id,exp:Math.floor(Date.now()/1000)+3600})).replace(/=/g,'')+'.Zml4dHVyZQ';
    window.fetch=async (input,init={})=>{
      const req=new Request(input,init),u=new URL(req.url);
      if(u.origin!==STOPFLOW_RUNTIME_CONFIG.supabaseUrl)state.errors.push('origin');
      if(u.pathname==='/auth/v1/token'){
        const data=await req.json();
        if(data.email!==session.email||data.password!==state.currentText)return Response.json({message:'refused'},{status:400});
        return Response.json({user:{id:session.id,email:session.email},token_type:'bearer',
          expires_in:3600,access_token:token,refresh_token:crypto.randomUUID()});
      }
      if(u.pathname==='/auth/v1/logout'&&u.searchParams.get('scope')==='local'){
        state.logouts++;
        return new Response(null,{status:204});
      }
      if(u.pathname==='/functions/v1/stopflow-team-password'&&req.headers.get('authorization')==='Bearer '+token)
        return Response.json(reply(await req.json(),true));
      state.errors.push('network');
      return Response.json({}, {status:403});
    };
  });
  for (const file of ['stopflow-environment.js','stopflow-supabase-sdk.js','stopflow-pilot-team.js'])
    await page.addScriptTag({path:path.join(root,file)});
  await page.evaluate(async()=>{await stopflowPilotTeam.refresh();await stopflowPilotTeam.open();});
  assert.equal(await page.locator('#sfPilotReview,#sfTeamReset,.sfTeamSecurity').count(),0);
  await page.evaluate(async()=>{fixture.owner=true;await stopflowPilotTeam.refresh();await stopflowPilotTeam.open();});
  const person=page.locator('[data-pilot-person]'),open=page.locator('.sfTeamSecurity button');
  const dialog=page.locator('#sfTeamReset'), first=dialog.locator('[name=nextPassword]'),
    second=dialog.locator('[name=confirmPassword]'), submit=dialog.locator('button[type=submit]'),
    cancel=dialog.locator('[data-cancel]'), status=dialog.locator('[data-status]');
  await person.first().waitFor();
  for(const i of [1,2,3]){
    await person.nth(i).click();
    assert.equal(await open.count(),0);
  }
  await person.first().tap();
  const text=await page.evaluate(()=>fixture.newText);
  await open.tap();
  await first.waitFor();
  assert.equal(await dialog.locator('.sfTeamAccount span').textContent(),'device@example.invalid');
  for(const width of [390,820,1280]){
    await page.setViewportSize({width,height:820});
    assert.ok(await dialog.evaluate(el=>el.offsetWidth<=innerWidth && el.scrollWidth<=el.clientWidth+1));
  }
  await first.fill('court');await second.fill('court');await submit.tap();
  assert.match(await status.textContent(),/12 caractères/);
  await first.fill(text);await submit.tap();
  assert.match(await status.textContent(),/différents/);
  assert.equal(await page.evaluate(()=>fixture.writes),0);
  await second.fill(text);await dialog.locator('[name=reveal]').check();
  assert.equal(await first.getAttribute('type'),'text');
  await submit.tap();
  await dialog.getByText(/Mot de passe modifié/).waitFor();
  assert.equal(await dialog.locator('input').count(),0);
  await cancel.tap();
  assert.equal(await page.evaluate(()=>fixture.writes),1);
  assert.ok(await page.locator('[data-pilot-reservation=can_view_bookings]').isChecked());
  await page.evaluate(()=>{fixture.result='stale';});
  await open.tap();await first.fill(text);await second.fill(text);await submit.tap();
  await dialog.getByText(/Aucun changement/).waitFor();
  await cancel.tap();
  await page.evaluate(()=>{fixture.reauth=true;fixture.result='updated';});
  await open.tap();
  const current=dialog.locator('[name=current]');
  await current.fill('wrong');await submit.tap();
  await dialog.getByText(/Identité non confirmée/).waitFor();
  assert.equal(await current.inputValue(),'');
  await current.fill(await page.evaluate(()=>fixture.currentText));await submit.tap();
  await first.fill(text);await second.fill(text);await submit.tap();
  await dialog.getByText(/Mot de passe modifié/).waitFor();
  await page.waitForFunction(()=>fixture.logouts>0);
  await cancel.tap();
  assert.equal(await page.evaluate(()=>fixture.writes),3);
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.includes('sf-proof-'))),false);
  await page.evaluate(()=>{fixture.reauth=false;});
  await open.tap();await first.fill(text);await cancel.tap();
  assert.equal(await dialog.count(),0);
  assert.equal(await page.evaluate(()=>fixture.writes),3);
  assert.deepEqual(await page.evaluate(()=>fixture.errors),[]);
  assert.deepEqual(errors,[]);
  await page.close();
}
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try {await run(browser);console.log('PILOT_TEAM_PASSWORD_UI_PASS MOCK_ONLY 390 820 1280');}
  finally {await browser.close();}
})().catch(err=>{console.error('PILOT_TEAM_PASSWORD_UI_FAILED',err.name,err.stack?.match(/pilot-team-password-browser\.cjs:\d+/)?.[0]);process.exitCode=1;});
