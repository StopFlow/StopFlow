'use strict';
const assert=require('node:assert/strict');
const {actor}=require('./fixtures/recipe-db.cjs');
async function prepare(db,role,grants){
 await db.db.exec('reset role; truncate private.sf141_events,private.sf141_reads,private.sf141_entries');
 await db.db.exec("alter table public.profiles add column if not exists prenom text; alter table public.profiles add column if not exists nom text");
 await db.db.query("update public.profiles set prenom=case when id=$1 then 'Alex' else 'Camille' end,nom='Démo'",[actor(1)]);
 await db.db.query("delete from public.profile_permissions where profile_id=$1 and scope='cuisine'",[actor(2)]);
 if(role==='kitchen'){
   for(const k of ['journal.use','repairs.use']){
     grants.push({permission_key:k,scope:'cuisine'});
     await db.db.query("insert into public.profile_permissions values($1,$2,'cuisine')",[actor(2),k]);
   }
 }
 await db.use(role==='owner'?2:1,role==='owner'?['recipes.view']:[]);
 await db.db.exec('reset role');
 if(role==='owner')await db.db.query("insert into public.profile_permissions values($1,'journal.use','cuisine')",[actor(2)]);
 await db.db.exec('set role authenticated');
 const call=async(action,kind,data={})=>(await db.db.query('select public.pilot_journal($1,$2) data',[action,{kind,...data}])).rows[0].data;
 const {today}=await call('list','journal');
 await call('create','journal',{id:actor(521),team:'both',body:'Le groupe de 12 arrivera à 12 h 30. Prévoir une chaise haute.',day:today,shift:'lunch',urgent:true});
 await call('create','journal',{id:actor(522),team:'cuisine',body:'Réserver deux mousses au chocolat pour le service du soir.',day:today,shift:'dinner'});
 if(role==='kitchen'){
   await call('create','journal',{id:actor(523),team:'salle',body:'Confidentiel salle',day:today});
   await call('create','repairs',{id:actor(524),team:'both',equipment:'Téléphone',location:'Accueil',body:'Grésillements',urgent:true});
 }
 await db.use(role==='owner'?1:2,role==='kitchen'?['recipes.view']:[]);
}
async function exercise({p,role,width,home,card,tapCard,tap,field,errors}){
 const box=p.locator('#sf141Journal');
 const control=(name,root=box)=>root.locator('[data-j="'+name+'"]').first();
 const button=(name,root)=>control(name,root).tap();
 const filter=async key=>box.locator('[data-j=filter][data-value="'+key+'"]').tap();
 const input=key=>box.locator('[name="'+key+'"]');
 const submit=()=>box.locator('[type=submit]').tap();
 const expect=async words=>box.getByText(words,{exact:false}).first().waitFor();
 async function check(name){
   await p.waitForTimeout(170);assert.deepEqual(errors,[]);
   const overflow=await p.evaluate(()=>[...document.querySelectorAll('#sf141Journal:not(.hidden) :is(.j-grid,.j-shell,.j-entry,.j-panel,.j-controls),.sf141-voice[open]')]
     .filter(n=>n.scrollWidth>n.clientWidth+3||n.getBoundingClientRect().right>innerWidth+2).map(n=>n.className));
   assert.deepEqual(overflow,[],name);
   if(process.env.RECIPE_CAPTURES)await p.screenshot({path:process.env.RECIPE_CAPTURES+'/'+width+'-'+role+'-'+name+'.png'});
 }
 if(role==='none'){
    assert.equal(await card('zone:cuisine').count(),0);
    assert.equal(await p.locator('[data-home-go=journal],[data-home-go=repairs]').count(),0);
    await p.evaluate(()=>stopflowJournal.open('salle','journal'));assert.equal(await box.count(),0);return;
 }
 if(role==='kitchen'){
   await p.locator('[data-home-go=journal]').waitFor();
   assert.match(await p.locator('.sf131-profile').textContent(),/Cuisine/);
   assert.match(await p.locator('[data-home-go=journal]').innerText(),/2 notes à lire/);
   await p.locator('[data-quick-customize]').tap();await p.locator('[data-edit-slot="0"]').tap();
   for(const name of ['recipes','journal','repairs'])assert.equal(await p.locator('[data-quick-destination="'+name+'"]').count(),1);
   await p.keyboard.press('Escape');
   await p.locator('[data-home-go=repairs]').tap();await expect('Téléphone');await home();
   await p.locator('[data-home-go=journal]').tap();await expect('Le groupe de 12');
   assert.equal(await box.locator('[data-j=filter][data-value=unread]').getAttribute('aria-pressed'),'true');
   await filter('active');
 }else{
   await tapCard('zone:cuisine');await tapCard('journal.use');
 }
 await expect('Le groupe de 12');await check('carnet');
 assert.equal(await box.locator('[data-item]').count(),2);
 assert.match(await box.innerText(),/Camille D\.|Alex D\./);
 await button('read');await expect('Lecture enregistrée');
 assert.equal(await control('read').count(),1);
 await button('new');await input('team').selectOption('both');
 await box.locator('[data-j=when]').nth(2).tap();await input('shift').selectOption('dinner');
 await input('body').fill('Préparer la salle à l’étage pour 24 personnes.');
 assert.match(await box.locator('[data-date-label]').innerText(),/Service du/);
 await check('note');
 await home();await p.locator('[data-dialog-cancel]').tap();
 assert.match(await input('body').inputValue(),/24 personnes/);
 await submit();await expect('Note ajoutée');await expect('Après-demain');
 await filter('active');await expect('Le groupe de 12');
 await button('toggle');await p.locator('[data-dialog-accept]').tap();await expect('Note clôturée');
 await filter('closed');await expect('Le groupe de 12');await button('toggle');await p.locator('[data-dialog-accept]').tap();await expect('Note rouverte');
 if(role==='kitchen'){
    await filter('active');await expect('Le groupe de 12');
    assert.doesNotMatch(await box.innerText(),/Confidentiel salle/);
    await button('repairs');await expect('Téléphone');assert.equal(await control('follow').count(),0);
    await button('new');assert.equal(await input('team').locator('option[value=salle]').count(),0);await check('panne-signalement');
    return;
 }
 await home();await tapCard('zone:salle');await tapCard('journal.use');await expect('Le groupe de 12');
 await filter('future');await expect('24 personnes');assert.equal(await box.locator('[data-item]').count(),1);
 await p.locator('[data-pilot-action=back]').tap();await tapCard('repairs.use');
 await button('new');await input('equipment').fill('Lave-verres');await input('location').fill('Bar du rez-de-chaussée');
 await input('body').fill('Le cycle s’interrompt avant le rinçage.');await input('urgent').check();await check('panne-form');
 await submit();await expect('Panne enregistrée');await button('follow');
 await input('handler').fill('Atelier technique');await input('comment').fill('Passage confirmé pour demain matin.');
 await submit();await expect('Suivi enregistré');await check('panne');
 await button('follow');await input('state').selectOption('done');
 assert(!await input('due').isVisible());await input('comment').fill('Intervention terminée, cycle contrôlé.');await submit();
 await expect('Suivi enregistré');await button('history');await expect('Signalement');await check('historique');
 assert.equal(await box.locator('.j-history li').count(),3);
 await home();await tapCard('zone:cuisine');await tapCard('recipes.view');
 await p.evaluate(()=>{
   window.testStarts=0;
   window.SpeechRecognition=class{
     start(){window.testStarts++;window.testMic=this;this.onstart();}
     stop(){this.onend();}
     abort(){window.testAborted=true;}
     send(message){const result=[{transcript:message}];result.isFinal=true;this.onresult({results:[result]});}
   };
 });
 await tap('new');const notes=field('notes');await notes.fill('Faire fondre le chocolat.');
 await tap('dictate');assert.equal(await p.evaluate(()=>testStarts),0);
 const mic=k=>p.locator('[data-mic="'+k+'"]').tap();
 await mic('record');await p.evaluate(()=>testMic.send('Incorporer 200 g de sucre.'));
 assert.equal(await notes.inputValue(),'Faire fondre le chocolat.');
 await mic('stop');await check('dictee');
 await p.locator('.sf141-voice textarea').fill('Incorporer 120 g de sucre.');await mic('append');
 assert.equal(await notes.inputValue(),'Faire fondre le chocolat.\nIncorporer 120 g de sucre.');
 await tap('dictate');await mic('record');await p.evaluate(()=>testMic.onerror({error:'not-allowed'}));
 await p.getByText(/Accès au micro refusé/).waitFor();await mic('cancel');
 await tap('dictate');await mic('record');await p.evaluate(()=>{window.testAborted=false;testMic.send('Texte à ignorer');});await mic('cancel');
 assert(await p.evaluate(()=>testAborted&&!testMic.onresult));assert.doesNotMatch(await notes.inputValue(),/ignorer/);
 await p.evaluate(()=>{window.SpeechRecognition=null;window.webkitSpeechRecognition=null;});
 await tap('cancel');await p.locator('[data-dialog-accept]').tap();await tap('new');
 await p.getByText(/Pour dicter, utilisez/).waitFor();
 assert.equal(await p.locator('[data-rec=dictate]').count(),0);assert.deepEqual(errors,[]);
}
module.exports={prepare,exercise};
