/* StopFlow • avis Google à la demande. Activé uniquement sur le pilote. */
(() => {
 'use strict';
 const origin='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app';
 const redirect='https://mmrdpyhoawwoplbzqwag.supabase.co/functions/v1/stopflow-google-retour';
 const stages=['disabled','ready','waiting','returned','exchanging','choose','confirm','connected'];
 const messages={
  origin:'Ouvre StopFlow depuis l’adresse habituelle du pilote.',
  configuration:'La connexion Google doit encore être configurée par la direction.',
  denied:'Accès refusé. Vérifie le compte gestionnaire et les autorisations de la fiche.',
  expired:'L’accès Google a expiré ou a été retiré. Va dans Intégrations et choisis « Connecter Google ».',
  renewal:'Google n’a pas accordé le renouvellement. Recommence avec le compte qui gère L’Union et confirme l’autorisation.',
  location:'La fiche de L’Union à Nivelles n’a pas pu être confirmée. Vérifie le nom, l’adresse et le compte choisi.',
  ambiguous:'Plusieurs comptes ou fiches sont possibles. La direction doit identifier la bonne fiche avant la lecture.',
  no_access:'Ce compte ne donne accès à aucune fiche. Choisis le compte qui gère L’Union.',
  incomplete:'Google a transmis des informations incomplètes. Impossible de conclure à une absence d’avis.',
  busy:'La vérification est déjà en cours. Vérifie à nouveau dans un instant.',
  offline:'Vérification indisponible. Contrôle ta connexion et réessaie.',
  quota:'Limite de lecture Google atteinte. Attends quelques minutes avant de réessayer manuellement.',
  early:'Termine l’autorisation dans l’onglet Google, puis reviens ici.',
  interrupted:'L’affichage a été interrompu pendant la publication. Actualise Google pour vérifier le résultat avant tout autre envoi.',
  cleared:'L’aperçu temporaire a été effacé. Actualise Google pour revoir les avis.',
 };
 const labels={published:'Réponse publiée',none:'Sans réponse',unknown:'Réponse à vérifier',pending:'En cours de validation',rejected:'Réponse refusée'};
 const groups={all:'Tous',open:'Sans réponse',done:'Avec réponse',check:'À vérifier'};
 const choices={
  content:{all:'Tous les avis',text:'Avec commentaire',stars:'Note seule'},
  rating:{all:'Toutes les notes',one:'1 étoile',two:'2 étoiles',three:'3 étoiles',four:'4 étoiles',five:'5 étoiles'},
  order:{recent:'Plus récents',old:'Plus anciens',low:'Note croissante',high:'Note décroissante',updated:'Dernière modification'},
 };
 const defaults=()=>({query:'',content:'all',rating:'all',order:'recent'});
 const normalize=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[’‘]/g,"'");
 const pageSize=25;
 const group=x=>x.state==='published'?'done':x.state==='none'?'open':'check';
 function consentLink(value){
  const u=new URL(value),q=u.searchParams;
  if(u.origin!=='https://accounts.google.com'||u.pathname!=='/o/oauth2/v2/auth'||u.username||u.password||u.hash||
     q.get('redirect_uri')!==redirect||q.get('response_type')!=='code'||q.get('scope')!=='https://www.googleapis.com/auth/business.manage'||
     !/^1023816634048-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(q.get('client_id'))||
     !/^[0-9a-f]{64}$/.test(q.get('state'))||q.get('code_challenge_method')!=='S256'||q.get('access_type')!=='offline'||
     q.get('prompt')!=='consent select_account'||!/^[\w-]{43}$/.test(q.get('code_challenge'))||
     [...q.keys()].some(k=>q.getAll(k).length!==1))throw Error('URL');
  return u.href;
 }
 window.stopflowGoogle=({E,brand,btn,badge,tip,empty,date,time,signal,valid,current,draw,invoke,ico=()=>"",menu,connectedCard,fbDate,progress,publish=false,assist,find=()=>null,writeHints=()=>({}),refreshTools=()=>''})=>{
  let link={stage:'idle'},url='',issue='',preview=null,view=false,mode='all',index=0,detail=false,timer,epoch=0,loading=false;
  let filters=defaults(),filtersOpen=false,pageNo=0,lastRead=null,following=false,pending=null;
  const connected=()=>link.stage==='connected'&&((link.renewable&&link.until===null)||link.until>Date.now());
  // One volatile draft. No session storage and no work after hide, expiry or sign-out.
  let editor=null,notice='',displayIndex=-1,flight=null;
  const bytes=text=>new TextEncoder().encode(text).length;
  const canWrite=x=>!!(publish&&link.renewable&&connected()&&x?.ref&&!x.incomplete&&
   ['none','published','rejected'].includes(x.state));
  const changed=()=>!!editor&&(editor.body!==editor.base||!!editor.proposal||!!editor.ticket);
  const warnings={
   reply_denied:'Google a refusé la demande. Vérifie le compte gestionnaire et la fiche.',
   reply_refused:'Google a refusé cette réponse. Relis l’avis et le texte avant tout nouvel envoi.',
   reply_quota:'Limite de publication Google atteinte. Vérifie l’avis plus tard.',
   duplicate:'Une tentative a déjà été enregistrée sur cette version. Actualise Google avant de continuer.',
   stale:'L’avis a changé ou la vérification a expiré. Actualise Google avant de continuer.',
   unchanged:'Modifie le texte avant de le vérifier.',
   uncertain:'Publication non confirmée. Actualise Google et vérifie l’avis avant toute nouvelle tentative.',
   ai_limit:'Plafond IA atteint. Tu peux toujours rédiger ta réponse.',
   ai_used:'Cette demande IA a déjà été traitée.',
   ai_disabled:'Aide IA indisponible. Tu peux écrire et publier manuellement.',
   ai_unavailable:'Proposition indisponible. Ton texte a été conservé.',
   correction_unsafe:'Correction indisponible. Vérifie la longueur, les coordonnées et le contenu du brouillon.',
  };
  const styles={direction:'Direction',naturel:'Naturel',court:'Court','posé':'Professionnel'};
  const meter=d=>bytes(d.body.trim()).toLocaleString('fr-BE')+' / 4 096 octets';
  const blocked=d=>!d.body.trim()||bytes(d.body.trim())>4096||d.body.trim()===d.base.trim()||d.locked;
  const button=(act,text,icon='',kind='lite',off=false,v='')=>btn('g-reply-'+act,text,icon,'btn '+kind,v,off);
  function composer(x,i){
   const d=editor;
   const call=x.state==='none'?'Répondre':x.state==='rejected'?'Corriger la réponse refusée':'Modifier la réponse';
   if(!d||d.item!==x){
    const waiting=x.state==='none'?'<span>Aucune réponse de L’Union à ce jour.</span>':'';
    if(canWrite(x))return `<div class="g-cta">${waiting}${button('start',call,'reply','primary',following,String(i))}</div>`;
    if(x.state==='pending')return tip('Google examine cette réponse. Actualise Google plus tard pour voir sa décision.');
    if(x.state==='none')return `<p class="g-wait">${waiting}${publish&&!link.renewable?' Reconnecte Google dans Intégrations pour répondre.':''}</p>`;
    return '';
   }
   const progress=d.progress?`<div role="status" class="g-working">${E(d.progress)}</div>`:'';
   const warning=d.warning?`<div role="alert" class="g-warning">${E(d.warning)}</div>`:'';
   if(d.ticket){
    return `<section class="g-editor g-confirm" tabindex="-1">
     <h3>${x.state==='none'?'Réponse publique':'Remplacement de la réponse'} · L’Union, Nivelles</h3>
     <p class="g-copy" dir="auto">${E(d.body.trim())}</p>
     <label class="g-ok"><input type="checkbox" name="gConsent" ${d.approved?'checked':''}>
      <span>Je confirme ${x.state==='none'?'la publication de cette réponse':'le remplacement de la réponse existante'} sur Google.</span></label>
     ${warning}${progress}
     <div class="g-tools">${button('back','Revenir au texte','arrow-left','bare')}
     ${button('send',x.state==='none'?'Publier sur Google':'Mettre à jour sur Google','send','primary',!d.approved||!!d.progress)}</div>
     </section>`;
   }
   const freeze=!!d.proposal||d.locked||!!d.progress;
   const proposal=d.proposal?`<section class="g-proposal" tabindex="-1">
     <h3>${d.proposalTitle}</h3><p class="g-copy" dir="auto">${E(d.proposal)}</p>
     <div class="g-tools">${button('reject','Garder mon texte','','bare')}${button('accept','Utiliser cette version','check')}</div>
    </section>`:'';
   return `<section class="g-editor" tabindex="-1">
    <div class="g-tools"><h3><label for="gBody">${x.answer?'Modifier la réponse de L’Union':'Ta réponse'}</label></h3>
     <small class="g-meter" ${bytes(d.body.trim())>4096?'data-over':''}>${meter(d)}</small></div>
    <textarea id="gBody" name="gBody" rows="5" autocomplete="off" dir="auto" placeholder="Écris ta réponse ou génère une proposition…" ${freeze?'readonly':''}>${E(d.body)}</textarea>
    ${freeze?'':`<div class="g-assist">
     <select name="gStyle" aria-label="Ton de la réponse">${Object.entries(styles).map(([k,t])=>`<option value="${k}" ${k===d.style?'selected':''}>${t}</option>`).join('')}</select>
     ${button('generate','Générer avec l’IA','sparkles')}${button('correct','Corriger avec l’IA','check','lite',!d.body.trim()||d.body.trim().length>1200)}
    </div>`}
    ${proposal}${!d.progress&&!d.locked?refreshTools('g-reply-polish'):''}${warning}${progress}
    ${!d.progress&&!proposal?`<div class="g-tools">${button('cancel',d.locked?'Fermer le brouillon':'Annuler','','bare')}
      ${d.locked?'':button('prepare','Vérifier ma réponse','arrow-right','primary',blocked(d))}</div>`:''}
    <small>Un dernier écran te permet de confirmer. Tu peux changer d’onglet. Ton brouillon reste disponible jusqu’à la fin de cette lecture de dix minutes, sauf fermeture ou rechargement.</small>
   </section>`;
  }
  function input(el){
   const d=editor;
   if(!d||!view||d.progress||d.locked)return;
   if(el.name==='gConsent'&&d.ticket){
    d.approved=el.checked===true;
    const send=find('[data-act="g-reply-send"]');if(send)send.disabled=!d.approved;
   }else if(!d.ticket&&!d.proposal){
    if(el.name==='gStyle'&&Object.hasOwn(styles,el.value))d.style=el.value;
    if(el.name!=='gBody')return;
    d.body=el.value;
    const counter=find('.g-meter');
    if(counter){counter.textContent=meter(d);counter.toggleAttribute('data-over',bytes(d.body.trim())>4096)}
    const prep=find('[data-act="g-reply-prepare"]'),proof=find('[data-act="g-reply-correct"]');
    if(prep)prep.disabled=!!blocked(d);
    if(proof)proof.disabled=!d.body.trim()||d.body.trim().length>1200;
   }
  }
  function redraw(target){
   const scroll=find('#workspace')?.scrollTop||0;
   draw();
   const area=find('#workspace');if(area)area.scrollTop=scroll;
   if(target&&typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{
    if(!view||!valid()||document.hidden)return;
    const el=find(target);
    el?.scrollIntoView?.({block:'nearest'});
    el?.focus?.({preventScroll:true});
   });
  }
  function closeDraft(){editor=null;notice=''}
  async function edit(action,v){
   if(!preview||!view||!connected()||following||loading||flight||document.hidden||!valid())return;
   if(action==='start'){
    const n=Number(v),x=preview.items[n];
    if(editor||n!==displayIndex||!canWrite(x))return;
    editor={item:x,base:x.answer||'',body:x.answer||'',style:'direction',variant:0};
    notice='';detail=true;index=n;redraw('#gBody');return;
   }
   const d=editor;
   if(!d||preview.items[index]!==d.item||d.progress)return;
   if(action==='cancel'){
    if(changed()&&!window.confirm('Fermer ce brouillon et perdre les modifications ?'))return;
    closeDraft();redraw('.g-cta button');return;
   }
   if(d.locked)return;
   if(action==='back'){d.ticket='';d.approved=false;redraw('#gBody');return}
   const polish=action==='polish'&&['warm','short','personal','again'].includes(v);
   if(polish)action='generate';
   if(d.proposal&&!polish){
    if(!['accept','reject'].includes(action))return;
    if(action==='accept')d.body=d.proposal;
    d.proposal='';redraw('#gBody');return;
   }
   const send=action==='send',ai=action==='generate'||action==='correct',proof=action==='correct';
   if(!canWrite(d.item)||!!d.ticket!==send||(!ai&&!send&&action!=='prepare'))return;
   if(send&&!d.approved||!ai&&blocked(d))return;
   const text=d.body.trim();
   if(send&&Date.now()>=d.expires){
    d.ticket='';d.approved=false;d.warning='Confirmation expirée. Vérifie à nouveau le texte.';return redraw('.g-editor');
   }
   if(ai){
    if(proof&&(!text||text.length>1200||/[<>@]|(?:https?|ftp):|www\.|(?:\d[\s()+./-]*){7}/iu.test(text)||
     d.item.body?.split(/\n/).some(s=>s.trim().length>12&&normalize(text).includes(normalize(s.trim()))))){
     d.warning='Retire les coordonnées et les extraits de l’avis. La correction accepte 1 200 caractères maximum.';return redraw('.g-editor');
    }
    const note=proof?'Envoyer ton brouillon à OpenAI pour en corriger les fautes ? Vérifie qu’il ne contient aucune donnée personnelle.':
     'Générer une proposition avec OpenAI à partir de la note et de thèmes généraux, sans transmettre le texte du client ?';
    if(!window.confirm(note+' Cette action réserve 0,01 $ US du budget mensuel. Rien ne sera publié.'))return;
   }
   const version=epoch,attempt=link.attempt,ctrl=new AbortController();
   flight=ctrl;
   const live=()=>valid()&&!document.hidden&&editor===d&&view&&epoch===version&&link.attempt===attempt;
   const timeout=setTimeout(()=>ctrl.abort(),ai?48000:43000);
   d.warning='';d.progress=ai?(proof?'Correction en cours…':'Rédaction en cours…'):send?'Envoi et vérification sur Google…':'Vérification de l’avis…';
   redraw('.g-working');
   let focus='.g-editor';
   try{
    await current();
    if(!live())return;
    if(ai){
     const result=await assist({channel:'google',ref:d.item.ref,attempt,requestId:crypto.randomUUID(),consent:true,
      ...(proof?{operation:'proofread',text}:{style:d.style,variant:d.variant,writing:writeHints(d.item,polish?v:'normal')})},ctrl.signal);
     await current();if(!live())return;
     if(ctrl.signal.aborted||typeof result?.draft!=='string'||!result.draft.trim()||result.draft.length>1200){
      d.warning=warnings[result?.error]||messages[result?.error]||warnings.ai_unavailable;return;
     }
     if(!proof)d.variant=(d.variant+1)%3;
     if(result.draft.trim()===text){d.warning='Aucun changement proposé. Ton texte est conservé.';return}
     d.proposal=result.draft.trim();
     d.proposalTitle=proof?'Correction proposée':result.source==='maison'?'Proposition maison':'Proposition IA';
     if(result.warning)d.warning='Le seuil d’alerte du budget IA est atteint.';
     focus='.g-proposal';return;
    }
    const body=send?{action:'publish_reply',attempt,text,confirmed:true,ticket:d.ticket}:
      {action:'prepare_reply',attempt,text,ref:d.item.ref};
    const {data,error}=await invoke(body,ctrl.signal);
    await current();if(!live())return;
    if(error||ctrl.signal.aborted||data?.stage!=='connected'||data.attempt!==attempt){
     d.warning=warnings[data?.error]||messages[data?.error]||(send?warnings.uncertain:messages.offline);
     if(send){d.locked=true;d.ticket='';d.warning+=' Vérifie l’avis dans Google avant un autre envoi.'}
     return;
    }
    if(!send&&data.result==='prepared'&&data.ticket&&Number.isFinite(data.expires)){
     d.ticket=data.ticket;d.expires=data.expires;d.approved=false;focus='.g-confirm';return;
    }
    if(!data.item||!['changed','published','pending','rejected','unknown'].includes(data.result))throw Error();
    const item={...data.item,key:d.item.key};
    if(data.result==='published'&&(item.state!=='published'||item.answer!==text))throw Error();
    const result=data.result;
    if(result==='changed'){
     // Keep the text for comparison but never reuse approval for a different version.
     d.locked=true;d.ticket='';d.item=item;d.warning='L’avis ou la réponse a changé sur Google. Rien n’a été envoyé. Compare les textes avant de fermer ce brouillon.';
    }else{
     editor=null;
     notice=({published:'Réponse publiée et vérifiée sur Google.',pending:'Google examine ta réponse. Elle reste dans « À vérifier ».',
      rejected:'Google a refusé ta réponse. Relis-la avant de la modifier.',unknown:'Statut à vérifier. Actualise Google avant toute nouvelle action.'})[result];
     focus='.g-outcome';
    }
    preview.items[index]=item;
    mode=group(item);detail=true;
    if(filters.query&&!normalize(item.body).includes(normalize(filters.query))&&!normalize(item.answer).includes(normalize(filters.query)))filters.query='';
    if(result==='changed')filters=defaults();
   }catch(e){
    if(e.message==='SESSION')throw e;
    if(live()){
     d.warning=ai?warnings.ai_unavailable:send?warnings.uncertain:messages.offline;
     if(send){d.locked=true;d.ticket=''}
    }
   }finally{
    clearTimeout(timeout);if(flight===ctrl)flight=null;d.progress='';
    if(view&&valid()&&epoch===version&&!document.hidden)redraw(focus);
   }
  }
  let saved=null,expiry=0;
  function arm(start=Date.now()){
   clearTimeout(timer);
   expiry=Math.min(start+600000,link.until??Infinity);
   timer=setTimeout(hide,Math.max(1,expiry-Date.now()));
  }
  function suspend(){
   if(saved)return;
   if(!view||loading||!preview||editor?.ticket&&flight||Date.now()>=expiry)return hide();
   const field=find('#gBody');
   const snap={preview,mode,index,detail,filters,filtersOpen,pageNo,notice,issue,expiry,attempt:link.attempt,
    editor:editor?{...editor,ticket:'',progress:'',approved:false,expires:0}:null,
    position:find('#workspace')?.scrollTop||0,list:find('.fb-list')?.scrollTop||0,
    cursor:field?[field.selectionStart,field.selectionEnd,field.scrollTop]:null};
   if(snap.editor&&(editor.ticket||flight))snap.editor.warning='Brouillon conservé. Vérifie ton texte avant de publier.';
   clear();saved=snap;issue='';
   timer=setTimeout(()=>{if(saved===snap){clear();issue='cleared';if(valid()&&!document.hidden)draw()}},Math.max(1,snap.expiry-Date.now()));
   draw();
  }
  async function same(attempt){
   const data=await request('status');
   if(data.error||data.stage!=='connected'||data.attempt!==attempt)return false;
   update(data);return connected();
  }
  async function resume(){
   const snap=saved;
   if(!snap||!view||document.hidden)return;
   const good=Date.now()<snap.expiry&&await same(snap.attempt);
   if(saved!==snap||!view||document.hidden||!valid())return;
   if(!good||Date.now()>=snap.expiry){clear();issue='cleared';draw();return}
   saved=null;
   ({preview,mode,index,detail,filters,filtersOpen,pageNo,notice,issue,editor}=snap);
   arm(snap.expiry-600000);draw();
   const w=find('#workspace'),list=find('.fb-list'),field=find('#gBody');
   if(w)w.scrollTop=snap.position;if(list)list.scrollTop=snap.list;
   if(field&&snap.cursor){
    const [a,b,top]=snap.cursor;
    field.setSelectionRange(a,b);field.scrollTop=top;
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{
     if(!document.hidden&&valid()&&field.isConnected)field.focus({preventScroll:true});
    });
   }
  }
  async function collect(){
   if(!connected())await status();
   if(!connected()||document.hidden||view)return null;
   const attempt=link.attempt,version=epoch;
   const data=await request('history',null,true);
   if(version!==epoch||view||document.hidden||data.error||data.stage!=='connected'||data.attempt!==attempt||
       !Array.isArray(data.preview?.items)||data.preview.items.length>50)return null;
   update(data);lastRead=data.preview.readAt;return data;
  }
  function adopt(data,n,when,text){
   clear();view=true;update(data);
   if(!remember(data.preview)||!preview.items[n]||Date.now()>=when+600000){clear();issue='cleared';return}
   const item=preview.items[n];
   index=n;mode=group(item);detail=true;arm(when);
   if(text&&canWrite(item))editor={item,base:item.answer||'',body:text,style:'direction',variant:0};
  }
  function clear(){
   saved=null;expiry=0;
   closeDraft();displayIndex=-1;flight?.abort();flight=null;
   clearTimeout(timer);preview=null;mode='all';index=-1;detail=false;epoch++;
   filters=defaults();filtersOpen=false;pageNo=0;following=false;loading=false;pending?.abort();pending=null;
  }
  function leave(){clear();view=false}
  signal.addEventListener('abort',()=>{leave();link={};url=''},{once:true});
  function hide(){
   if(!view||(!preview&&!loading))return;
   const sending=!!(editor?.ticket&&flight);
   clear();loading=false;issue=sending?'interrupted':'cleared';draw();
  }
  const alert=()=>issue?tip(messages[issue]||messages.offline,issue==='cleared'?'':'orange'):'';
  async function request(action,choice,combined=false){
   if(location.origin!==origin)return {error:'origin'};
   const version=epoch;
   await current();
   if(action==='history'&&(version!==epoch||document.hidden||!view&&!combined))return {error:'cleared'};
   if(!valid())throw Error('SESSION');
   const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),action==='finish'||action==='history'?36000:18000);
   if(action==='history')pending=ctrl;
   const abort=()=>ctrl.abort();signal.addEventListener('abort',abort,{once:true});
   try{
    const body=action==='start'?{action:'link'}:action==='status'?{action}:{action,attempt:link.attempt};
    if(action==='choose')body.choice=Number(choice);
    if(action==='history'&&choice)body.cursor=choice;
    const {data,error}=await invoke(body,ctrl.signal);
    await current();
    if(!valid())throw Error('SESSION');
    if([401,403].includes(error?.context?.status))return {error:'denied'};
    if(ctrl.signal.aborted||error||!data||typeof data!=='object')return {error:'offline'};
    if(data.error&&!data.stage)return {error:data.error};
    if(!stages.includes(data.stage))throw Error('STAGE');
    if(data.stage==='choose'&&(!Array.isArray(data.choices)||data.choices.length<2||data.choices.length>20||
       !data.choices.every(x=>typeof x==='string'&&x.length<=160)))throw Error('CHOICES');
    const openEnded=data.stage==='connected'&&data.renewable===true&&data.until===null;
    if(!['disabled','ready'].includes(data.stage)&&(!/^[a-f0-9]{64}$/.test(data.attempt)||(!openEnded&&!Number.isFinite(data.until))))throw Error('STATE');
    if(data.url)data.url=consentLink(data.url);
    if(action!=='history')delete data.preview;
    return data;
   }catch(e){if(e.message==='SESSION')throw e;return {error:'offline'}}
   finally{if(pending===ctrl)pending=null;clearTimeout(timeout);signal.removeEventListener('abort',abort)}
  }
  function update(data){
   issue=data.error||'';
   if(data.stage){
    if(data.attempt!==link.attempt||data.stage!=='connected')lastRead=null;
    if(data.attempt!==link.attempt||data.stage!=='waiting')url='';
    if(data.url)url=data.url;
    link={stage:data.stage,title:data.title,address:data.address,attempt:data.attempt,until:data.until,renewable:data.renewable===true,choices:data.choices};
   }else if(['expired','location','denied','ambiguous','no_access','configuration','renewal'].includes(issue)){
    link={stage:'ready'};url='';
   }
  }
  async function status(){update(await request('status'))}
  async function manage(key,choice){
   if(!['start','status','finish','choose','confirm','cancel'].includes(key))return false;
   if(key==='choose'&&(!/^(?:[0-9]|1[0-9])$/.test(choice)||!link.choices?.[Number(choice)]))return false;
   if(key==='cancel'&&link.renewable){
    if(!window.confirm('Déconnecter Google de ton profil StopFlow ? L’accès enregistré sera supprimé. Tes avis et tes réponses resteront sur Google. Pour retirer aussi le consentement chez Google, ouvre les connexions de ton compte Google.'))return false;
    key='unlink';
   }
   let tab=null;
   // Open in the original click, including on Safari. A blocked tab has a normal link fallback.
   if(key==='start'){
    try{tab=window.open('about:blank','_blank');if(tab)tab.opener=null}catch{tab=null}
   }
   try{
    const result=await request(key,choice);update(result);
    if(key==='unlink'&&result.stage==='ready')clear();
    if(key==='start'&&result.url&&tab&&!tab.closed){
     try{tab.location.replace(result.url);tab=null}catch{/* Next click will open the fallback. */}
    }
    if(key==='finish'&&result.stage==='waiting')issue='early';
    if(['finish','choose'].includes(key)&&result.error&&!result.stage&&result.error!=='busy'){
     const problem=issue;await status();issue=problem;
    }
    return key==='confirm'&&connected();
   }finally{if(tab&&!tab.closed)tab.close()}
  }
  // Only an explicit click starts a read. Content stays in this view for at most ten minutes.
  function remember(page){
   if(!connected()||!page||!Array.isArray(page.items)||page.items.length>50||
      (page.cursor!=null&&(typeof page.cursor!=='string'||!page.cursor||page.cursor.length>8200))||
      (page.total!=null&&(!Number.isSafeInteger(page.total)||page.total<page.items.length))||
      !Number.isFinite(Date.parse(page.readAt)))return false;
   if(!preview)preview={items:[],keys:new Set(),partial:false,drift:false,total:page.total,average:page.average};
   const p=preview;
   const fresh=page.items.filter(x=>x&&(!x.key||!p.keys.has(x.key)));
   if(!fresh.length&&(p.items.length||page.cursor||page.total!==0))return false;
   if(fresh.length!==page.items.length||p.total!==page.total)p.drift=true;
   for(const x of fresh){
    if(x.key)p.keys.add(x.key);
    p.items.push(x);
   }
   p.partial ||= !!page.partial;
   p.readAt=page.readAt;
   p.total=page.total;
   p.average=page.average;
   p.cursor=page.cursor||null;
   if(!p.cursor&&p.total!=null&&p.items.length!==p.total)p.drift=true;
   lastRead=p.readAt;
   return true;
  }
  async function enter(read){
   clear();view=true;issue='';
   const version=epoch;
   if(link.stage==='idle'||!connected())await status();
   if(!read||!connected()||issue||document.hidden||version!==epoch)return;
   loading=true;draw();
   const data=await request('history');
   if(!valid()||epoch!==version||document.hidden)return;
   loading=false;
   if(!data.error&&data.attempt!==link.attempt){issue='expired';link={stage:'ready'};return}
   update(data);
   if(issue)return;
   if(!remember(data.preview)){preview=null;issue='incomplete';return}
   arm();
  }
  function pause(){
   if(!following)return;
   epoch++;following=false;pending?.abort();draw();
  }
  const tally=()=>preview.items.length+(preview.total==null?'':' sur '+preview.total)+' avis chargés';
  async function more(){
   if(editor||!preview?.cursor||!view||following||loading||document.hidden)return;
   const version=epoch;
   following=true;issue='';draw();
   try{
    while(preview?.cursor&&version===epoch&&view&&valid()&&!document.hidden){
     if(!connected()){clear();issue='expired';draw();return}
     const data=await request('history',preview.cursor);
     if(!valid()||version!==epoch||!view||document.hidden)return;
     if(data.error){
      if(!['offline','quota','incomplete','busy'].includes(data.error)){
       clear();update(data);draw();return;
      }
      issue=data.error;break;
     }
     if(data.attempt!==link.attempt||data.stage!=='connected'||!remember(data.preview)){
      issue='incomplete';preview.cursor=null;preview.drift=true;break;
     }
     if(preview.cursor){
      progress?.(tally());
      await new Promise(resolve=>setTimeout(resolve,240));
     }
    }
   }finally{
    if(valid()&&version===epoch&&view&&!document.hidden){following=false;draw()}
   }
  }
  function select(key,v){
   closeDraft();
   if(!preview||!view)return;
   if(key==='select'&&/^\d+$/.test(v)&&preview.items[Number(v)]){index=Number(v);detail=true;return}
   if(key==='list'){detail=false;return}
   if(key==='toggle'){filtersOpen=!filtersOpen;return}
   if(key==='mode'&&Object.hasOwn(groups,v))mode=v;
   else if(key==='reset'){mode='all';filters=defaults()}
   else if(key==='page'&&/^\d+$/.test(v)){pageNo=Number(v);index=-1;detail=false;return}
   else if(key==='query')filters.query=String(v).slice(0,120);
   else if(Object.hasOwn(choices,key)&&Object.hasOwn(choices[key],v))filters[key]=v;
   else return;
   pageNo=0;index=-1;detail=false;
  }
  function panel(){
   const stage=link.stage,ready=connected();
   const caption=({waiting:'Autorisation en cours',returned:'Retour reçu',exchanging:'Vérification',choose:'Compte à choisir',confirm:'À confirmer',disabled:'À configurer'})[stage]||(ready?'Connecté':'À connecter');
   let note='Google demande un accès de gestion. StopFlow conserve la connexion pour ton profil et lit les avis à ta demande. La publication d’une réponse nécessite ta confirmation. En mode Test, Google redemande ton accord après 7 jours.';
   const action=(act,t,icon='',primary=false)=>btn('g-'+act,t,icon,primary?'btn primary':'btn lite');
   let controls=action('start','Connecter Google','',true);
   if(stage==='disabled'||stage==='idle'){controls=action('status','Vérifier la configuration','refresh-cw');note='Connexion réservée à la direction.'}
   if(['waiting','returned','exchanging'].includes(stage)){
    note='Choisis le compte qui gère la fiche de L’Union. Ferme l’onglet Google après autorisation, puis vérifie le retour ici.';
    controls=action('cancel','Annuler')+(stage==='exchanging'?action('status','Vérifier la connexion','refresh-cw',true):action('finish','Vérifier le retour','check',true));
    if(url&&stage==='waiting')controls=`<a target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" href="${E(url)}">Ouvrir Google</a>`+controls;
   }
   if(stage==='choose'){
    note='Choisis le compte qui gère L’Union. Seules les fiches de ce compte seront consultées.';
    controls=link.choices.map((title,i)=>btn('g-choose',title,'','btn lite',String(i))).join('')+action('cancel','Annuler');
   }else if(stage==='confirm'){
    note='Est-ce bien la fiche de L’Union ? Vérifie le nom et l’adresse. Aucun avis ne sera lu avant ton clic sur « Actualiser Google ».';
    controls=action('cancel','Changer de compte')+action('confirm','Confirmer cette fiche','check',true);
   }else if(ready){
    const options=menu('Options Google',
     '<div class="g-location"><b>'+E(link.title)+'</b><br>'+E(link.address)+(link.renewable?'<br>Renouvellement automatique à la lecture.':'')+'</div>'+
     btn('g-status','Vérifier la connexion','shield','menurow')+
     btn('g-cancel',link.renewable?'Déconnecter Google':'Terminer l’essai','unlink','menurow danger'));
    return connectedCard({network:'google',title:'Google',
     subtitle:link.renewable?'L’Union · Nivelles':(link.title||'L’Union')+' · Nivelles · Accès jusqu’à '+time(link.until),
     refresh:action('read','Actualiser','refresh-cw',true),options,
     updated:lastRead?fbDate(lastRead):'Aucune lecture',rights:publish&&link.renewable?'Avis et réponses':'Lecture seule',receive:'Voir les avis',action:'g-open',after:alert()});
   }
   return `<section class="surface service g-panel" aria-label="Google">
    <div class="account"><div class="network">${brand('google',54)}<div>
     <div class="name"><h2>Google</h2>${badge('Avis clients')}</div>
     <p>Fiche d’établissement · Avis clients</p></div></div>${badge(caption,ready?'green':'grey')}</div>
    <div class="g-setup">${alert()}${link.title?'<div class="quote"><b>'+E(link.title)+'</b><br>'+E(link.address)+'</div>':''}
    <div class="g-steps"><p>${E(note)}</p><div class="g-actions">${controls}</div></div></div></section>`;
  }
  const shortcut=()=>connected()?btn('g-read','Actualiser Google','refresh-cw','btn lite'):btn('g-open','Avis Google','star','btn lite');
  const label=x=>Object.hasOwn(labels,x.state)?labels[x.state]:labels.unknown;
  const stars=x=>Number.isInteger(x.rating)&&x.rating>0&&x.rating<=5?
   `<span class="g-stars" role="img" aria-label="${x.rating} sur 5">${'★'.repeat(x.rating)}<span>${'☆'.repeat(5-x.rating)}</span></span>`:'Note indisponible';
  const count=key=>preview?.items.filter(x=>key==='all'||group(x)===key).length||0;
  const reviewText=x=>x.body||(x.incomplete?'Commentaire indisponible':'Note sans commentaire');
  function line(x,i,active){
   const edited=filters.order==='updated';
   return `<button type="button" class="line ${active?'active':''}" aria-pressed="${active}" data-act="g-select" data-v="${i}">
    <span class="entry"><span class="lineTop">${stars(x)}<time title="${edited?'Dernière modification':'Date de publication'}">${E(date(edited?x.updated:x.at).split(' · ')[0])}</time></span>
    <span class="extract" dir="auto">${E(reviewText(x))}</span>
    <span class="g-label g-${group(x)}">${E(label(x))}</span></span></button>`;
  }
  function article(x){
   return `<article class="reader" data-source="google" aria-label="Avis sélectionné">
     <div class="fb-back">${btn('g-list','Retour à la liste','arrow-left','btn bare')}</div>
     <div class="author">${brand('google',36)}<div><h2>Avis Google</h2><small>${E(date(x.at))} · Bruxelles</small>
     ${x.updated&&x.updated!==x.at?'<small>Mis à jour le '+E(date(x.updated))+'</small>':''}</div></div>
     <div class="name">${stars(x)}<span class="g-label g-${group(x)}">${E(label(x))}</span></div>
     <p class="full" dir="auto">${E(reviewText(x))}</p>
     ${x.answer?`<section class="response"><b>Réponse de L’Union</b><small>${E(date(x.replied))}</small><p dir="auto">${E(x.answer)}</p></section>`:''}
     ${notice&&preview.items[index]===x?`<div tabindex="-1" role="status" class="g-outcome g-${group(x)}">${E(notice)}</div>`:''}
     ${composer(x,displayIndex)}
     ${x.state==='unknown'?tip('Google n’a pas fourni assez d’informations pour confirmer le statut de la réponse.') :''}
    </article>`;
  }
  const filterCount=()=>Object.entries(defaults()).filter(([k,v])=>v!==filters[k]).length;
  function filterBar(){
   const pick=(key,label)=>`<select name="${key}" aria-label="${label}">`+
    Object.entries(choices[key]).map(([v,t])=>`<option value="${v}" ${v===filters[key]?'selected':''}>${t}</option>`).join('')+'</select>';
   return `<button type="button" class="g-toggle" data-act="g-toggle" aria-expanded="${filtersOpen}" aria-controls="g-options">
    ${ico('search',16)}Filtrer et trier <span>${filterCount()?'('+filterCount()+')':''}</span>${ico('down',16)}</button>
    <div id="g-options" class="g-filters" role="group" aria-label="Filtres des avis">
    <div class="g-search">${ico('search',17)}<input type="search" name="query" aria-label="Rechercher dans les avis et réponses" placeholder="Rechercher un avis ou une réponse" autocomplete="off" maxlength="120" value="${E(filters.query)}"></div>
    ${pick('content','Contenu de l’avis')}${pick('rating','Nombre d’étoiles')}${pick('order','Trier les avis')}
    <button type="button" class="g-reset" data-act="g-reset" title="Réinitialiser les filtres" aria-label="Réinitialiser les filtres">${ico('refresh-cw',16)}Effacer</button>
   </div>`;
  }
  function results(){
   if(!preview)return '';
   const query=normalize(filters.query.trim()),rating=Object.keys(choices.rating).indexOf(filters.rating);
   const matching=preview.items.map((x,i)=>({x,i})).filter(({x})=>{
    if(rating&&x.rating!==rating)return false;
    if(filters.content==='text'&&!x.body||filters.content==='stars'&&(x.body||x.incomplete))return false;
    return !query||normalize(x.body).includes(query)||normalize(x.answer).includes(query);
   });
   const counts={all:matching.length,open:0,done:0,check:0};
   for(const {x} of matching)counts[group(x)]++;
   const tabs=Object.entries(groups).map(([k,t])=>
    `<button type="button" class="tab" data-act="g-mode" data-v="${k}" aria-pressed="${k===mode}">${t}<b class="number">${counts[k]}</b></button>`).join('');
   const selected=matching.filter(({x})=>mode==='all'||group(x)===mode);
   const order=filters.order,field=order==='updated'?'updated':'at';
   selected.sort(({x:a},{x:b})=>{
    if(order==='low'||order==='high'){
     if(!a.rating||!b.rating)return Number(!a.rating)-Number(!b.rating);
     if(a.rating!==b.rating)return (a.rating-b.rating)*(order==='low'?1:-1);
    }
    const aTime=a[field],bTime=b[field];
    if(!aTime||!bTime)return Number(!aTime)-Number(!bTime);
    return aTime===bTime?0:(aTime<bTime?1:-1)*(order==='old'?-1:1);
   });
   const length=selected.length;
   pageNo=Math.max(0,Math.min(pageNo,Math.ceil(length/pageSize)-1));
   if(detail&&index>=0){
    const pinned=selected.findIndex(row=>row.i===index);
    if(pinned>=0)pageNo=Math.floor(pinned/pageSize);
   }
   const start=pageNo*pageSize,rows=selected.slice(start,start+pageSize);
   const chosen=rows.find(({i})=>i===index)||rows[0];
   displayIndex=chosen?.i??-1;
   const pages=length>pageSize?`<div class="g-pages">
    ${btn('g-page','Précédent','','btn bare',String(pageNo-1),pageNo===0)}
    <small aria-live="polite">${start+1}–${start+rows.length} sur ${length}</small>
    ${btn('g-page','Suivant','','btn bare',String(pageNo+1),start+rows.length>=length)}</div>`:'';
   const content=chosen?`<div class="sidebyside"><div class="g-column">
    <div class="fb-list" role="group" aria-label="Avis Google">${rows.map(({x,i})=>line(x,i,i===chosen.i)).join('')}</div>
    ${pages}</div>${article(chosen.x)}</div>`:
    empty('Aucun avis dans cette sélection',preview.cursor?'Charge tout l’historique pour étendre la recherche.':'Modifie les filtres ou reviens à « Tous ».');
   return `<div class="bar"><div class="tabs" role="group" aria-label="Statut">${tabs}</div>${badge(publish&&link.renewable?'Avis et réponses':'Lecture seule')}</div>${content}`;
  }
  function summary(){
   const {average,total,items,cursor,drift}=preview;
   const averageText=Number.isFinite(average)?`<b class="g-average">${average.toFixed(1).replace('.',',')} ★</b>`:'';
   const totalText=total==null?'Avis Google':total+' avis Google';
   const label=cursor?tally():drift?'Historique incomplet · '+items.length+' avis chargés':preview.partial?'Certaines données sont incomplètes':items.length===total?'Historique complet':tally();
   const action=following?btn('g-pause','Suspendre','','btn lite'):cursor?btn('g-more','Charger tout l’historique','','btn lite'):'';
   return `<div class="g-summary">
    <div class="g-snapshot">${averageText}<b>${totalText}</b><span class="g-progress" role="status">${E(label)}</span></div>${action}
   </div>`;
  }
  function inbox(facebookReady){
   const ready=connected(),data=preview;
   const subtitle=ready?'L’Union, Nivelles · '+(data?'Dernière lecture à '+time(data.readAt):'Fiche associée'):'Fiche à connecter';
   const head=`<div class="rc-heading"><div><h1>Boîte de réception</h1><p class="source">${brand('google',19)}Google · ${E(subtitle)}</p></div>
    <div class="g-actions">${facebookReady?btn('fb-sync','Actualiser Facebook','refresh-cw','btn lite'):btn('g-facebook','Voir Facebook','arrow-left','btn lite')}
    ${ready?btn('g-read',loading?'Lecture…':'Actualiser Google','refresh-cw','btn primary','',loading||following):btn('page','Intégrations','integrate','btn primary','settings')}</div></div>`;
   const content=data?.items.length?summary()+filterBar()+'<div class="g-results">'+results()+'</div>':
    loading?empty('Lecture des avis Google…'):data?empty('Aucun avis reçu','Google indique un total de zéro avis pour cette fiche.'):
    !ready?empty('Connexion Google','Ouvre Intégrations et choisis le compte qui gère L’Union.'):
    issue&&issue!=='cleared'?empty('Lecture indisponible'):empty('Ta fiche est prête','Clique sur « Actualiser Google » pour consulter les 50 derniers avis mis à jour. Tu pourras ensuite charger tout l’historique.');
   return `<div class="rc-reception g-inbox ${detail?'reading':''} ${editor?'writing':''}">${head}${alert()}
    ${data?.partial?tip('Lecture incomplète. Les réponses incertaines sont classées dans « À vérifier ».','orange'):''}
    ${data?.drift?tip('Le nombre d’avis a changé ou des pages se chevauchent. Actualise Google pour revérifier les totaux.','orange'):''}
    <section class="surface mailbox">${content}</section>
    <p class="rc-note">${following?'Les compteurs seront mis à jour à la fin du chargement. ':data?.cursor?'Les filtres portent sur les avis chargés. ':''}Avis visibles pendant 10 minutes maximum, sans archivage.</p></div>`;
  }
  return {suspend,resume,same,collect,adopt,input,edit,changed,status,panel,shortcut,manage,enter,more,pause,leave,hide,active:()=>view,inbox,results,select,count,filterCount};
 };
})();
