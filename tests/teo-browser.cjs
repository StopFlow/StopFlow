/* Offline regression with the actual StopFlow card and a fake, authenticated journal. */
const {chromium}=require(process.env.STOPFLOW_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const html=`<!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/teo/police.css"></head><body>
<div id="app"><main class="main"><section id="sf70Home" class="page"></section></main></div>
<script>
window.stopflowEnvironment={environment:'development',supabaseUrl:'https://mmrdpyhoawwoplbzqwag.supabase.co'}
window.SF54={state:{banners:[]}};
let session={authMode:'supabase',role:location.search?'Employé':'Admin',id:'local'};
function isAdmin(){return session.role==='Admin'}
let supabaseClient={auth:{getSession:async()=>({data:{session:{user:{id:'local'},access_token:'test'}}})}};
</script>
<script src="/stopflow-130-teo.js"></script><script src="/stopflow-070-card-navigation.js"></script></body></html>`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 for(const width of [1440,820,390]){
  const p=await browser.newPage({viewport:{width,height:width===390?844:930},timezoneId:'Europe/Brussels'});
  const errors=[];
  p.setDefaultTimeout(4200);
  p.on('pageerror',e=>{errors.push(e.message);console.log('UI error',e.message)});
  const id=crypto.randomUUID(),id2=crypto.randomUUID();
  let follow='todo',memo='',reads=0,revision=0;
  await p.route('**/*',async r=>{
    const url=new URL(r.request().url()),file=url.pathname;
    if(url.hostname!=='stopflow.invalid')return r.abort();
    if(file==='/')return r.fulfill({contentType:'text/html',body:html});
    if(file==='/api/teo-journal'){
     reads++;
     assert.equal(r.request().headers().authorization,'Bearer test');
     const q=r.request().postDataJSON();
     if(q.action==='save'){follow=q.state;memo=q.memo;revision++;return r.fulfill({json:{state:follow,memo,revision}})}
     const rows=[{id,name:'Client test',at:new Date(Date.now()-86400e3).toISOString(),kind:'group',secs:77,usd:0.23,status:follow,source:'line',caller:'••• •• 1234',memo,revision,note:'Demande de groupe <script>',lines:[['Client','Une table pour 22 ?']],party:22},
      {id:id2,name:'Visiteur',at:new Date(Date.now()-86500e3).toISOString(),kind:'table',secs:53,usd:null,booked:q.action!=='detail',original:q.action==='detail'?'cancelled':'booked',status:q.action==='detail'?'done':'booked',source:'line',caller:'',party:4,memo:'',note:''}];
     return r.fulfill({json:{rows:q.source==='line'?rows.filter(x=>!q.id||x.id===q.id):[],partial:false,next:null}})
    }
    const f=path.join(root,file);
    if(!f.startsWith(root+'/')||!fs.existsSync(f))return r.abort();
    return r.fulfill({path:f,contentType:/\.m?js$/.test(file)?'text/javascript':undefined});
  });
  const a=k=>p.locator('[data-action="'+k+'"]').first(), click=async k=>a(k).click();
  await p.goto('https://stopflow.invalid/?staff');
  assert.equal(await p.locator('[data-sf70-card="assistant-telephone"]').count(),0);
  await p.goto('https://stopflow.invalid/');
  await p.locator('[data-sf70-card="assistant-telephone"]').click();
  await p.locator('.kpi').first().waitFor();
  assert.match(await a('duration').innerText(),/01:05/);
  const check=async k=>{
   const dx=await p.locator('#screen').evaluate(s=>s.scrollWidth-s.clientWidth);
   if(process.env.TEO_PREVIEW)await p.screenshot({path:process.env.TEO_PREVIEW+'/'+k+width+'.png'});
   assert.ok(dx<3,'overflow '+k+': '+dx);
  };
  await check('home');
  await click('booked');assert.equal(await p.locator('.callrow.item').count(),1);
  await click('detail');await p.locator('#memo').waitFor();
  await click('close');
  assert.equal(await p.locator('#panel #memo').count(),0);
  assert.equal(await p.locator('.callrow.item').count(),0);
  await p.locator('[data-change="filter"]').selectOption('cancelled');
  await p.locator('.callrow.item .cstatus .red').waitFor();
  assert.match(await p.locator('.callrow.item .cstatus').innerText(),/Annulée/);
  assert.match(await p.locator('.callrow.item .cstatus').innerText(),/Traité/);
  await check('annulation');
  await click('clear');await p.locator('#search').fill('1234');assert.equal(await p.locator('.callrow.item').count(),1);
  await check('journal');await click('detail');await p.locator('#memo').fill('Transmis en salle');
  await check('fiche');await click('resolve');
  await p.locator('#panel').waitFor({state:'hidden'});assert.equal(follow,'done');assert.ok(memo);
  await click('detail');await click('resolve');await p.locator('#panel').waitFor({state:'hidden'});assert.equal(follow,'todo');
  await click('period');await p.locator('[data-n="1"]').click();await p.locator('.empty').waitFor();
  await click('period');await p.locator('[data-n="14"]').click();
  await click('costs');await check('couts');assert.doesNotMatch(await p.locator('#costForm').innerText(),/NaN|Infinity|undefined/);
  await click('hours');await check('horaires');await click('rules');await check('regles');
  const before=reads;
  await click('sim');await p.locator('[data-key="group"]').click();await p.locator('#simForm [type="submit"]').click();await p.locator('.bubble').first().waitFor();
  assert.equal(reads,before);
  await click('close');await click('home');await p.locator('[data-change="source"]').selectOption('exercise');
  await p.locator('.empty').waitFor();
  await click('leave');await p.locator('#sfTeo').waitFor({state:'detached'});
  assert.deepEqual(errors,[]);await p.close();console.log(width,'OK');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
