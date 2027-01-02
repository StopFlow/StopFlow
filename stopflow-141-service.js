/* StopFlow • Un carnet de transmission partagé, deux services et un registre de pannes. */
(function(root){
 'use strict';
 const labels={cuisine:'Cuisine',salle:'Salle',both:'Salle et Cuisine'};
 const shifts={day:'Journée',lunch:'Midi',dinner:'Soir'};
 const states={open:'À traiter',progress:'En cours',done:'Réparée'};
 const nav=()=>root.stopflow070CardNavigation;
 const actor=()=>typeof session!=='undefined'&&session?.id||'';
 const box=()=>document.getElementById('sf141Journal');
 const can=(zone,kind)=>!!actor()&&nav()?.hasPermission(kind+'.use',zone)===true;
 const escape=x=>String(x??'').replace(/[<>"'&]/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
 const dayFmt=new Intl.DateTimeFormat('fr-BE',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 const stampFmt=new Intl.DateTimeFormat('fr-BE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Brussels'});
 const when=v=>stampFmt.format(new Date(v));
 const plus=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
 const date=day=>dayFmt.format(new Date(day));
 const relative=(day,today)=>day===today?'Aujourd’hui':day===plus(today,1)?'Demain':day===plus(today,2)?'Après-demain':date(day);
 const btn=(act,text,css='',attrs='')=>`<button type="button" class="${css}" data-j="${act}" ${attrs}>${text}</button>`;
 const option=(v,text,selected)=>`<option value="${escape(v)}" ${selected===v?'selected':''}>${text}</option>`;
 const chip=(label,tone='')=>`<span class="j-tag ${tone}">${escape(label)}</span>`;
 const glyph=id=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${({
   plus:'M12 5v14M5 12h14',refresh:'M20 5v6h-6M4 19v-6h6M20 11a8 8 0 0 0-15-3m-1 5a8 8 0 0 0 15 3',
   check:'m4 12 5 5L20 6',tool:'m13 7 4 4 4-4a6 6 0 0 1-7.5 7.5L6 22l-4-4 7.5-7.5A6 6 0 0 1 17 3Z',
   note:'M6 3h12l2 2v16H4V3h2m2 5h8m-8 4h8m-8 4h4'
 })[id]}"/></svg>`;
 let S=null;
 const live=s=>S===s&&!!s&&s.actor===actor()&&!!s.actor&&!box()?.classList.contains('hidden')&&!document.getElementById('app')?.classList.contains('hidden');
 const title=()=>S?.kind==='repairs'?'Pannes':'Carnet de transmission';
 const parent=()=>S?.view==='list'?labels[S.zone]:title();
 const hasDraft=()=>!!(live(S)&&(S.dirty||S.saving));
 function wipe(){S=null;box()?.replaceChildren();}
 async function leave(){
   const s=S;
   if(!hasDraft())return true;
   if(s.saving||!await root.stopflowDialogs.confirm('Quitter et abandonner le texte non enregistré ?')||!live(s))return false;
   s.dirty=false;return true;
 }
 function init(){
   if(box())return;
   const el=document.createElement('section');
   el.id='sf141Journal';el.className='page hidden';
   document.querySelector('#app main.main').append(el);
   try{STOPFLOW_STABLE_PAGES.add(el.id);}catch{}
   el.addEventListener('click',e=>{
     const b=e.target.closest('button[data-j]');
     if(b&&!b.disabled)void action(b);
   });
   el.addEventListener('input',e=>{if(S&&e.target.form)S.dirty=true;});
   el.addEventListener('change',e=>{
     if(!live(S))return;
     const el=e.target;
     if(el.matches('[data-team]')){S.team=el.value;S.page=0;void refresh();}
     if(el.matches('[data-calendar]')){S.filter=el.value?'day':'active';S.day=el.value;S.page=0;void refresh();}
     if(el.form){S.dirty=true;syncForm(el.form);}
   });
   el.addEventListener('submit',e=>{e.preventDefault();void submit(e.target);});
   const observer=new MutationObserver(()=>{if(S&&!live(S))wipe();});
   for(const node of [el,document.getElementById('app')])observer.observe(node,{attributes:true,attributeFilter:['class']});
 }
 function shell(html,info='',error=false,scroll=true){
   box().innerHTML=`<button data-stopflow-back type="button" data-j="back" class="j-back">Retour</button>
    <div class="j-shell"><div data-status role="status" hidden></div>${html}</div>`;
   const t=document.getElementById('pageTitle');if(t)t.textContent=title();
   root.stopflowHarmony?.refresh?.();
   if(scroll)for(let n=box();n;n=n.parentElement)n.scrollTop=0;
   notice(info,error);
 }
 function notice(msg,error=false){
   const el=box().querySelector('[data-status]');
   el.hidden=!msg;el.textContent=msg;el.classList.toggle('j-error',error);
   if(error)el.scrollIntoView({block:'center'});
 }
 function open(zone,kind,filter='active'){
   if(!['salle','cuisine'].includes(zone)||!['journal','repairs'].includes(kind)||!can(zone,kind)||hasDraft())return;
   init();wipe();
   S={zone,kind,actor:actor(),view:'list',dirty:false,saving:false,filter:kind==='journal'&&filter==='unread'?'unread':'active',team:'',page:0,version:0};
   nav().runtime.currentZone=zone;page('sf141Journal');
   shell('<p role="status">Ouverture…</p>');void refresh();
 }
 async function rpc(s,action,data){
   if(!live(s)||!can(s.zone,s.kind))throw {code:'42501'};
   const result=await supabaseClient.rpc('pilot_journal',{p_action:action,p_data:{kind:s.kind,...data}});
   if(result.error||!result.data)throw result.error||new Error();
   return result.data;
 }
 function failure(s,e,done=''){
   if(!live(s))return;
   if(e?.code==='42501'){
     s.data=null;s.dirty=false;s.view='list';s.row=null;
     shell('<p>Votre compte n’a plus accès à cette vue. Revenez au module.</p>','Accès refusé',true);return;
   }
   if(s.view==='list'){
     shell(`<section class="j-panel"><h2>${title()}</h2>${btn('refresh','Réessayer','j-primary')}</section>`,
       done?done+' Actualisez la liste.':e?.code==='40001'?'Cette fiche a changé. Rechargez la liste.':'Lecture impossible. Vérifiez la connexion puis réessayez.',true);
     return;
   }
   if(e?.code==='40001'){
     notice('Cette fiche a changé. Copiez votre texte, puis revenez à la liste pour relire la dernière version.',true);
   }else if(['22023','23514','22007','22008'].includes(e?.code)){
     notice('Vérifiez les champs et la date. Rien n’a été enregistré.',true);
   }else notice('Enregistrement non confirmé. Votre saisie est conservée. Vérifiez la connexion et réessayez.',true);
 }
 async function refresh(info='',silent=false){
   const s=S;if(!live(s)||s.saving||s.view!=='list')return;
   const v=++s.version;
   try{
     const data=await rpc(s,'list',{filter:s.filter,team:s.team||null,page:s.page,day:s.day});
     if(!live(s)||v!==s.version)return;
     if(s.page&&!data.rows.length){s.page--;return refresh(info);}
     if(silent&&JSON.stringify(data)===JSON.stringify(s.data)&&box().querySelector('.j-grid')){
       if(box().querySelector('[data-status].j-error'))notice('');
       return;
     }
     s.data=data;list(info,!silent);
   }catch(e){
     if(live(s)&&v===s.version){
       if(!silent||e?.code==='42501')failure(s,e,info);
       else notice('Actualisation impossible. Les informations affichées peuvent avoir changé.',true);
     }
   }
 }
 function heading(title,body,tools=''){
   return `<header class="j-head"><div><h2>${title}</h2><p>${body}</p></div>${tools}</header>`;
 }
 function item(row){
   const repair=row.kind==='repairs',done=row.state==='done',today=S.data.today;
   const caption=repair?escape(row.equipment):relative(row.day,today)+' · '+shifts[row.shift];
   const status=repair?chip(states[row.state],done?'green':row.state==='progress'?'blue':'amber')
     :done?chip('Traitée','green'):!row.seen?chip('Non lue','blue'):'';
   const late=repair?row.due&&row.due<today:row.day<today;
   const note=repair?`<small>${escape(row.location)}</small>`:'';
   const signature=`<small>${escape(row.signature)} · ${when(row.created)}</small>`;
   const follow=repair?`${row.last?`<div class="j-follow"><b>${escape(row.last.signature)} · ${when(row.updated)}</b>
       <p>${escape(row.last.comment)}</p>${row.handler?`<small>Suivi par ${escape(row.handler)}</small>`:''}</div>`:''}
      ${row.due?`<strong>Prochaine action · ${relative(row.due,today)}</strong>`:''}`
     :`${row.reads.length?`<small>Lu par ${escape(row.reads.join(', '))}</small>`:''}
       ${row.last?`<small>${done?'Traitée':'Rouverte'} par ${escape(row.last.signature)} · ${when(row.updated)}</small>`:''}`;
   const actions=repair?btn('history','Historique')+(row.manage?btn('follow',done?'Rouvrir la panne':'Mettre à jour','j-strong'):''):
     (!done&&!row.seen?btn('read',glyph('check')+'Marquer comme lu','j-strong'):'')+btn('toggle',done?'Rouvrir':'Clôturer');
   return `<article class="j-entry ${row.urgent&&!done?'j-urgent':''}" data-item="${row.id}">
    <div class="j-tags">${chip(labels[row.team])}${status}${row.urgent&&!done?chip('Urgent','red'):''}
      ${late&&!done?chip(repair?'Échéance passée':'En retard','amber'):''}</div>
    <div><h3>${caption}</h3>${note}</div><p class="j-body">${escape(row.body)}</p>${signature}${follow}
    <footer>${actions}</footer></article>`;
 }
 function list(info='',scroll=true){
   const s=S,d=s.data,repair=s.kind==='repairs';
   const tabs=repair?[['active','En suivi',d.active],['open','À traiter',d.open],['progress','En cours',d.progress],['closed','Réparées']]:
    [['active','À traiter',d.active],['unread','Non lues',d.unread],['future','À venir',d.future],['closed','Traitées']];
   const extra=!repair&&d.repairs&&can(s.zone,'repairs')?btn('repairs',glyph('tool')+d.repairs+' panne'+(d.repairs>1?'s':'')+' en suivi →','j-link'):'';
   const dateFilter=repair?'':`<label class="j-filter">Date de service<input type="date" data-calendar aria-label="Notes ouvertes pour cette date" value="${s.filter==='day'?escape(s.day):''}"></label>`;
   const text=repair?'Du signalement à la remise en service.':'Un seul carnet pour la Salle et la Cuisine. Les notes ouvertes restent visibles après leur date.';
   const toolbar=btn('new',glyph('plus')+(repair?'Signaler une panne':'Écrire une note'),'j-primary');
   const pages=Math.ceil(d.total/30);
   const empty=({active:repair?'Aucune panne en suivi':'Aucune note à traiter',unread:'Tout est lu',future:'Aucune note programmée',
    closed:repair?'Aucune réparation enregistrée':'Aucune note clôturée',day:'Aucune note ouverte à cette date',progress:'Aucune intervention en cours',open:'Aucun signalement en attente'})[s.filter];
   shell(`${heading(title(),text,toolbar)}
    <div class="j-controls">
      <div class="j-tabs" role="group" aria-label="Afficher">${tabs.map(([k,t,n])=>btn('filter',t+(n!=null?' <b>'+n+'</b>':''),'',`data-value="${k}" aria-pressed="${s.filter===k}"`)).join('')}</div>
      <div class="j-filters">
        <label class="j-filter">Destinataires<select data-team>${option('','Tous',s.team)}${d.teams.map(x=>option(x,x==='both'?'Les deux':labels[x],s.team)).join('')}</select></label>
        ${dateFilter}${btn('refresh',glyph('refresh')+'Actualiser')}
      </div>
    </div>
    <div class="j-caption"><strong>${s.filter==='day'?date(s.day):date(d.today)}</strong>${extra}</div>
    <div class="j-grid">${d.rows.map(item).join('')||`<section class="j-empty">${glyph(repair?'tool':'note')}<h3>${empty}</h3>${s.team||s.filter!=='active'?btn('reset','Revenir à la vue du jour'):''}</section>`}</div>
    ${pages>1?`<footer class="j-pages">${btn('prev','Précédent','',s.page?'':'disabled')}${s.page+1} / ${pages}${btn('next','Suivant','',s.page<pages-1?'':'disabled')}</footer>`:''}`,info,false,scroll);
 }
 function form(row){
   const s=S,d=s.data,repair=s.kind==='repairs',again=row?.state==='done';
   s.version++;s.view='form';s.row=row;s.dirty=false;s.newId=row?.id||crypto.randomUUID();
   const caption=row?(again?'Rouvrir la panne':'Suivi de la panne'):repair?'Signaler une panne':'Écrire une note';
   const audience=`<label>Destinataires<select name="team">${d.teams.map(x=>option(x,labels[x],s.zone)).join('')}</select>
     <small data-audience></small></label>`;
   const planning=`<div class="j-pair"><label>Date du service<input type="date" name="day" required min="${d.today}" value="${d.today}"></label>
     <label>Service<select name="shift">${Object.entries(shifts).map(([v,t])=>option(v,t,'day')).join('')}</select></label></div>
     <div class="j-shortcuts">${[0,1,2].map(n=>btn('when',relative(plus(d.today,n),d.today),'',`data-value="${plus(d.today,n)}"`)).join('')}</div>
     <small data-date-label aria-live="polite"></small>`;
   const equipment=`<div class="j-pair"><label>Équipement<input name="equipment" maxlength="100" placeholder="Ex. Lave-verres" required></label>
     <label>Emplacement<input name="location" maxlength="100" placeholder="Ex. Bar du rez-de-chaussée" required></label></div>`;
   const create=`${audience}${repair?equipment:planning}
     <label>${repair?'Que se passe-t-il ?':'Message pour l’équipe'}<textarea rows="4" name="body" maxlength="2000" required placeholder="${repair?'Décrivez le problème constaté.':'Ex. Dresser la table de 12 pour le groupe de midi.'}"></textarea></label>
     <label class="j-checkbox"><input type="checkbox" name="urgent">Signaler comme urgent</label>
     <small>${repair?'La panne sera visible par les personnes autorisées. Aucun prestataire ne sera contacté.':'La note est visible dès maintenant dans le carnet des destinataires. À la date prévue, elle passe dans « À traiter ».'}</small>`;
   const change=row?`<div class="j-follow"><b>${escape(row.equipment)} · ${escape(row.location)}</b><p>${escape(row.body)}</p></div>
     <label>État<select name="state">${again?option('open','Rouverte · à traiter','open'):option('progress','En cours','progress')+option('done','Réparée')}</select></label>
     <div class="j-pair"><label>Intervenant ou responsable<input name="handler" maxlength="100" placeholder="Facultatif" value="${escape(row.handler)}"></label>
       <label data-next>Prochaine action<input type="date" name="due" min="${row.day}" value="${row.due||''}"></label></div>
     <label>${again?'Motif de la réouverture':'Intervention ou prochaine étape'}<textarea rows="4" name="comment" maxlength="1000" required></textarea></label>`:'';
   shell(`<form class="j-panel" autocomplete="off">
      ${heading(caption,row?'Le suivi est daté et signé à chaque modification.':'Le nom de l’auteur et la date seront enregistrés.')}
      ${row?change:create}
      <footer>${btn('back','Annuler')}<button class="j-primary" type="submit">${row?'Enregistrer le suivi':repair?'Enregistrer la panne':'Ajouter au carnet'}</button></footer>
    </form>`);
   syncForm(box().querySelector('form'));
 }
 function syncForm(f){
   const fields=f.elements;
   if(fields.team)f.querySelector('[data-audience]').textContent=fields.team.value==='both'?'Une seule fiche, partagée entre les deux équipes.':'Visible uniquement pour ce service.';
   if(fields.day){
     for(const b of f.querySelectorAll('[data-j=when]'))b.setAttribute('aria-pressed',String(b.dataset.value===fields.day.value));
     f.querySelector('[data-date-label]').textContent=fields.day.value?'Service du '+new Intl.DateTimeFormat('fr-BE',{dateStyle:'full',timeZone:'UTC'}).format(new Date(fields.day.value)):'Choisissez une date.';
   }
   if(fields.state){
     const hide=fields.state.value==='done';
     f.querySelector('[data-next]').hidden=hide;fields.due.disabled=hide;
   }
 }
 function busy(s,on){
   s.saving=on;
   if(live(s)){
     box().querySelector('.j-shell').inert=on;
     box().setAttribute('aria-busy',String(on));
   }
 }
 async function save(s,action,data,info){
   s.version++;
   busy(s,true);
   try{
     const answer=await rpc(s,action,data);
     if(!live(s))return;
     if(answer.id!==data.id)throw new Error();
     busy(s,false);s.dirty=false;s.row=null;
     if(s.view==='form'){
       s.team='';s.filter=data.state==='done'?'closed':data.day>answer.today?'future':'active';
       s.page=0;s.view='list';shell('<p>Actualisation…</p>');
     }
     await refresh(info);
   }catch(e){
     if(!live(s))return;
     busy(s,false);failure(s,e);
   }
 }
 async function submit(f){
   const s=S;if(!live(s)||s.saving||s.view!=='form')return;
   const data=Object.fromEntries(new FormData(f));
   for(const name of ['body','equipment','location','comment']){
     if(f.elements[name]&&!data[name]?.trim()){notice('Complétez le champ avant d’enregistrer.',true);f.elements[name].focus();return;}
   }
   data.id=s.newId;
   if(s.row)data.revision=s.row.revision;
   else data.urgent=!!data.urgent;
   await save(s,s.row?'change':'create',data,s.row?'Suivi enregistré.':s.kind==='repairs'?'Panne enregistrée.':'Note ajoutée au carnet.');
 }
 async function history(row){
   const s=S,v=++s.version;
   s.view='history';
   shell('<p>Chargement de l’historique…</p>');
   try{
     const {events}=await rpc(s,'history',{id:row.id});
     if(!live(s)||v!==s.version)return;
     const report={state:'report',at:row.created,signature:row.signature,comment:row.body};
     shell(`<section class="j-panel">${heading(escape(row.equipment),'Historique · '+escape(row.location),btn('back','Retour aux pannes'))}
       <ol class="j-history">${[...events,report].map(event=>`<li>
       <b>${event.state==='report'?'Signalement':event.state==='open'?'Réouverture':states[event.state]}</b>
       <small>${when(event.at)} · ${escape(event.signature)}</small><p class="j-body">${escape(event.comment)}</p>
       ${event.handler?`<small>Suivi par ${escape(event.handler)}</small>`:''}${event.due?`<small>Échéance · ${date(event.due)}</small>`:''}</li>`).join('')}</ol></section>`);
   }catch(e){
     if(live(s)&&s.version===v){s.view='list';failure(s,e);}
   }
 }
 async function action(b){
   const s=S;if(!live(s)||s.saving)return;
   const op=b.dataset.j;
   if(op==='back'){
     if(!await leave()||!live(s))return;
     if(s.view==='list')return nav().openZone(s.zone);
     s.view='list';s.row=null;s.version++;shell('<p>Actualisation…</p>');return refresh();
   }
   if(op==='when'&&s.view==='form'){
     b.form.elements.day.value=b.dataset.value;s.dirty=true;syncForm(b.form);return;
   }
   if(s.view!=='list')return;
   if(op==='refresh')return refresh();
   if(op==='repairs')return open(s.zone,'repairs');
   if(op==='new')return form(null);
   if(op==='reset'){s.team='';s.filter='active';s.page=0;return refresh();}
   if(op==='filter'){s.filter=b.dataset.value;s.page=0;return refresh();}
   if(op==='prev'||op==='next'){s.page+=op==='next'?1:-1;return refresh();}
   const row=s.data?.rows.find(x=>x.id===b.closest('[data-item]')?.dataset.item);
   if(!row)return;
   if(op==='read')return save(s,'read',{id:row.id},'Lecture enregistrée pour votre compte.');
   if(op==='history')return history(row);
   if(op==='follow'&&row.manage)return form(row);
   if(op==='toggle'){
     const closed=row.state==='done';
     if(!await root.stopflowDialogs.confirm(closed?'Rouvrir cette note pour tous ses destinataires ?':'Marquer cette note comme traitée pour tous ses destinataires ?')||!live(s))return;
     return save(s,'change',{id:row.id,revision:row.revision,state:closed?'open':'done'},closed?'Note rouverte.':'Note clôturée.');
   }
 }
 function update(){
   if(!S)return;
   if(!live(S))return wipe();
   if(!document.hidden&&!S.saving&&S.view==='list'&&S.data&&!box().querySelector('input:focus,select:focus'))void refresh('',true);
 }
 root.addEventListener('beforeunload',e=>{if(hasDraft()){e.preventDefault();e.returnValue='';}});
 root.addEventListener('pagehide',()=>{if(!hasDraft())wipe();});
 root.addEventListener('pageshow',e=>{if(e.persisted&&!S&&box()&&!box().classList.contains('hidden'))nav()?.openHome();});
 root.addEventListener('focus',update);
 document.addEventListener('visibilitychange',update);
 root.setInterval(update,60000);
 root.stopflowJournal=Object.freeze({open,title,parent,leave,hasDraft});
})(window);
