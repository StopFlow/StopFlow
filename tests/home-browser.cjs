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
async function exercise(browser,profile,desktop){
  const manager=profile==='direction',canView=profile!=='cuisine',dep=canView?'salle':'cuisine';
  const day='2026-12-28', actions=[];
  const f=fixture();f.setManager(manager);
  const ctx=await browser.newContext({hasTouch:!desktop,serviceWorkers:'block',viewport:desktop?{width:1440,height:940}:manager?{width:1280,height:840}:{width:393,height:852}});
  const user={id:'99999999-1111-4111-8111-111111111111',email:'team@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{}};
  const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
  const errors=[];let allowBooking=canView;
  const samples = [['12:00',2,'Fenêtre'],['12:00',4,'Chaise haute'],['12:15',2,''],['12:15',6,'Anniversaire'],['12:30',4,''],['12:30',12,''],['12:45',10,''],['13:00',6,''],['13:15',2,''],['19:00',7,'Note confidentielle'],['12:45',9,'']];
  const rows=samples.map(([time,covers,note],i)=>{
    const table=f.d.tables[i];
    return {...f.rows[0],id:require('node:crypto').randomUUID(),starts_at:day+'T'+time+':00+01:00',ends_at:day+'T'+(Number(time.slice(0,2))+2)+time.slice(2)+':00+01:00',
      table_id:i===2?null:table.id,member_table_ids:i===2?[]:[table.id],room_id:table.room_id,covers,note,status:i===10?'cancelled':'confirmed'};
  });
  try{
    await ctx.routeWebSocket('**/*',socket=>socket.close());
    await ctx.route('**/*',async route=>{
      const req=route.request(),u=new URL(req.url());
      const reply=(json,status=200)=>route.fulfill({status,headers,json});
      try{
        if(u.origin===origin&&u.pathname==='/api/teo-journal'){
          const {action}=req.postDataJSON();actions.push(action);
          if(action==='rights')return reply({journal:canView,training:false,costs:manager});
          if(action==='summary'&&manager)return reply({todo:2,partial:false});
          throw Error('Unexpected telephone access');
        }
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
          const token=[encode({alg:'HS256',typ:'JWT'}),encode({sub:user.id,role:user.role,aud:user.aud,exp:Math.floor(Date.parse(day+'T13:00Z')/1000)}),encode('mock')].join('.');
          return reply({user,access_token:token,token_type:'bearer',expires_in:3600,refresh_token:'mock'});
        }
        if(u.pathname==='/auth/v1/user')return reply(user);
        const name=u.pathname.split('/').pop();
        if(u.pathname.startsWith('/rest/v1/rpc/')){
          const args=req.postDataJSON()||{};
          if(desktop){
            const result=await desktop.rpc(name,args,actions,manager);
            if(result!==undefined)return reply(result);
          }
          if(name==='pilot_service_priorities'){
            actions.push('priorities');
            return reply({day,notes:1,urgent:0,temperatures:0,deliveries:{cuisine:1},checklists:{cuisine:1}});
          }
          if(name==='load_temperature_dashboard_070')actions.push('temperature-detail');
          if(name==='load_temperature_dashboard_070')return reply({equipment:[{id:1},{id:2}],readings:[],can_read:manager});
          if(name==='reservations_service_day'){
            actions.push('day');assert(canView);return reply(args.p_day===day?rows:[]);
          }
          if(name==='reservations_context'&&!canView)return reply({establishments:[]});
          if(name==='reservations_booking_context')return reply({can_view:canView,can_manage:allowBooking,timezone:'Europe/Brussels'});
          return reply(await f.rpc(name,args));
        }
        assert.equal(req.method(),'GET');
        if(name==='profiles')return reply(req.headers().accept?.includes('vnd.pgrst.object')?
          {id:user.id,role:manager?'admin':'employe',actif:true,departement:dep,prenom:'Test',nom:'Fictif'}:[]);
        if(name==='team_banners'&&!manager){
          // Deliberately deliver the banner after the initial service view.
          await wait(2400);
          actions.push('banner');return reply([{active:true,audience:'salle',start_at:'2026-12-27T10:00Z',title:'Consigne de l’équipe',message:'Prévoir une chaise haute avant midi.'}]);
        }
        if(name==='app_settings')return reply({id:1,establishment:'L’Union'});
        if(name==='profile_departments')return reply([{department:dep,is_primary:true}]);
        if(name==='profile_permissions')return reply([{permission_key:'checklists.run',scope:dep},{permission_key:'inventory.use',scope:dep},{permission_key:'lunchs.view',scope:dep}]);
        if(name==='checklist_templates')return reply([{id:'t',active:true,name:'Exemple',department:dep,checklist_type:'ouverture',checklist_template_items:[]}]);
        return reply([]);
      }catch(error){errors.push(String(error));return route.abort()}
    });
    const page=await ctx.newPage();page.setDefaultTimeout(9000);
    page.on('pageerror',err=>errors.push(err.message));
    await page.clock.install({time:new Date(day+'T10:24:00Z')});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.stopflowAuthStatus?.().ready);
    await page.fill('#email',user.email);
    await page.fill('#password','FICTITIOUS_TEST_INPUT');
    if(desktop)await page.click('#loginButton');else await page.tap('#loginButton');
    const ready=async()=>page.waitForSelector(canView?'#sf70Home .sf131-total b':'#sf70Home .sf131-top');
    await ready();
    await wait(650);
    if(!manager){
      await page.waitForFunction(()=>window.SF54?.state?.banners?.length===1);
      assert.equal(actions.includes('banner'),true);
      if(profile==='salle')await page.locator('#sf70Home .sf70-home-banner').waitFor();
      assert.equal(await page.locator('#sf70Home .sf70-home-banner').count(),profile==='salle'?1:0);
    }
    if(desktop){
      await desktop.run(page,profile,actions);
      assert.deepEqual(errors,[]);
      console.log(profile,'DESKTOP PASS');return;
    }
    const go=id=>page.locator('#sf70Home [data-home-go="'+id+'"]:visible').first().tap();
    const back=async()=>{
      await page.locator('[data-pilot-action=home]').tap();
      await ready();
    };
    const total=()=>page.locator('.sf131-total b').innerText();
    assert.equal(await page.locator('#sf70Home').getAttribute('data-sf131-view'),canView?profile:'equipe');
    assert.equal(actions.includes('summary'),manager);
    assert.equal(actions.filter(a=>a==='day').length,canView?1:0);
    if(manager){
      assert.match(await page.locator('.sf131-follow').innerText(),/2 appels de Téo/);
      await go('expand');await page.locator('[data-home-go=delivery]').waitFor();
      assert.equal(await page.locator('[data-home-go=tasks]').count(),1);
      await go('expand');
    }else{
      assert.equal(await page.locator('[data-home-go=journal]').count(),0);
      if(canView)assert.equal(await page.locator('[data-home-go=pending]').count(),1);
    }
    if(canView){
      assert.equal(await total(),'48');
      if(!manager){
        await page.locator('#sf70Home .sf70-home-banner').waitFor();
        assert.match(await page.locator('#sf70Home').innerText(),/chaise haute avant midi/);
      }
      if(!manager)assert.equal(await page.locator('[data-home-go=arrival]').count(),5);
      await go('soir');assert.equal(await total(),'7');
      assert.doesNotMatch(await page.locator('#sf70Home').innerText(),/Note confidentielle|Essai Équipe|32470/);
      await go('midi');assert.equal(await total(),'48');
    }else assert.equal(await page.locator('#sf70Home .sf131-hero,#sf70Home [data-home-go=teo],#sf70Home [data-home-go=new]').count(),0);
    if(manager)assert.equal(actions.filter(a=>a==='priorities').length,1);
    assert.equal(actions.includes('temperature-detail'),false);
    for(const width of [1366,1024,768,430,390,320]){
      await page.setViewportSize({width,height:width>900?960:844});
      await wait(350);await ready();
      const clipped=await page.evaluate(()=>[...document.querySelectorAll('#sf70Home,#sf70Home button,#sfPilotToolbar,#sfPilotToolbar [data-pilot-tools],#sfPilotToolbar .sf131-profile,#sf70Home .sf131-btn>span')].filter(n=>{
        const r=n.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+1||r.left< -1||n.scrollWidth>n.clientWidth+2);
      }).map(n=>[n.className||n.id,n.scrollWidth,n.clientWidth,n.innerText.slice(0,30)]));
      assert.deepEqual(clipped,[],profile+' '+width+' '+JSON.stringify(clipped));
      if(profile==='salle'&&width<=430){
        const label=page.locator('[data-quick="reservations"] strong');
        assert.equal(await label.innerText(),'Réservations');
        assert.notEqual(await label.evaluate(n=>getComputedStyle(n,'::after').content),'"Carnet"');
      }
      if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,profile+'-'+width+'.png')});
    }
    await page.setViewportSize({width:390,height:844});await wait(450);await ready();
    await go('modules');
    await wait(400);
    assert(await page.locator('#sf70Home .sf70-card-grid').evaluate(n=>n.getBoundingClientRect().top<innerHeight-100));
    const headerClear=()=>page.evaluate(()=>{
      const bar=document.querySelector('#sfPilotToolbar').getBoundingClientRect();
      const title=document.querySelector('#sf70Home .sf131-top').getBoundingClientRect();
      return title.top>=bar.bottom-1&&title.bottom<innerHeight;
    });
    await go('home');await wait(300);
    assert(await headerClear(),'Le titre du service doit rester sous la barre après un défilement');
    await go('modules');await wait(400);
    await page.locator('#sf70Home [data-sf70-card="zone:'+dep+'"]').tap();
    await page.waitForSelector('#sf70ZonePage:not(.hidden)');
    await back();await wait(350);
    assert(await headerClear(),'Le titre du service doit rester visible au retour du menu');
    if(canView){
      assert.equal(await total(),'48');
      await go('soir');await go('new');
      await page.waitForSelector('#sf93BookingForm input[name=phone]');
      assert.equal(await page.locator('[data-service-action=period][data-id=soir]').getAttribute('aria-pressed'),'true');
      await page.waitForSelector('#sf70Home .sf131-board',{state:'detached'});
      assert.equal(await page.locator('#sf70Home .sf131-board').count(),0);
      await back();assert.equal(await total(),'7');
      await go('plan');
      await page.waitForSelector('.sf93-layout.sf94-expanded');
      await back();
      await go('midi');await go(manager?'pending':'arrival');
      const selected=page.locator('.sf93-booking.selected .sf-quick-actions');
      await selected.waitFor({state:'visible'});
      assert(await page.locator('.sf93-floor .sf93-plan').isVisible());
      await selected.locator('[data-service-action=booking-detail]').tap();
      await page.waitForSelector('.sf93-detail-actions');
      await back();
      allowBooking=false;
      await page.evaluate(()=>window.stopflowHarmony.refresh());
      if(manager)await go('retry');
      else await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await wait(500);await ready();
      assert.equal(await page.locator('#sf70Home [data-home-go=new]').count(),0);
      allowBooking=true;
      f.closures.push({first_day:day,last_day:day,service:'midi',active:true});
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForSelector('.sf131-closed');
      assert.equal(await page.locator('#sf70Home [data-home-go=new]').count(),0);
      await go('soir');assert.equal(await total(),'7');
      assert(await page.locator('.sf131-dock [data-home-go=new]').isVisible());
    }
    assert.deepEqual(errors,[]);
    console.log(profile,'PASS');
  }catch(error){
    if(process.env.SHOTS&&ctx.pages().length){
      const p=ctx.pages()[0];
      console.log(await p.evaluate(()=>document.querySelector('.page:not(.hidden)')?.innerText.slice(0,300)));
      await p.screenshot({path:path.join(process.env.SHOTS,profile+'-error.png')});
    }
    console.error(errors.slice(0,4));throw error;
  }
  finally{await ctx.close()}
}
module.exports={exercise};
if(require.main===module)(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{for(const p of ['direction','salle','cuisine'])await exercise(browser,p)}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
