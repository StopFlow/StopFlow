/* StopFlow • avis Google à la demande. Activé uniquement sur le pilote. */
(() => {
 'use strict';
 const origin='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app';
 const redirect='https://mmrdpyhoawwoplbzqwag.supabase.co/functions/v1/stopflow-google-retour';
 const stages=['disabled','ready','waiting','returned','exchanging','choose','confirm','connected'];
 const messages={
  origin:'Ouvre StopFlow depuis l’adresse habituelle du pilote.',
  configuration:'La connexion Google doit encore être configuré par la direction.',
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
 window.stopflowGoogle=({E,brand,btn,badge,tip,empty,date,time,signal,valid,current,draw,invoke,ico=()=>"",menu,connectedCard,fbDate,progress})=>{
  let link={stage:'idle'},url='',issue='',preview=null,view=false,mode='all',index=0,detail=false,timer,epoch=0,loading=false;
  let filters=defaults(),filtersOpen=false,pageNo=0,lastRead=null,following=false,pending=null;
  const connected=()=>link.stage==='connected'&&((link.renewable&&link.until===null)||link.until>Date.now());
  function clear(){
   clearTimeout(timer);preview=null;mode='all';index=-1;detail=false;epoch++;
   filters=defaults();filtersOpen=false;pageNo=0;following=false;loading=false;pending?.abort();pending=null;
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
   const version=epoch;
   await current();
   if(action==='history'&&(version!==epoch||document.hidden||!view))return {error:'cleared'};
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
   timer=setTimeout(hide,link.until===null?600000:Math.min(600000,Math.max(1,link.until-Date.now())));
  }
  function pause(){
   if(!following)return;
   epoch++;following=false;pending?.abort();draw();
  }
  const tally=()=>preview.items.length+(preview.total==null?'':' sur '+preview.total)+' avis chargés';
  async function more(){
   if(!preview?.cursor||!view||following||loading||document.hidden)return;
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
   let note='Google demande un accès de gestion. StopFlow conserve la connexion pour ton profil et lit les avis et réponses à ta demande. En mode Test, Google redemande ton accord après 7 jours.';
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
     updated:lastRead?fbDate(lastRead):'Aucune lecture',rights:'Lecture seule',receive:'Voir les avis',action:'g-open',after:alert()});
   }
   return `<section class="surface service g-panel" aria-label="Google">
    <div class="account"><div class="network">${brand('google',54)}<div>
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
     ${x.state==='none'?'<p class="g-wait">Aucune réponse de L’Union à ce jour.</p>':''}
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
   const pages=length>pageSize?`<div class="g-pages">
    ${btn('g-page','Précédent','','btn bare',String(pageNo-1),pageNo===0)}
    <small aria-live="polite">${start+1}–${start+rows.length} sur ${length}</small>
    ${btn('g-page','Suivant','','btn bare',String(pageNo+1),start+rows.length>=length)}</div>`:'';
   const content=chosen?`<div class="sidebyside"><div class="g-column">
    <div class="fb-list" role="group" aria-label="Avis Google">${rows.map(({x,i})=>line(x,i,i===chosen.i)).join('')}</div>
    ${pages}</div>${article(chosen.x)}</div>`:
    empty('Aucun avis dans cette sélection',preview.cursor?'Charge tout l’historique pour étendre la recherche.':'Modifie les filtres ou reviens à « Tous ».');
   return `<div class="bar"><div class="tabs" role="group" aria-label="Statut">${tabs}</div>${badge('Lecture seule')}</div>${content}`;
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
   return `<div class="rc-reception g-inbox ${detail?'reading':''}">${head}${alert()}
    ${data?.partial?tip('Lecture incomplète. Les réponses incertaines sont classées dans « À vérifier ».','orange'):''}
    ${data?.drift?tip('Le nombre d’avis a changé ou des pages se chevauchent. Actualise Google pour revérifier les totaux.','orange'):''}
    <section class="surface mailbox">${content}</section>
    <p class="rc-note">${following?'Les compteurs seront mis à jour à la fin du chargement. ':data?.cursor?'Les filtres portent sur les avis chargés. ':''}Avis visibles pendant 10 minutes maximum, sans archivage.</p></div>`;
  }
  return {status,panel,shortcut,manage,enter,more,pause,leave,hide,active:()=>view,inbox,results,select,count,filterCount};
 };
})();
