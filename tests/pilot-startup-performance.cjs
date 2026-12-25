'use strict';
// Run with a local pilot build and the pinned SDK. Browser requests are intercepted.
// No network, accounts, remote changes or interaction with any real checklist.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.STOPFLOW_PLAYWRIGHT_MODULE||'playwright-core');
const {fixture}=require('./pilot-service-shell-browser.cjs');
const root=path.resolve(process.env.STOPFLOW_AUTH_DIRECTORY||path.join(__dirname,'../.stopflow-dist'));
const origin='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app';
const target='https://mmrdpyhoawwoplbzqwag.supabase.co';
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function exercise(browser,manager){
  const f=fixture();f.setManager(manager);
  const ctx=await browser.newContext({hasTouch:true,serviceWorkers:'block',viewport:manager?{width:1280,height:840}:{width:393,height:852}});
  const user={id:'99999999-1111-4111-8111-111111111111',email:'team@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{}};
  const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
  const errors=[];let calls=0,mode='ok';
  try{
    await ctx.routeWebSocket('**/*',socket=>socket.close());
    await ctx.route('**/*',async route=>{
      const req=route.request(),u=new URL(req.url());
      const reply=(json,status=200)=>route.fulfill({status,headers,json});
      try{
        if(u.origin===origin&&u.pathname==='/api/teo-journal')return require('./fixtures/teo-rights.cjs')(route);
        if(u.origin===origin){
          assert.equal(req.method(),'GET');
          const file=path.resolve(root,u.pathname==='/'?'index.html':u.pathname.slice(1));
          assert(file.startsWith(root+path.sep));
          return route.fulfill({contentType:mime[path.extname(file)],body:fs.readFileSync(file)});
        }
        assert.equal(u.origin,target);
        if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
        if(u.pathname==='/auth/v1/token'){
          const encode=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
          const token=[encode({alg:'HS256',typ:'JWT'}),encode({sub:user.id,role:user.role,aud:user.aud,exp:Math.floor(Date.now()/1000)+3600}),encode('mock')].join('.');
          return reply({user,access_token:token,token_type:'bearer',expires_in:3600,refresh_token:'mock'});
        }
        if(u.pathname==='/auth/v1/user')return reply(user);
        const name=u.pathname.split('/').pop();
        if(u.pathname.startsWith('/rest/v1/rpc/'))return reply(await f.rpc(name,req.postDataJSON()||{}));
        assert.equal(req.method(),'GET');
        if(name==='profiles')return reply(req.headers().accept?.includes('vnd.pgrst.object')?
          {id:user.id,role:manager?'admin':'employe',actif:true,departement:'cuisine',prenom:'Test',nom:'Fictif'}:[]);
        if(name==='app_settings')return reply({id:1,establishment:'Test'});
        if(name==='profile_departments')return reply([{department:'cuisine',is_primary:true}]);
        if(name==='profile_permissions')return reply([{permission_key:'checklists.run',scope:'cuisine'}]);
        if(name==='checklist_templates')return reply([{id:'t',active:true,name:'Exemple',department:'cuisine',checklist_type:'ouverture',checklist_template_items:[]}]);
        if(name==='checklist_suggestions'){
          ++calls;
          assert.equal(u.searchParams.get('status'),'eq.en_attente');
          if(mode==='error')return reply({code:'40000',message:'Erreur simulée'},400);
          return reply([{id:'s',template_id:'t',department:'cuisine',proposed_label:'Test '+calls,status:'en_attente'}]);
        }
        return reply([]);
      }catch(error){errors.push(String(error));return route.abort()}
    });
    const page=await ctx.newPage();page.setDefaultTimeout(9000);
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.stopflowAuthStatus?.().ready);
    await page.fill('#email',user.email);
    await page.fill('#password','FICTITIOUS_TEST_INPUT');
    await page.tap('#loginButton');
    const ready=()=>page.waitForFunction(()=>window.stopflow080AdminPermissionsAudit?.active&&document.querySelector('#app[data-sf80-startup-ready="1"] #sf70Home:not(.hidden) [data-sf70-card="zone:cuisine"]'));
    await ready();
    await page.reload({waitUntil:'domcontentloaded'});
    await ready();
    // A version-label redraw on a hidden page must never trigger a request.
    const redraw=()=>page.evaluate(async()=>{
      for(let i=0;i<8;i++){
        document.querySelector('#checklistHome .version-pill').textContent='Test '+i;
        await new Promise(resolve=>requestAnimationFrame(resolve));
      }
    });
    await redraw();await wait(300);assert.equal(calls,0);
    await page.tap('#sf70Home [data-sf70-card="zone:cuisine"]');
    await page.tap('#sf70ZonePage [data-sf70-card="checklists.run"]');
    // The simple checklist screen now precedes the advanced suggestions panel.
    await page.tap('#sf125Checks [data-sc=list]');
    await page.tap('#sf125Checks [data-sc=advanced]');
    await page.waitForSelector('#checklists:not(.hidden) [data-start-template]');
    if(manager)await page.getByText('Test 1',{exact:true}).waitFor();
    await redraw();await wait(250);assert.equal(calls,manager?1:0);
    if(manager){
      mode='error';await page.tap('#refreshChecklists');
      await page.getByText('Suggestions indisponibles.',{exact:false}).waitFor();
      await wait(300);assert.equal(calls,2);
      mode='ok';await page.tap('#refreshChecklists');
      await page.getByText('Test 3',{exact:true}).waitFor();
      assert.equal(await page.locator('[data-sf80-audit-accept]').count(),1);
    }else assert(await page.locator('#checklistManagerPanel').isHidden());
    await page.tap('[data-pilot-action=home]');
    await page.tap('#sf70Home [data-sf70-card="zone:reservations"]');
    await page.waitForSelector('#sf93Service .sf93-table');
    await redraw();await wait(250);
    assert.equal(calls,manager?3:0);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({manager,suggestions:calls,result:'PASS'}));
  }catch(error){console.error(errors.slice(0,4),{calls});throw error}
  finally{await ctx.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{for(const manager of [true,false])await exercise(browser,manager)}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
