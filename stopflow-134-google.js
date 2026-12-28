/* StopFlow • essai Google à la demande. Activé uniquement sur le pilote. */
(() => {
 'use strict';
 const origin='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app';
 const redirect='https://mmrdpyhoawwoplbzqwag.supabase.co/functions/v1/stopflow-google-retour';
 const stages=['disabled','ready','waiting','returned','exchanging','choose','confirm','connected'];
 const messages={
  origin:'Ouvre StopFlow depuis l’adresse habituelle du pilote.',
  configuration:'L’essai Google doit encore être configuré par la direction.',
  denied:'Accès refusé. Vérifie le compte gestionnaire et les autorisations de la fiche.',
  expired:'L’accès temporaire a expiré. Reconnecte Google dans Intégrations.',
  location:'La fiche de L’Union à Nivelles n’a pas pu être confirmée. Vérifie le nom, l’adresse et le compte choisi.',
  ambiguous:'Plusieurs comptes ou fiches sont possibles. La direction doit identifier la bonne fiche avant la lecture.',
  no_access:'Ce compte ne donne accès à aucune fiche. Choisis le compte qui gère L’Union.',
  incomplete:'Google a transmis des informations incomplètes. Impossible de conclure à une absence d’avis.',
  busy:'La vérification est déjà en cours. Vérifie à nouveau dans un instant.',
  offline:'Vérification indisponible. Contrôle ta connexion et réessaie.',
  quota:'Limite de lecture Google atteinte. Attends quelques minutes avant de réessayer manuellement.',
  early:'Termine l’autorisation dans l’onglet Google, puis reviens ici.',
  cleared:'L’aperçu temporaire a été effacé. Actualise Google pour revoir les avis.',
 };
 const labels={published:'Réponse publiée',none:'Aucune réponse visible',unknown:'Réponse à vérifier',pending:'En cours de validation',rejected:'Réponse refusée'};
 const groups={all:'Tous',open:'À traiter',done:'Traités',check:'À vérifier'};
 const group=x=>x.state==='published'?'done':x.state==='none'?'open':'check';
 function consentLink(value){
  const u=new URL(value),q=u.searchParams;
  if(u.origin!=='https://accounts.google.com'||u.pathname!=='/o/oauth2/v2/auth'||u.username||u.password||u.hash||
     q.get('redirect_uri')!==redirect||q.get('response_type')!=='code'||q.get('scope')!=='https://www.googleapis.com/auth/business.manage'||
     !/^1023816634048-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(q.get('client_id'))||
     !/^[0-9a-f]{64}$/.test(q.get('state'))||q.get('code_challenge_method')!=='S256'||q.get('access_type')!=='online'||
     [...q.keys()].some(k=>q.getAll(k).length!==1))throw Error('URL');
  return u.href;
 }
 window.stopflowGoogle=({E,brand,btn,badge,tip,empty,date,time,signal,valid,current,draw,invoke})=>{
  let link={stage:'idle'},url='',issue='',preview=null,view=false,mode='all',index=0,detail=false,timer,epoch=0,loading=false;
  const connected=()=>link.stage==='connected'&&link.until>Date.now();
  function clear(){
   clearTimeout(timer);preview=null;mode='all';index=0;detail=false;epoch++;
  }
  function leave(){clear();view=false}
  signal.addEventListener('abort',()=>{leave();link={};url=''},{once:true});
  function hide(){
   if(!view||(!preview&&!loading))return;
   clear();loading=false;issue='cleared';draw();
  }
  const alert=()=>issue?tip(messages[issue]||messages.offline,issue==='cleared'?'':'orange'):'';
  async function request(action,choice){
   if(location.origin!==origin)return {error:'origin'};
   await current();
   if(!valid())throw Error('SESSION');
   const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),action==='finish'?36000:18000);
   const abort=()=>ctrl.abort();signal.addEventListener('abort',abort,{once:true});
   try{
    const body=['start','status'].includes(action)?{action}:{action,attempt:link.attempt};
    if(action==='choose')body.choice=Number(choice);
    const {data,error}=await invoke(body,ctrl.signal);
    await current();
    if(!valid())throw Error('SESSION');
    if([401,403].includes(error?.context?.status))return {error:'denied'};
    if(ctrl.signal.aborted||error||!data||typeof data!=='object')return {error:'offline'};
    if(data.error&&!data.stage)return {error:data.error};
    if(!stages.includes(data.stage))throw Error('STAGE');
    if(data.stage==='choose'&&(!Array.isArray(data.choices)||data.choices.length<2||data.choices.length>20||
       !data.choices.every(x=>typeof x==='string'&&x.length<=160)))throw Error('CHOICES');
    if(!['disabled','ready'].includes(data.stage)&&(!/^[a-f0-9]{64}$/.test(data.attempt)||!Number.isFinite(data.until)))throw Error('STATE');
    if(data.url)data.url=consentLink(data.url);
    if(action!=='read')delete data.preview;
    return data;
   }catch(e){if(e.message==='SESSION')throw e;return {error:'offline'}}
   finally{clearTimeout(timeout);signal.removeEventListener('abort',abort)}
  }
  function update(data){
   issue=data.error||'';
   if(data.stage){
    if(data.attempt!==link.attempt||data.stage!=='waiting')url='';
    if(data.url)url=data.url;
    link={stage:data.stage,title:data.title,address:data.address,attempt:data.attempt,until:data.until,choices:data.choices};
   }else if(['expired','location','denied','ambiguous','no_access','configuration'].includes(issue)){
    link={stage:'ready'};url='';
   }
  }
  async function status(){update(await request('status'))}
  async function manage(key,choice){
   if(!['start','status','finish','choose','confirm','cancel'].includes(key))return false;
   if(key==='choose'&&(!/^(?:[0-9]|1[0-9])$/.test(choice)||!link.choices?.[Number(choice)]))return false;
   let tab=null;
   // Open in the original click, including on Safari. A blocked tab has a normal link fallback.
   if(key==='start'){
    try{tab=window.open('about:blank','_blank');if(tab)tab.opener=null}catch{tab=null}
   }
   try{
    const result=await request(key,choice);update(result);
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
  async function enter(read){
   clear();view=true;issue='';
   if(link.stage==='idle'||!connected())await status();
   if(!read||!connected()||issue||document.hidden)return;
   const version=epoch;
   loading=true;draw();
   const data=await request('read');
   if(!valid()||epoch!==version||document.hidden)return;
   loading=false;update(data);
   if(issue)return;
   if(!connected()||!Array.isArray(data.preview?.items)||data.preview.items.length>5){issue='incomplete';return}
   preview=data.preview;
   timer=setTimeout(hide,Math.min(600000,Math.max(1,link.until-Date.now())));
  }
  function select(key,v){
   if(!preview||!view)return;
   if(key==='mode'&&Object.hasOwn(groups,v)){mode=v;index=0;detail=false}
   if(key==='select'&&/^[0-4]$/.test(v)&&preview.items[Number(v)]){index=Number(v);detail=true}
   if(key==='list')detail=false;
  }
  function panel(){
   const stage=link.stage,ready=connected();
   const caption=({waiting:'Autorisation en cours',returned:'Retour reçu',exchanging:'Vérification',choose:'Compte à choisir',confirm:'À confirmer',disabled:'À configurer'})[stage]||(ready?'Connecté':'À connecter');
   let note='Google demande un accès de gestion. Cet essai permet uniquement de consulter les avis et les réponses existantes.';
   const action=(act,t,icon='',primary=false)=>btn('g-'+act,t,icon,primary?'btn primary':'btn lite');
   let controls=action('start','Connecter Google','',true);
   if(stage==='disabled'||stage==='idle'){controls=action('status','Vérifier la configuration','refresh-cw');note='Essai réservé à la direction.'}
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
    note='Accès temporaire jusqu’à '+time(link.until)+' · Direction uniquement. Les avis sont lus à la demande.';
    controls=action('cancel','Terminer l’essai')+action('open','Voir la réception','inbox',true);
   }
   return `<section class="surface service g-panel" aria-label="Google">
    <div class="account"><div class="network">${brand('google',48)}<div>
     <div class="name"><h2>Google</h2>${badge('Lecture seule')}</div>
     <p>Fiche d’établissement · Avis clients</p></div></div>${badge(caption,ready?'green':'grey')}</div>
    <div class="g-setup">${alert()}${link.title?'<div class="quote"><b>'+E(link.title)+'</b><br>'+E(link.address)+'</div>':''}
    <div class="g-steps"><p>${E(note)}</p><div class="g-actions">${controls}</div></div></div></section>`;
  }
  const shortcut=()=>connected()?btn('g-read','Actualiser Google','refresh-cw','btn lite'):btn('g-open','Avis Google','star','btn lite');
  const label=x=>Object.hasOwn(labels,x.state)?labels[x.state]:labels.unknown;
  const stars=x=>Number.isInteger(x.rating)&&x.rating>0&&x.rating<=5?
   `<span class="g-stars" role="img" aria-label="${x.rating} sur 5">${'★'.repeat(x.rating)}<span>${'☆'.repeat(5-x.rating)}</span></span>`:'Note indisponible';
  const count=key=>preview?.items.filter(x=>key==='all'||group(x)===key).length||0;
  function line(x,i,active){
   return `<button type="button" class="line ${active?'active':''}" aria-pressed="${active}" data-act="g-select" data-v="${i}">
    <span class="entry"><span class="lineTop">${stars(x)}<time>${E(date(x.at).split(' · ')[0])}</time></span>
    <span class="extract" dir="auto">${E(x.body||'Note sans commentaire')}</span>
    <span class="fb-meta g-${group(x)}">${E(label(x))}</span></span></button>`;
  }
  function article(x){
   return `<article class="reader" data-source="google" aria-label="Avis sélectionné">
     <div class="fb-back">${btn('g-list','Retour à la liste','arrow-left','btn bare')}</div>
     <div class="author">${brand('google',36)}<div><h2>Avis Google</h2><small>${E(date(x.at))} · Bruxelles</small></div></div>
     <div class="name">${stars(x)}${badge(label(x),group(x)==='done'?'green':group(x)==='check'?'orange':'grey')}</div>
     <p class="full" dir="auto">${E(x.body||'Note sans commentaire')}</p>
     ${x.answer?`<section class="response"><b>Réponse de L’Union</b><small>${E(date(x.replied))}</small><p dir="auto">${E(x.answer)}</p></section>`:''}
     ${x.state==='unknown'?tip('Google n’a pas fourni assez d’informations pour confirmer le statut de la réponse.') :''}
    </article>`;
  }
  function inbox(facebookReady){
   const ready=connected(),data=preview;
   const subtitle=ready?'L’Union, Nivelles · '+(data?'Dernière lecture à '+time(data.readAt):'Fiche associée'):'Fiche à connecter';
   const head=`<div class="rc-heading"><div><h1>Boîte de réception</h1><p class="source">${brand('google',19)}Google · ${E(subtitle)}</p></div>
    <div class="g-actions">${facebookReady?btn('fb-sync','Actualiser Facebook','refresh-cw','btn lite'):btn('g-facebook','Voir Facebook','arrow-left','btn lite')}
    ${ready?btn('g-read',loading?'Lecture…':'Actualiser Google','refresh-cw','btn primary','',loading):btn('page','Intégrations','integrate','btn primary','settings')}</div></div>`;
   const tabs=data?.items.length?Object.entries(groups).map(([k,t])=>
    `<button type="button" class="tab" data-act="g-mode" data-v="${k}" aria-pressed="${k===mode}">${t}<b class="number">${count(k)}</b></button>`).join(''):'';
   const rows=(data?.items||[]).map((x,i)=>({x,i})).filter(({x})=>mode==='all'||group(x)===mode);
   const chosen=rows.find(({i})=>i===index)||rows[0];
   const content=chosen?`<div class="sidebyside"><div class="fb-list" role="group" aria-label="Avis Google">${rows.map(({x,i})=>line(x,i,i===chosen.i)).join('')}</div>${article(chosen.x)}</div>`:
    loading?empty('Lecture des avis Google…'):data?empty(data.items.length?'Aucun avis dans cette sélection':'Aucun avis reçu',data.items.length?'Essaie « Tous ».':'Google indique un total de zéro avis pour cette fiche.'):
    !ready?empty('Connexion Google','Ouvre Intégrations et choisis le compte qui gère L’Union.'):
    issue&&issue!=='cleared'?empty('Lecture indisponible'):empty('Ta fiche est prête','Clique sur « Actualiser Google » pour lire jusqu’à cinq avis avec les réponses de L’Union.');
   return `<div class="rc-reception g-inbox ${chosen&&detail?'reading':''}">${head}${alert()}
    ${data?.partial?tip('Lecture incomplète. Les réponses incertaines sont classées dans « À vérifier ».','orange'):''}
    <section class="surface mailbox"><div class="bar">${tabs?'<div class="tabs" role="group" aria-label="Statut">'+tabs+'</div>':'<b>Avis Google</b>'}${badge('Lecture seule')}</div>${content}</section>
    <p class="rc-note">${data?.items.length?'Compteurs limités aux avis affichés, classés par dernière mise à jour. ':' '}Aperçu temporaire réservé à la direction.</p></div>`;
  }
  return {status,panel,shortcut,manage,enter,leave,hide,active:()=>view,inbox,select,count};
 };
})();
