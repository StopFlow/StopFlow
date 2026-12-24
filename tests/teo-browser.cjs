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
let supabaseClient={from:()=>({select:()=>({eq:()=>({order:()=>({order:async()=>({data:[]})})})})}),auth:{getSession:async()=>({data:{session:{user:{id:'local'},access_token:'test'}}})}};
</script>
<script src="/stopflow-130-teo.js"></script><script src="/stopflow-070-card-navigation.js"></script></body></html>`;
(async()=>{
 // The audio worklet fetch uses a separate loader. Serve only its static source on loopback.
 const mock=process.env.TEO_MIC_CHECK==='mock'
 let stub,origin='https://stopflow.invalid';
 if(mock){
  stub=require('node:http').createServer((req,res)=>{
   if(req.method!=='GET'||req.url.split('?')[0]!=='/teo/pcm.mjs'){res.writeHead(404);res.end();return}
   res.writeHead(200,{'Content-Type':'text/javascript'});res.end(fs.readFileSync(path.join(root,'teo/pcm.mjs')))
  });
  await new Promise(resolve=>stub.listen(0,'127.0.0.1',resolve));
  stub.unref();origin='http://127.0.0.1:'+stub.address().port;
 }
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 for(const width of [1440,820,390]){
  const p=await browser.newPage({viewport:{width,height:width===390?844:930},timezoneId:'Europe/Brussels'});
  const errors=[];
  p.setDefaultTimeout(4200);
  p.on('pageerror',e=>{errors.push(e.message);console.log('UI error',e.message)});
  const id=crypto.randomUUID(),id2=crypto.randomUUID();
  let follow='todo',memo='',reads=0,revision=0,permissions={},grants=[],starts=0,lists=0,reports=0;
  let ctr=0;
  const exercise={ticket:crypto.randomUUID(),at:new Date().toISOString(),mine:true,rating:null,feedback:''};
  await p.route('**/*',async r=>{
    const url=new URL(r.request().url()),file=url.pathname;
    if(url.origin!==origin)return r.abort();
    if(file==='/')return r.fulfill({contentType:'text/html; charset=utf-8',body:html,headers:{'Content-Security-Policy':require('../vercel.json').headers.find(h=>h.source==='/(.*)').headers[0].value}});
    if(file==='/api/teo-journal'){
     reads++;
     assert.equal(r.request().headers().authorization,'Bearer test');
     const q=r.request().postDataJSON();
     if(q.action==='rights'){ctr++;return r.fulfill({json:{owner:false,journal:false,costs:false,training:false,conversation:false,revision:0,...permissions}})}
     if(q.action==='team')return r.fulfill({json:{members:[{id,name:'Camille Dupont',eligible:true,department:'Salle',revision:grants.length,...grants.at(-1)},{id:id2,name:'Sacha Martin',eligible:false}]}})
     if(q.action==='grant'){grants.push(q);return r.fulfill({json:{ok:true}})}
     if(q.action==='exercises')return r.fulfill({json:{sessions:[exercise]}})
     if(q.action==='rate'){reports++;return r.fulfill({json:{ok:true}})}
     if(q.action==='result')return r.fulfill({json:{lines:[['Client','Une table pour trente ?']],usd:.15}})
     if(q.action==='practice'){starts++;return r.fulfill({json:{ticket:exercise.ticket,channel:'wss://api.vapi.ai/'+id+'/transport'}})}
     if(q.action==='list')lists++;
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
  await Promise.all([p.waitForResponse('**/api/teo-journal'),p.goto(origin+'/?staff')]);
  assert.ok(ctr>0);
  assert.equal(await p.locator('[data-sf70-card="assistant-telephone"]').count(),0);
  permissions={owner:true,journal:true,conversation:true,costs:true,training:true};
  await p.goto(origin+'/');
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
  const card=p.locator('[data-sf70-card="assistant-telephone"]');
  await card.click();await click('access');await a('desk-edit').waitFor();
  await check('acces');await click('desk-edit');
  const perm=k=>p.locator('#grantForm input[name="'+k+'"]');
  assert.equal(await perm('costs').isDisabled(),true);
  await perm('journal').check();await perm('conversation').check();await perm('costs').check();
  await click('desk-none');assert.equal(await perm('costs').isDisabled(),true);
  await perm('journal').check();await check('choix');
  await p.locator('#grantForm [type="submit"]').click();await p.locator('#panel').waitFor({state:'hidden'});
  assert.deepEqual(grants,[{action:'grant',id,revision:0,journal:true,conversation:false,costs:false,training:false}]);
  await p.locator('[data-action="desk-edit"]').last().click();
  assert.ok(await perm('journal').isDisabled());assert.ok(await perm('training').isEnabled());
  await click('close');await click('training');await a('desk-inspect').waitFor();await check('exercices');
  await click('desk-mic');await a('desk-start').waitFor();await click('close');
  await click('leave');
  const staffPage=async perms=>{
   permissions=perms;
   await p.goto(origin+'/?staff');
   await card.click();
  };
  await staffPage({journal:true});await p.locator('.callrow.item').first().waitFor();
  for(const k of ['access','sim','costs','rules','hours','training','home'])assert.equal(await a(k).count(),0,k);
  assert.doesNotMatch(await p.locator('#screen').innerText(),/Coût|\$/);
  await check('lecture');await click('detail');await p.locator('.readhint').waitFor();
  assert.equal(await p.locator('#memo,.bubble,[data-action="resolve"]').count(),0);
  assert.doesNotMatch(await p.locator('#panel').innerText(),/Conversation|Coût|\$/);
  await check('resume');await click('close');await click('leave');
  await staffPage({journal:true,conversation:true});await click('detail');await p.locator('.bubble').first().waitFor();
  assert.doesNotMatch(await p.locator('#panel').innerText(),/Coût|\$/);
  await click('close');await click('leave');
  const at=lists;
  await staffPage({training:true});await a('desk-inspect').waitFor();await check('formation');
  for(const k of ['access','calls','costs','rules','hours','home'])assert.equal(await a(k).count(),0,k);
  await click('desk-inspect');await p.locator('#dialogue .bubble').first().waitFor();
  assert.doesNotMatch(await p.locator('#panel').innerText(),/Coût|\$/);
  await p.locator('#rateForm [value="4"]').check();await p.locator('#rateForm textarea').fill('Bon accueil');
  await check('evaluation');await p.locator('#rateForm button').click();
  await p.locator('#panel').waitFor({state:'hidden'});
  assert.equal(reports,1);assert.equal(lists,at);assert.equal(starts,0);
  // Optional in local browser qualification. The transport is replaced before the modal opens.
  if(width===1440&&mock){
   await p.evaluate(()=>{
    window.mockVoice={frames:0,opened:false};
    window.WebSocket=class {
     constructor(url){
      if(!/^wss:\/\/api\.vapi\.ai\/.+\/transport$/.test(url))throw Error('wrong host')
      this.bufferedAmount=0;this.readyState=0;
      setTimeout(()=>{this.readyState=1;window.mockVoice.opened=true;this.onopen()},20);
     }
     send(frame){if(frame.byteLength===640)window.mockVoice.frames++}
     close(){this.readyState=3;window.mockVoice.closed=true;this.onclose({wasClean:true})}
    };
    Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{throw new DOMException('Denied','NotAllowedError')}}});
   });
   await click('desk-mic');await click('desk-start');await a('desk-finish').waitFor();
   assert.equal(starts,0);await click('desk-finish');
   await p.evaluate(()=>{
    navigator.mediaDevices.getUserMedia=async()=>{
     const ctx=new AudioContext({sampleRate:16000});
     await ctx.resume();
     const src=ctx.createMediaStreamDestination();
     window.mockVoice.ctx=ctx;window.mockVoice.track=src.stream.getAudioTracks()[0];
     return src.stream;
    };
   });
   await click('desk-mic');await click('desk-start');await a('desk-stop').waitFor();
   await p.waitForFunction(()=>window.mockVoice.frames>1);
   await click('desk-stop');await p.locator('#rateForm').waitFor();
   assert.ok(await p.evaluate(()=>window.mockVoice.closed&&window.mockVoice.track.readyState==='ended'));
   await p.evaluate(()=>window.mockVoice.ctx.close());
   assert.equal(starts,1);assert.equal(lists,at);await click('close');
   console.log('Mock microphone permission, frames, stop and review OK');
  }
  await click('leave');
  assert.deepEqual(errors,[]);await p.close();console.log(width,'OK');
 }
 }finally{stub?.close();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
