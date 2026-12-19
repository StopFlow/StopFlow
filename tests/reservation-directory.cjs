'use strict';
// Aucune dépendance externe. Le DOM, les contacts et les points d'entrée sont simulés.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const lib=require('../stopflow-123-clients.js');
const client={id:'a',phone:'+32470000102',name:'Arthur <Exemple>',email:'a@example.invalid',created_at:null};
const wait=()=>new Promise(r=>setImmediate(r));
const visit=(d,more={})=>({status:'confirmed',presence_state:'departed',starts_at:d+'T10:00Z',arrived_at:d+'T10:04Z',...more});
test('date belge, année bissextile et inscription inconnue',()=>{
  assert.equal(lib.day('2026-07-01T22:20Z'),'2026-07-02');
  assert.equal(lib.anniversary('2024-02-29'),'2027-02-28');
  assert.match(lib.registered(null),/inconnue/);
  assert.match(lib.registered('2026-12-19T23:05Z'),/20\/12\/2026/);
});
test('nouveau délai uniquement après une visite honorée',()=>{
  const past=[visit('2020-03-04'),visit('2024-03-02'),visit('2025-03-04',{status:'cancelled'}),visit('2025-03-05',{presence_state:'no_show'})];
  assert.equal(lib.retention(past,'2026-12-19').due,'2027-03-02');
  assert.match(lib.retention(past,'2027-03-02').info,/atteinte/);
});
test('réservation future, service en cours et dates ambiguës',()=>{
  const check=x=>lib.retention([visit('2019-05-01'),x],'2026-12-19').info;
  assert.match(check(visit('2027-01-03',{presence_state:'expected',arrived_at:null})),/protégée/);
  assert.match(check(visit('2026-12-19',{presence_state:'arrived'})),/protégée/);
  assert.match(check(visit('2025-03-05',{arrived_at:null})),/vérifier pour calculer/);
  assert.match(lib.retention([],'2026-12-19').info,/vérifier/);
});
test('identité inchangée et valeur précédente requise pour une correction',()=>{
  assert.deepEqual(lib.parameters(client,' Catherine ','  ','E'),{p_est:'E',p_id:'a',p_expected:{name:client.name,phone:client.phone,email:client.email},p_name:'Catherine',p_email:null});
});
function fake(){
  const nodes=new Map(),classes=new Set();
  return {isConnected:true,innerHTML:'',value:'',classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)},
    querySelector(k){if(!nodes.has(k))nodes.set(k,fake());return nodes.get(k)},
    querySelectorAll(k){if(k==='[data-order]')return this.orders=['asc','desc','newest','oldest'].map(order=>({dataset:{order}}));return []},
    appendChild(n){this.dialog=n},insertAdjacentHTML(_,s){this.innerHTML+=s},setAttribute(){},focus(){},showModal(){this.open=true},close(){this.open=false;this.onclose?.()},remove(){this.isConnected=false}};
}
function scene({mobile=false,manage=true,rpc}={}){
  const host=fake(),calls=[],reserved=[],fallback=[];
  const ctx=vm.createContext({window:{matchMedia:()=>({matches:mobile})},document:{createElement:()=>fake()},clearTimeout,setTimeout,
    FormData:class{get(k){return k==='clientName'?'Catherine':''}}});
  vm.runInContext(src('stopflow-123-clients.js'),ctx);
  const api=ctx.stopflowDirectory;
  const io={current:()=>true,manage:()=>manage,est:'E',interval:()=>'12 h',tables:()=>'Table 1',reserve:c=>reserved.push(c),legacy:()=>fallback.push(true),
    rpc:async (n,a)=>{calls.push([n,a]);if(rpc)return rpc(n,a);
      if(n==='reservations_client_directory')return {items:[client],total:1};
      if(n==='reservations_service_clients')return {client,history:[{...visit('2024-03-04'),contact_name:'Ancien nom'}]};
      throw Error('appel inattendu')}};
  const get=k=>host.querySelector(k);
  return {api,io,get,host,calls,reserved,fallback,start:()=>api.start(host,io)};
}
test('ouverture directe, historique, échappement, aide et réservation',async()=>{
  const s=scene();s.start();await wait();
  assert.match(s.host.innerHTML,/placeholder="Tél. \/ Nom"/);
  assert.equal(s.calls[0][1].p_query,'');assert.equal(s.calls[1][1].p_phone,client.phone);
  assert.match(s.get('.sf123-list').innerHTML,/Arthur &lt;Exemple&gt;/);
  assert.match(s.get('.sf123-profile').innerHTML,/Ancien nom/);
  s.get('.sf123-help').onclick();assert.match(s.host.dialog.innerHTML,/Aucune suppression/);
  s.get('.sf123-reserve').onclick();assert.equal(s.reserved[0].id,client.id);
});
test('petit écran, ouverture volontaire et retour, sans modification pour la lecture seule',async()=>{
  const s=scene({mobile:true,manage:false});s.start();await wait();
  assert.equal(s.calls.length,1);s.get('.sf123-list').onclick({target:{closest:()=>({dataset:{clientId:client.id}})}});await wait();
  assert.ok(s.host.classList.contains('sf123-open'));assert.match(s.get('.sf123-profile').innerHTML,/RGPD/);
  assert.doesNotMatch(s.get('.sf123-profile').innerHTML,/Modifier|Réserver pour/);
  s.api.edit(s.host,client,s.io,()=>assert.fail());assert.equal(s.host.dialog,undefined);
  s.get('.sf123-back').onclick();assert.ok(!s.host.classList.contains('sf123-open'));
});
test('pas de résultats périmés et bouton pour effacer une recherche vide',async()=>{
  let finish;
  const s=scene({mobile:true,rpc:(_,a)=>a.p_query?{total:0,items:[]}:new Promise(r=>finish=r)});
  s.start();const input=s.get('input');input.value='  Zoé ';input.oninput();input.onkeydown({key:'Enter',preventDefault(){}});await wait();
  finish({total:1,items:[client]});await wait();
  assert.equal(s.calls[1][1].p_query,'Zoé');assert.match(s.get('.sf123-list').innerHTML,/Effacer la recherche/);
  assert.doesNotMatch(s.get('.sf123-list').innerHTML,/Arthur/);
});
test('navigation après 50 fiches, quatre choix de tri, retour à la première page',async()=>{
  const s=scene({mobile:true,rpc:()=>({total:51,items:[client]})});s.start();await wait();
  s.get('.sf123-pages').onclick({target:{closest:()=>({dataset:{step:'1'}})}});await wait();
  assert.equal(s.calls.at(-1)[1].p_offset,50);
  s.get('.sf123-filter').onclick();const d=s.host.dialog;
  assert.equal(d.orders.length,4);d.orders[2].onclick();await wait();
  assert.equal(s.calls.at(-1)[1].p_offset,0);assert.equal(s.calls.at(-1)[1].p_sort,'newest');
  assert.match(s.get('.sf123-list').innerHTML,/inconnue/);
});
test('réponse tardive après sortie ignorée',async()=>{
  const s=scene();s.start();s.host.isConnected=false;await wait();assert.equal(s.calls.length,1);assert.equal(s.get('.sf123-list').innerHTML,'');
});
test('refus de droits sur le détail efface la liste, sans solution de contournement',async()=>{
  const s=scene({rpc:n=>{if(n==='reservations_service_clients')throw {code:'42501'};return {total:1,items:[client]}}});
  s.start();await wait();assert.match(s.host.innerHTML,/indisponible pour ce compte/);assert.equal(s.fallback.length,0);
});
test('délai serveur, réessai avec la même recherche puis liste disponible',async()=>{
  let slow=true;
  const s=scene({mobile:true,rpc:()=>{if(slow)throw {code:'57014'};return {total:4249,items:[client]}}});
  s.start();await wait();
  assert.match(s.get('.sf123-list').innerHTML,/trop de temps/);
  assert.doesNotMatch(s.get('.sf123-list').innerHTML,/connexion|Internet|57014/);
  assert.equal(s.fallback.length,0);
  slow=false;await s.get('.sf123-retry').onclick();
  assert.equal(s.get('[role=status]').textContent,'4249 clients');
  assert.match(s.get('.sf123-pages').innerHTML,/1 \/ 85/);
  assert.equal(s.calls.length,2);
  assert.deepEqual(s.calls[0],s.calls[1]);
});
test('ancienne recherche uniquement si la procédure est absente, réessai si réseau coupé',async()=>{
  for(const code of ['PGRST202','NETWORK']){
    const s=scene({rpc:()=>{throw {code}}});s.start();await wait();
    assert.equal(s.fallback.length,code==='NETWORK'?0:1);
    if(code==='NETWORK')assert.match(s.get('.sf123-list').innerHTML,/Réessayer/);
  }
});
test('correction autorisée, double clic unique, conflit ou réponse incertaine sans confirmation erronée',async()=>{
  for(const code of ['ok','40001','incomplete']){
    const s=scene({rpc:(name,a)=>{assert.equal(name,'reservations_correct_client');if(code==='40001')throw {code};return code==='ok'?{...client,name:a.p_name,email:null}:{};}});
    let changed=null;s.api.edit(s.host,client,s.io,c=>changed=c);const d=s.host.dialog,form=d.querySelector('form'),e={preventDefault(){},stopPropagation(){}};
    await Promise.all([form.onsubmit(e),form.onsubmit(e)]);assert.equal(s.calls.length,1);
    if(code==='ok'){assert.equal(changed.name,'Catherine');assert.equal(d.open,false)}
    else{assert.equal(changed,null);assert.ok(d.open);assert.match(form.querySelector('[role=alert]').textContent,code==='40001'?/changé/:/non confirmé/)}
  }
});
function service({can_view=true,can_manage=true}={}){
  const node={innerHTML:'',querySelector(k){return k==='#sf123Directory'&&this.innerHTML.includes('id="sf123Directory"')?{}:null},replaceChildren(){this.innerHTML=''}};
  const calls=[],session={actor:'agent',establishmentId:'E'};
  const data={reservations_context:{establishments:[{id:'E'}]},reservations_booking_context:{can_view,can_manage,timezone:'Europe/Brussels'},reservations_service_day:[],
    reservations_read:{rooms:[],tables:[],layouts:[],elements:[]},reservations_service_groups:[],reservations_service_state:{hidden_plans:[],closures:[],can_close:false},reservations_service_clients:{client,history:[]}};
  const ctx={node,calls,session,document:{getElementById:()=>node},crypto:{randomUUID:()=>'form'},sessionStorage:{getItem:()=>null},addEventListener(){},
    stopflowReservations:{bookingContext:()=>session},stopflowServiceModel:require('../stopflow-093-service-model.js'),
    stopflowDialogs:{confirm:async()=>true},stopflowDirectory:{start(_,io){ctx.io=io},edit(_host,c,_io,after){after({...c,name:'Catherine',email:null})}},
    supabaseClient:{async rpc(n){calls.push(n);if(!(n in data))throw Error(n);return{data:data[n]}}}};
  ctx.window=ctx;vm.runInNewContext(src('stopflow-093-service.js'),ctx);
  ctx.tap=a=>node.onclick({target:{closest:k=>k==='[data-service-action]'?{dataset:{serviceAction:a}}:null},preventDefault(){}});
  return ctx;
}
test('adaptateur V1, ouvrir une fiche, préremplir, corriger, retirer le contact si le numéro change',async()=>{
  const s=service(),app=s.stopflowService;await app.mount();await app.openClients();assert.ok(s.io?.manage());
  s.io.reserve(client);await wait();assert.match(s.node.innerHTML,/sf93BookingForm/);assert.match(s.node.innerHTML,/Arthur &lt;Exemple&gt;/);assert.match(s.node.innerHTML,/correct-contact/);
  assert.ok(app.dirty());s.tap('correct-contact');await wait();assert.match(s.node.innerHTML,/value="Catherine"/);
  s.node.oninput({target:{name:'phone',value:'0470000109'}});
  await s.node.onchange({target:{name:'invoice_payment',checked:true,form:{scrollTop:0}}});
  assert.match(s.node.innerHTML,/0470000109/);assert.doesNotMatch(s.node.innerHTML,/Catherine|Arthur|a@example\.invalid|correct-contact/);
  assert.ok(s.calls.every(n=>!n.includes('create')));
});
test('réservation V1, retrouver par téléphone belge sans créer de fiche',async()=>{
  const s=service();await s.stopflowService.mount();s.tap('new');await wait();
  s.node.oninput({target:{name:'phone',value:'0470 00 01 02'}});s.tap('lookup');await wait();
  assert.equal(s.calls.at(-1),'reservations_service_clients');
  assert.match(s.node.innerHTML,/Arthur &lt;Exemple&gt;/);assert.match(s.node.innerHTML,/correct-contact/);
});
test('lecture seule, révocation et fermeture de session',async()=>{
  const s=service({can_manage:false}),app=s.stopflowService;await app.mount();await app.openClients();
  assert.ok(s.io.current());assert.equal(s.io.manage(),false);s.session.actor='autre';assert.ok(!s.io.current());
  app.reset();assert.equal(s.node.innerHTML,'');
  const denied=service({can_view:false});await denied.stopflowService.mount();await denied.stopflowService.openClients();assert.equal(denied.io,undefined);
});
test('intégration de la nouvelle vue avant le service et conservation des actions V1',()=>{
  const markup=src('index.html');assert.ok(markup.indexOf('stopflow-123-clients.js?')>0&&markup.indexOf('stopflow-123-clients.js?')<markup.indexOf('stopflow-093-service.js?'));
  assert.ok(markup.includes('stopflow-123-clients.css?'));
  for(const a of ['lookup','clients','service','new','edit','cancel','place','placement-confirm'])assert.ok(src('stopflow-093-service.js').includes("'"+a+"'"),a);
});
