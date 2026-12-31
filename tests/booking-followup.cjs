'use strict';
// A synthetic shell for the real Service module. No browser storage, network or live data.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const M=require('../stopflow-093-service-model.js'),F=require('../stopflow-135-booking-followup.js');
const read=file=>fs.readFileSync(require.resolve('../'+file),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const people=[{id:'one',name:'Alix'},{id:'two',name:'Noa'}];
const access=(mode='tablet',list=people)=>({can_view:true,can_manage:true,timezone:'Europe/Brussels',attribution:{mode,people:mode==='tablet'?list:[]}});
const data={rooms:[{id:'r',active:true,name:'Salle'},{id:'q',active:true,name:'Terrasse'}],
 tables:[{id:'table',room_id:'r',active:true,capacity:4,label:'10'},{id:'other',room_id:'q',active:true,label:'20'}],layouts:[],elements:[]};
const initial={id:'b',establishment_id:'e',room_id:'r',member_table_ids:[],contact_name:'Client fictif',phone:'+32000000000',contact_phone:'+32000000000',starts_at:'2026-12-29T18:00:00Z',ends_at:null,covers:4,status:'confirmed',presence_state:'expected',departure_explicit:false,version:1,invoice_payment:false,restomax_client_ready:false,note:''};
const created={author:'Alix',via:'tablet',declared:true,created:true,at:'2026-12-02T15:40:00Z',after:initial};
const edited={author:'Noa',via:'personal',created:false,at:'2026-12-04T15:10:00Z',before:initial,after:{...initial,covers:6,note:'secret'},note_changed:true,contact_changed:true};
test('Bruxelles, heure d’hiver et heure d’été',()=>{
 assert.equal(F.when(created.at),'2 décembre 2026 à 16 h 40');
 assert.equal(F.when('2026-07-04T15:10:00Z'),'4 juillet 2026 à 17 h 10');
 assert.equal(F.when(null),'Date inconnue');
});
test('La prise initiale reste visible après modification et annulation. Aucun texte de note ni de contact.',()=>{
 const cancelled={author:'Noa',via:'personal',at:'2026-12-04T16:05Z',before:edited.after,after:{...edited.after,status:'cancelled'}};
 const html=F.timeline(M,data,[cancelled,edited,{before:initial,after:initial},created]);
 assert.match(html,/Prise par Alix/);
 assert.match(html,/Suivi · 3/);
 assert.match(html,/Tablette principale · prénom sélectionné/);
 assert.match(html,/Noa<\/strong> a modifié la réservation/);
 assert.match(html,/4 décembre 2026 à 16 h 10/);
 assert.match(html,/Couverts.*<s>4<\/s>.*→.*<b>6<\/b>/);
 assert.match(html,/Note modifiée/);
 assert.match(html,/Coordonnées modifiées/);
 assert.doesNotMatch(html,/secret|Client fictif|32000000000/);
 assert.ok(html.indexOf('a annulé')<html.indexOf('a modifié')&&html.indexOf('a modifié')<html.indexOf('a pris'));
});
test('Plusieurs champs, placement, date, horaires, présence et facturation',()=>{
 const before={...initial,member_table_ids:['table']};
 const after={...before,room_id:'q',member_table_ids:['other'],starts_at:'2026-12-30T19:00Z',ends_at:'2026-12-30T23:00Z',departure_explicit:true,presence_state:'arrived',invoice_payment:true};
 const changes=F.changes(M,data,{before,after});
 assert.deepEqual(changes.map(c=>c.title),['Date','Arrivée prévue','Départ prévu','Salle','Tables','Présence','Paiement']);
 assert.deepEqual(changes[4],{title:'Tables',from:'10',to:'20'});
 assert.equal(changes[2].to,'00 h 00 · lendemain');
 assert.deepEqual(F.changes(M,data,{before:{...before,member_table_ids:['table','other']},after:{...before,member_table_ids:['other','table']}}),[]);
});
test('Aucune attribution inventée et échappement des noms',()=>{
 assert.match(F.timeline(M,data,[]),/Prise initiale non renseignée/);
 for(const [via,name] of [['tablet','Tablette principale'],['web','En ligne'],['zenchef','Zenchef'],['unknown','Auteur non renseigné']]){
  const html=F.timeline(M,data,[{...created,author:null,declared:false,via}]);
  assert.ok(html.includes(name));assert.doesNotMatch(html,/Alix|prénom sélectionné/);
 }
 assert.match(F.timeline(M,data,[{...created,author:'<test>'}]),/&lt;test&gt;/);
});
function fixture(extra={}){
 const S={bookingAccess:access(),form:{},est:'e',key:'k',seq:1,rows:[initial],data,selectedBooking:'b',detailOpen:true};
 const follow=F.connect({S,M,current:k=>k===S.key,ask:async()=>true,rpc:async()=>access(),...extra});
 return {S,follow};
}
test('Le choix est obligatoire sur chaque nouveau formulaire, jamais sur un compte personnel',()=>{
 const {S,follow:f}=fixture();
 assert.match(f.picker(S.form,'Prise par'),/required.*disabled selected.*Alix.*Noa/);
 assert.throws(()=>f.operator(S.form),{code:'22023'});
 f.choose({name:'bookingOperator',value:'unknown'});assert.throws(()=>f.operator(S.form),{code:'22023'});
 f.choose({name:'bookingOperator',value:'one'});assert.equal(f.operator(S.form),'one');
 S.form={};assert.throws(()=>f.operator(S.form),{code:'22023'});
 S.bookingAccess=access('personal');assert.equal(f.picker(S.form,'Prise par'),'');
 f.choose({name:'bookingOperator',value:'one'});assert.equal(f.operator(S.form),undefined);
});
test('Droits retirés pendant l’ouverture de la fiche',async()=>{
 const {S,follow:f}=fixture({rpc:async()=>access('tablet',[people[1]])});
 const host={};f.choose({name:'bookingOperator',value:'one'});
 f.sync({querySelector:q=>q==='.sf135-picker'?host:null});await settle();
 assert.doesNotMatch(host.outerHTML,/Alix/);assert.match(host.outerHTML,/Noa/);
 assert.throws(()=>f.operator(S.form),{code:'22023'});
});
test('Changement de fiche ou de session avant le retour de la requête',async()=>{
 let resolve;
 const {S,follow:f}=fixture({rpc:()=>new Promise(r=>resolve=r)});
 S.form=null;const host={innerHTML:'',querySelector:()=>null};
 f.sync({querySelector:()=>host});S.selectedBooking='another';f.sync({querySelector:()=>null});
 resolve([created]);await settle();assert.equal(host.innerHTML,'');
 S.selectedBooking='b';f.sync({querySelector:()=>host});f.invalidate();resolve([created]);await settle();assert.equal(host.innerHTML,'');
});
test('Le suivi en erreur reste consultable après une nouvelle tentative',async()=>{
 let count=0;
 const {S,follow:f}=fixture({rpc:async()=>{if(!count++)throw Error();return [created]}});
 S.form=null;const host={innerHTML:'',querySelector:()=>null},node={querySelector:()=>host};
 f.sync(node);await settle();assert.match(host.innerHTML,/retry-history/);
 f.invalidate();f.sync(node);await settle();assert.match(host.innerHTML,/Prise par Alix/);
});
test('Confirmation interrompue en cas de changement de version',async()=>{
 const {S,follow:f}=fixture({ask:async()=>{S.rows=[{...initial,version:2}];return 'one'}});
 assert.equal(await f.confirm(initial,'Annulation',{},'Annulation par'),false);
});
test('Le vrai dialogue respecte le choix obligatoire et garde les autres confirmations inchangées',async()=>{
 const elements=[];
 const document={body:{appendChild(){}},createElement(tag){
  const node={tag,dataset:{},options:[],value:'',append(){},insertBefore(){},focus(){},showModal(){},remove(){this.removed=true},setAttribute(){},add(o){this.options.push(o)},reportValidity(){return !!this.value}};
  elements.push(node);return node;
 }};
 const window={};
 vm.runInNewContext(read('stopflow-097-dialogs.js'),{window,document,Option:class{constructor(text,value){Object.assign(this,{text,value})}}});
 const ask=window.stopflowDialogs.confirm;
 const result=ask('Test',{bookingPeople:people,bookingLabel:'Annulation par'});
 const picker=elements.find(x=>x.tag==='select'),ok=()=>elements.findLast(x=>'dialogAccept' in x.dataset).onclick();
 assert.ok(picker.required&&picker.options[0].disabled);ok();assert.ok(!elements[0].removed);
 picker.value='two';ok();assert.equal(await result,'two');
 const abort=ask('Test',{bookingPeople:people});elements.findLast(x=>'dialogCancel' in x.dataset).onclick();assert.equal(await abort,false);
 const plain=ask('Test');ok();assert.equal(await plain,true);
 assert.equal(elements.filter(x=>x.tag==='select').length,2);
});

async function service(mode='tablet',start=initial,options={}){
 let row=start,block=null;
 const storage=new Map(),writes=[],questions=[],calls=[];
 const log={innerHTML:'',querySelector:()=>null};
 const node={innerHTML:'',querySelector(q){return q==='.sf135-history'&&this.innerHTML.includes('sf135-history')?log:null},querySelectorAll:()=>[]};
 const window={stopflowServiceModel:M,stopflowBookingFollowup:F,stopflowReservations:{bookingContext:()=>({actor:'u',establishmentId:'e'})},
  stopflowDialogs:{confirm:async(msg,opts)=>{questions.push(opts);return opts?.bookingPeople?'two':true}},addEventListener(){}};
 const sessionStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const document={getElementById:id=>id==='sf93Service'?node:null,querySelectorAll:()=>[]};
 const rpc=async(name,args)=>{
  calls.push(name);
  if(name==='reservations_context')return {data:{establishments:[{id:'e'}]}};
  if(name==='reservations_booking_context'){
   if(options.alreadyOpen&&calls.filter(n=>n===name).length===1)return {data:{can_view:true,can_manage:true,timezone:'Europe/Brussels'}};
   return {data:{...access(mode),can_manage:!options.denied}};
  }
  if(name==='reservations_read')return {data};
  if(name==='reservations_service_day')return {data:row?[row]:[]};
  if(name==='reservations_service_groups')return {data:[]};
  if(name==='reservations_service_state')return {data:{
   position_day:args.p_day,hidden_plans:[],table_blocks:block?[block]:[],
   block_services:args.p_day==='2026-12-29'?(options.over?['soir']:['midi','soir']):[],
   closures:options.closed?[{first_day:args.p_day,last_day:args.p_day,service:'midi',active:true}]:[]
  }};
  if(name==='reservations_service_block'){
   if(args.p_check)return {data:block};
   writes.push({name,args});
   if(options.conflict)return {error:{message:'SERVICE_BLOCK_CHANGED',code:'40001'}};
   block={day:args.p_day,period:args.p_period,establishment_id:args.p_est,room_id:args.p_room,
    table_id:args.p_table,blocked:args.p_blocked,revision:args.p_revision+1};
   if(options.loseAck)throw Error('Network');
   return {data:block};
  }
  if(name==='reservations_service_history')return {data:[created]};
  if(name==='reservations_booking_one')return {data:row};
  if(name==='reservations_service_preview')return {data:{reservations:[],capacity:10,covers:4,token:'ok'}};
  const action=name==='reservations_tablet_action'?args.p_action:({reservations_service_confirm:'operation',reservations_service_presence:'presence',reservations_cancel_booking:'cancel'})[name];
  if(!action)throw Error('RPC inattendue '+name);
  writes.push({name,args});
  if(options.alreadyOpen&&name!=='reservations_tablet_action')return {error:{code:'22023',message:'BOOKING_OPERATOR_REQUIRED'}};
  const a=args.p_args||args,p=a.p_payload;
  if(action==='operation')row={...initial,id:p.id,contact_phone:M.phone(p.phone),contact_name:p.name,version:(p.version||0)+1,covers:p.covers,note:p.note,member_table_ids:p.ids||[]};
  if(action==='presence'&&a.p_state==='expected')row={...row,version:row.version+1,presence_state:'expected',arrived_at:null,departed_at:null};
  else if(action==='presence')row={...row,version:row.version+1,presence_state:a.p_state,[a.p_state+'_at']:'2026-12-29T18:05Z'};
  if(action==='cancel')row={...row,version:row.version+1,status:'cancelled'};
  return {data:row};
 };
 class TestDate extends Date{constructor(...a){super(...(a.length?a:['2026-12-29T11:00:00Z']))}}
 vm.runInNewContext(read('stopflow-093-service.js'),{window,document,Date:TestDate,crypto:require('node:crypto'),AbortController,sessionStorage,supabaseClient:{rpc},setTimeout,clearTimeout,console});
 await window.stopflowService.mount();
 const click=async(a,id='b')=>{node.onclick({preventDefault(){},target:{closest:q=>q==='[data-service-action]'?{dataset:{serviceAction:a,id}}:null}});await settle()};
 const input=(name,value)=>node.oninput({target:{name,value}});
 const submit=async()=>{node.onsubmit({preventDefault(){},target:{id:'sf93BookingForm'}});await settle()};
 return {node,log,click,input,submit,questions,calls,writes,storage};
}
test('Service partagé, création bloquée sans prénom, enregistrement et remise à zéro',async()=>{
 const s=await service('tablet',null);
 await s.click('new');
 assert.ok(s.node.innerHTML.includes('Prise par'));
 for(const [k,v] of Object.entries({name:'Client fictif',phone:initial.phone,covers:'4',arrival:'19:00'}))s.input(k,v);
 await s.submit();
 assert.equal(s.writes.length,0);assert.ok(s.node.innerHTML.includes('Choisissez votre prénom'));
 s.input('bookingOperator','one');await s.submit();
 assert.equal(s.writes.length,1);
 const {name,args}=s.writes[0];assert.equal(name,'reservations_tablet_action');
 assert.equal(args.p_operator,'one');assert.equal(args.p_action,'operation');
 assert.ok(!('operatorId' in args.p_args.p_payload));
 assert.ok(s.node.innerHTML.includes('Réservation enregistrée et relue'));assert.equal(s.storage.size,0);
 await s.click('new');assert.ok(s.node.innerHTML.includes('disabled selected>Choisir mon prénom'));
 assert.ok(!s.node.innerHTML.includes('value="one" selected'));
});
test('Activation pendant une saisie, aucune nouvelle tentative automatique et conservation des couverts',async()=>{
 const s=await service('tablet',initial,{alreadyOpen:true});
 await s.click('select');await s.click('edit');
 assert.ok(!s.node.innerHTML.includes('bookingOperator'));
 s.input('covers','6');await s.submit();
 assert.equal(s.writes.length,1);assert.equal(s.storage.size,0);
 assert.ok(s.node.innerHTML.includes('Choisissez votre prénom')&&s.node.innerHTML.includes('bookingOperator'));
 s.input('bookingOperator','one');await s.submit();
 assert.equal(s.writes.length,2);
 assert.equal(s.writes[1].args.p_args.p_payload.covers,6);
 assert.equal(s.writes[1].args.p_operator,'one');assert.equal(s.storage.size,0);
});
test('Service partagé, lecture à l’ouverture puis modification de 4 à 6 par une autre personne',async()=>{
 const s=await service();
 assert.ok(!s.calls.includes('reservations_service_history'));
 await s.click('select');assert.match(s.log.innerHTML,/Prise par Alix/);
 await s.click('edit');assert.ok(s.node.innerHTML.includes('Modification par'));
 s.input('covers','6');s.input('bookingOperator','two');await s.submit();
 assert.equal(s.writes[0].args.p_args.p_payload.covers,6);
 assert.equal(s.writes[0].args.p_operator,'two');assert.equal(s.storage.size,0);
});
test('Service individuel, identité du compte uniquement',async()=>{
 const s=await service('personal');
 await s.click('select');await s.click('edit');
 assert.ok(!s.node.innerHTML.includes('bookingOperator'));
 s.input('bookingOperator','two');s.input('covers','6');await s.submit();
 assert.equal(s.writes[0].name,'reservations_service_confirm');
 assert.ok(!JSON.stringify(s.writes).includes('two'));assert.equal(s.storage.size,0);
});
test('Service partagé, placement confirmé séparément',async()=>{
 const s=await service();
 await s.click('select');await s.click('place');await s.click('table','table');
 assert.ok(s.node.innerHTML.includes('Placement par'));
 await s.click('placement-confirm');assert.equal(s.writes.length,0);
 s.input('bookingOperator','one');await s.click('placement-confirm');
 assert.equal(s.writes[0].args.p_operator,'one');assert.equal(s.writes[0].args.p_args.p_payload.mode,'manual');assert.equal(s.storage.size,0);
});
for(const mode of ['tablet','personal'])test('Service '+mode+', arrivée, départ et annulation',async()=>{
 const s=await service(mode);
 await s.click('select');await s.click('presence');await s.click('depart');
 const t=await service(mode);await t.click('select');await t.click('cancel');
 assert.equal(s.writes.length,2);assert.equal(t.writes.length,1);
 assert.equal(s.storage.size+t.storage.size,0);
 if(mode==='tablet'){
  assert.deepEqual([...s.writes,...t.writes].map(w=>w.args.p_action),['presence','presence','cancel']);
  assert.ok([...s.writes,...t.writes].every(w=>w.args.p_operator==='two'));
  assert.equal(t.questions.at(-1).bookingLabel,'Annulation par');
 }else{
  assert.deepEqual([...s.writes,...t.writes].map(w=>w.name),['reservations_service_presence','reservations_service_presence','reservations_cancel_booking']);
  assert.ok([...s.questions,...t.questions].every(q=>!q.bookingPeople));
 }
});

for(const mode of ['tablet','personal'])test('Service '+mode+' · table libre, blocage et libération sans fiche',async()=>{
 const s=await service(mode,null);
 await s.click('period','midi');await s.click('table','table');
 assert.match(s.node.innerHTML,/Table 10 · 4 places/);
 assert.match(s.node.innerHTML,/Bloquer sans réservation/);
 await s.click('block-table','midi');
 assert.match(s.node.innerHTML,/Libérer la table/);
 assert.doesNotMatch(s.node.innerHTML,/id="sf93BookingForm"|name="phone"|data-service-action="reserve-table"/);
 await s.click('reserve-table','midi');assert.doesNotMatch(s.node.innerHTML,/id="sf93BookingForm"/);
 await s.click('period','soir');await s.click('table','table');
 assert.match(s.node.innerHTML,/Réserver cette table/);assert.doesNotMatch(s.node.innerHTML,/Libérer la table/);
 await s.click('period','midi');await s.click('table','table');await s.click('release-table','midi');
 assert.match(s.node.innerHTML,/Bloquer sans réservation/);
 assert.equal(s.writes.length,2);
 for(const [index,w] of s.writes.entries()){
  assert.equal(w.name,'reservations_service_block');
  assert.equal(w.args.p_operator,mode==='tablet'?'two':null);
  assert.equal(w.args.p_revision,index);assert.equal(w.args.p_blocked,index===0);
  assert.equal(w.args.p_period,'midi');assert.equal(w.args.p_day,'2026-12-29');
  assert.equal(w.args.p_table,'table');assert.equal(w.args.p_room,'r');assert(!w.args.p_payload);
 }
 assert.equal(s.storage.size,0);
 assert.equal(s.calls.filter(n=>n==='reservations_service_block').length,4);
});
test('Demain · formulaire prérempli, aucun blocage, même par action forcée',async()=>{
 const s=await service('personal',null);
 await s.click('next-day');await s.click('table','table');
 assert.equal((s.node.innerHTML.match(/Réserver cette table/g)||[]).length,2);
 assert.doesNotMatch(s.node.innerHTML,/Bloquer sans réservation|Libérer la table/);
 await s.click('block-table','soir');assert.equal(s.writes.length,0);
 await s.click('reserve-table','soir');
 assert.match(s.node.innerHTML,/name="date"[^>]+value="2026-12-30"/);
 assert.match(s.node.innerHTML,/Table 10 · Salle/);
 assert.match(s.node.innerHTML,/✓ Table 10/);
 assert.match(s.node.innerHTML,/name="phone"[^>]+required/);
 const hours=s.node.innerHTML.split('name="arrival"')[1].split('</select>')[0];
 assert.doesNotMatch(hours,/value="12:00"/);assert.match(hours,/value="19:00"/);
 assert.equal(s.writes.length,0);
});
test('Sélection par table ou nom · arrivée, correction et départ sans formulaire',async()=>{
 const s=await service('tablet',{...initial,member_table_ids:['table'],phone:null,contact_phone:null});
 await s.click('table','table');
 for(const name of ['Marquer arrivé','Déplacer','Modifier','Annuler la réservation'])assert(s.node.innerHTML.includes(name));
 assert.match(s.node.innerHTML,/class="sf93-list"/);assert.match(s.node.innerHTML,/class="sf93-floor"/);
 assert.doesNotMatch(s.node.innerHTML,/name="phone"|Bloquer sans réservation/);
 await s.click('presence');assert.match(s.node.innerHTML,/Annuler le pointage/);
 await s.click('undo-arrival');assert.match(s.node.innerHTML,/Marquer arrivé/);
 await s.click('presence');await s.click('presence');
 assert.deepEqual(s.writes.map(w=>w.args.p_args.p_state),['arrived','expected','arrived','departed']);
 assert(s.writes.every(w=>w.args.p_action==='presence'&&w.args.p_operator==='two'&&!w.args.p_args.p_phone));
 await s.click('table','table');assert.match(s.node.innerHTML,/Réserver cette table/);
});
test('Service fermé, tablette sans droits, service terminé et conflit entre appareils',async()=>{
 for(const option of ['closed','denied','over']){
  const s=await service('tablet',null,{[option]:true});
  await s.click('period','midi');await s.click('table','table');
  assert.doesNotMatch(s.node.innerHTML,/Bloquer sans réservation/);
  if(option!=='over')assert.doesNotMatch(s.node.innerHTML,/Réserver cette table/);
  await s.click('block-table','midi');assert.equal(s.writes.length,0);
 }
 const conflict=await service('personal',null,{conflict:true});
 await conflict.click('period','soir');await conflict.click('table','table');await conflict.click('block-table','soir');
 assert.match(conflict.node.innerHTML,/statut de cette table a changé/);
 assert.equal(conflict.storage.size,0);assert.equal(conflict.writes.length,1);
});
test('Relecture après perte réseau · la même intention est conservée',async()=>{
 const s=await service('tablet',null,{loseAck:true});
 await s.click('table','table');await s.click('block-table','soir');
 assert.equal(s.storage.size,1);assert.equal(s.writes.length,1);
 await s.click('reconcile');
 assert.equal(s.storage.size,0);assert.equal(s.writes.length,1);
 assert.match(s.node.innerHTML,/Libérer la table/);
});
