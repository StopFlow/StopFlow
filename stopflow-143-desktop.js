/* Ordinateur. Les seules destinations sont les cartes et raccourcis du compte
   affiché. La barre du pilote reste responsable de la sortie des formulaires. */
(function(){
 'use strict';
 const mq=matchMedia('(min-width:1180px) and (hover:hover) and (pointer:fine)');
 const coarse=matchMedia('(any-pointer:coarse)');
 const enabled=()=>mq.matches&&!coarse.matches;
 const home=()=>document.getElementById('sf70Home');
 const app=()=>document.getElementById('app');
 const current=()=>document.querySelector('#app main.main > .page:not(.hidden)');
 const actor=()=>{try{return session?.authMode==='supabase'?session.id:''}catch{return ''}};
 const esc=v=>String(v??'').replace(/[<>"'&]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const art=()=>window.stopflowServiceHome;
 const brand=()=>art().logo;
 const paths={search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l5 5',collapse:'M3 4H21V20H3ZM9 4V20M17 9l-3 3 3 3',open:'M3 4H21V20H3ZM9 4V20M14 9l3 3-3 3',close:'M5 5l14 14m0-14L5 19'};
 const icon=k=>paths[k]?`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`:art().icon(k,19);
 const platform=/Mac/.test(navigator.platform)?'⌘':'Ctrl';
 const fold=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 let viewer='',rail=null,palette=null,busy=false,compact=false,lastPage=null;
 function sources(){
   const page=home();
   if(!page)return [];
   const cards=[...page.querySelectorAll('.sf70-card-grid .sf70-action-card[data-sf70-card]')].filter(n=>!n.hidden&&n.style.display!=='none'&&!n.classList.contains('hidden'));
   return cards.map(button=>{
     const id=button.dataset.sf70Card;
     return {id,label:button.querySelector('.sf70-card-title')?.textContent.trim()||'',icon:art().iconFor(id),button,disabled:button.disabled};
   }).filter(x=>x.label);
 }
 function shortcuts(){
   const choices=window.stopflowQuickAccess?.choices()||[];
   return [...home().querySelectorAll('[data-quick]')].flatMap(b=>{
     const id=b.dataset.quick,c=choices.find(x=>x.id===id);
     return c&&!b.disabled?[{id:'quick/'+id,label:c.name,icon:art().iconFor(id,true),button:b,quick:true}]:[];
   });
 }
 function active(p){
   if(p===home())return 'home';
   if(p.id==='sf91Reservations')return 'zone:reservations';
   if(p.id==='sfTeo')return 'assistant-telephone';
   if(p.id==='sf100Operations'||['settings','users','installation'].includes(p.id))return 'zone:general';
   if(p.id==='sf137Recipes'&&window.stopflowRecipes?.parent()==='Cha-Croque')return 'zone:chacroque';
   const d=window.stopflow070CardNavigation.runtime.currentZone;
   return d&&d!=='home'?'zone:'+d:'';
 }
 function link(x,selected=false){
   const note=x.disabled?' · En travaux':'',label=esc(x.label+note);
   return `<button type="button" class="sf143-link" data-pilot-action="desktop-module" data-sf143-go="${esc(x.id)}" title="${label}" aria-label="${label}" ${x.disabled?'disabled':''} ${selected?'aria-current="page"':''}>${icon(x.icon)}<span>${esc(x.label)}</span>${x.disabled?icon('lock'):''}</button>`;
 }
 const start={id:'home',label:'Accueil',icon:'home'};
 function dismiss(){if(palette){palette.close();palette.remove();palette=null}}
 function reset(){
   dismiss();rail?.remove();rail=null;lastPage=null;
   if(document.body.classList.contains('sf143-wide'))document.body.classList.remove('sf143-wide','sf143-small');
 }
 function allowed(){
   return enabled()&&viewer&&viewer===actor()&&window.stopflow070CardNavigation?.runtime.loaded&&app()&&!app().classList.contains('hidden')&&home()&&art();
 }
 function sync(p){
   const who=actor();
   if(viewer!==who){reset();viewer='';compact=false}
   if(!who||!p||!art()||!home()){if(rail)reset();return}
   if(p===home()&&home().querySelector('.sf131-board'))viewer=who;
   if(!allowed()){if(rail)reset();return}
   if(!rail?.isConnected){
     rail=document.createElement('nav');rail.id='sf143Nav';rail.setAttribute('aria-label','Modules de StopFlow');
     rail.onclick=e=>{
       const b=e.target.closest('[data-sf143]');if(!b||!allowed())return;
       if(b.dataset.sf143==='find')find();
       if(b.dataset.sf143==='fold'){compact=!compact;sync(current());rail.querySelector('[data-sf143=fold]')?.focus({preventScroll:true})}
       if(b.dataset.sf143==='custom'&&current()===home()){
         home().querySelector('.sf70-home-intro .sf70-start')?.click();
         requestAnimationFrame(()=>home().querySelector('.sf70-home-intro')?.scrollIntoView({block:'start'}));
       }
     };
     app().prepend(rail);
   }
   if(lastPage!==p){dismiss();lastPage=p}
   const sel=active(p),items=sources(),quick=p!==home()?shortcuts():[];
   const customise=p===home()&&!!home().querySelector('.sf70-home-intro .sf70-start');
   const sig=JSON.stringify([sel,p.id,compact,customise,...items.concat(quick).map(x=>[x.id,x.label,x.disabled])]);
   if(sig===rail.dataset.signature)return;
   if(palette)dismiss();
   rail.dataset.signature=sig;
   document.body.classList.add('sf143-wide');document.body.classList.toggle('sf143-small',compact);
   const desc=compact?'Développer le menu':'Réduire le menu';
   rail.innerHTML=`<div class="sf143-brand">${brand()}<strong>StopFlow</strong></div>
    <div class="sf143-navbody">
     <button type="button" data-sf143="find" aria-label="Rechercher un outil" title="Rechercher un outil" aria-haspopup="dialog">${icon('search')}<span>Rechercher</span><kbd>${platform} K</kbd></button>
     ${link(start,sel==='home')}<div class="sf143-section">Modules</div>
     ${items.map(x=>link(x,sel===x.id)).join('')}
     ${quick.length?'<div class="sf143-section">Accès rapides</div>'+quick.map(x=>link(x)).join(''):''}
    </div><div class="sf143-end">
     ${customise?`<button type="button" data-sf143="custom" title="Personnaliser les modules" aria-label="Personnaliser les modules">${icon('edit')}<span>Personnaliser</span></button>`:''}
     <button type="button" data-sf143="fold" aria-expanded="${!compact}" title="${desc}" aria-label="${desc}">${icon(compact?'open':'collapse')}<span>${desc}</span></button>
    </div>`;
 }
 function resolve(id){
   if(id==='home')return start;
   return (id.startsWith('quick/')?shortcuts():sources()).find(x=>x.id===id&&!x.disabled);
 }
 async function navigate(b,leave){
   if(!b||busy||!allowed()||!(rail?.contains(b)||palette?.contains(b)))return;
   const id=b.dataset.sf143Go,p=current(),a=viewer;
   if(!resolve(id))return;
   dismiss();
   if(id==='home'&&p===home()){p.scrollTop=0;p.parentElement?.scrollTo(0,0);window.scrollTo(0,0);return}
   busy=true;
   try{
     if(p!==home()){
       if(window.stopflowOperations?.state?.busy||window.stopflowInventory?.state?.busy)return;
       const dirty=window.stopflowOperations?.hasDraft()||window.stopflowReceipts?.hasDraft()||document.getElementById('sf136-host')?.shadowRoot?.querySelector('form.sf129-edit');
       if(dirty&&!await window.stopflowDialogs.confirm('Quitter la saisie en cours ? Les champs non enregistrés peuvent être perdus.'))return;
       if(!allowed()||a!==viewer||p!==current()||!await leave())return;
     }
     if(!allowed()||a!==viewer||p!==current())return;
     const x=resolve(id);if(!x)return;
     if(id==='home')window.stopflow070CardNavigation.openHome();
     else if(id==='relation')window.stopflowRelation?.open();
     else if(x.quick)window.stopflowQuickAccess.choices().find(c=>c.id===id.slice(6))?.run();
     else window.stopflow070CardNavigation.openZone(id.replace(/^zone:/,''));
   }finally{busy=false}
 }
 function find(){
   if(!allowed()||palette||document.querySelector('dialog[open]'))return;
   const d=palette=document.createElement('dialog');d.id='sf143Lookup';d.setAttribute('aria-label','Rechercher un outil');
   d.innerHTML=`<header>${icon('search')}<input type="search" aria-label="Rechercher un module ou un accès rapide" placeholder="Module ou accès rapide" autocomplete="off"><button type="button" title="Fermer" aria-label="Fermer">${icon('close')}</button></header><div class="sf143-matches"></div>`;
   document.body.append(d);
   const input=d.querySelector('input'),panel=d.querySelector('.sf143-matches');
   const refresh=()=>{
     if(!allowed())return dismiss();
     const q=fold(input.value.trim());
     const items=[start,...sources(),...shortcuts()].filter(x=>!x.disabled&&fold(x.label).includes(q));
     panel.innerHTML=items.map(x=>link(x)).join('')||'<p>Aucun résultat</p>';
   };
   d.querySelector('header button').onclick=dismiss;d.oncancel=()=>dismiss();
   input.oninput=refresh;
   d.onkeydown=e=>{
     if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismiss();return}
     const btns=[...panel.querySelectorAll('button')],at=btns.indexOf(document.activeElement);
     if(e.key==='Enter'&&e.target===input){e.preventDefault();btns[0]?.click()}
     if(e.key==='ArrowDown'||e.key==='ArrowUp'){
       e.preventDefault();const n=at+(e.key==='ArrowDown'?1:-1);
       (n<0?input:btns[Math.min(n,btns.length-1)])?.focus();
     }
   };
   refresh();d.showModal();input.focus();
 }
 document.addEventListener('keydown',e=>{
   if(e.defaultPrevented||!allowed()||e.isComposing||e.altKey||e.shiftKey||!(e.metaKey||e.ctrlKey))return;
   if(document.querySelector('dialog[open]')||e.composedPath().some(n=>n?.matches?.('dialog[open],[contenteditable=true]')))return;
   const k=e.key.toLowerCase();
   if(k==='k'){e.preventDefault();if(!e.repeat)find()}
   if(k==='s'&&current()?.id==='sf121Inventory'){
     const b=current().querySelector('button[data-inv=save]');
     if(!b)return;
     e.preventDefault();
     if(!e.repeat&&!b.disabled&&!window.stopflowInventory?.state?.busy&&window.stopflowInventory?.state?.dirty&&!window.stopflowInventory?.state?.intent?.current)b.click();
   }
 });
 function resize(){if(!enabled())reset();window.stopflowHarmony?.refresh()}
 for(const q of [mq,coarse])q.addEventListener('change',resize);
 window.addEventListener('pagehide',reset);
 window.addEventListener('pageshow',e=>{if(e.persisted)resize()});
 window.stopflowDesktop=Object.freeze({enabled,sync,navigate});
 resize();
})();
