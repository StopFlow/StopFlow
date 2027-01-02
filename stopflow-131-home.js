/* Accueil du pilote. Le carnet, les cartes et leurs contrôles restent les seuls
   propriétaires des opérations. Une seule lecture du jour pour les deux services. */
(() => {
  'use strict';
  const M = window.stopflowServiceModel, model = window.stopflowHomeModel;
  if (!M || !model || window.stopflowServiceHome) return;
  const esc = text => String(text ?? '').replace(/[<>&"']/g, c =>
    ({'<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&#39;'})[c]);
  const paths = {
    wrench:'M14 6l4 4 3-3a6 6 0 0 1-7.5 7.5L6 22l-4-4 7.5-7.5A6 6 0 0 1 17 3Z',
    relation:'M21 12a2 2 0 0 1-2 2H10l-6 4V5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2zM9 18h7l4 3v-4M8 8h9',
    plan:'M4 3H20Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 4 3ZM3 12H21M12 3V21',
    new:'M12 4V20M4 12H20', home:'M3 10L12 3L21 10V21H15V14H9V21H3Z',
    modules:'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
    midi:'M7 12a5 5 0 1 1 10 0a5 5 0 1 1 -10 0M12 1V3M12 21V23M1 12H3M21 12H23M4 4L5.5 5.5M18.5 18.5L20 20M4 20L5.5 18.5M18.5 5.5L20 4',
    soir:'M20.7 14A9 9 0 0 1 10 3.3A9 9 0 1 0 20.7 14Z',
    phone:'M15 4Q20 5 21 10M15 8L17 10M4 3H8L10 8L8 10Q10 14 14 16L16 14L21 16V20Q21 22 17 21Q4 18 3 6Q3 3 4 3Z',
    user:'M8 8a4 4 0 1 1 8 0a4 4 0 1 1 -8 0M4 21a8 8 0 0 1 16 0',
    chef:'M6 14A5 5 0 0 1 7 4.5A6 6 0 0 1 17 4.5A5 5 0 0 1 18 14V21H6ZM6 17H18',
    room:'M3 3V9Q6 13 9 9V3M6 3V21M19 3Q13 7 14 14H19M19 3V21',
    star:'M10 3L12.6 10L20 12L12.6 14L10 21L7.5 14L1 12L7.5 10ZM19 2V7M16.5 4.5H21.5',
    gear:'M2 7H6M12 7H22M6 7a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M2 17H12M18 17H22M12 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
    calendar:'M6 2V6M17 2V6M3 9H21M21 12V6Q21 4 19 4H5Q3 4 3 6V18Q3 20 5 20H10M12 17a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M17 14V17L19 18',
    temp:'M9 14V5a3 3 0 0 1 6 0V14a5 5 0 1 1 -6 0M12 10V18',
    next:'M9 5L16 12L9 19',edit:'M4 16L17 3Q18 2 21 5L8 19L3 21ZM14 6L18 10M12 21H22',
    lock:'M5 10H19V21H5ZM8 10V6a4 4 0 1 1 8 0V10M12 15V17',
    book:'M12 5Q6 2 2 4V20Q6 18 12 21Q18 18 22 20V4Q18 2 12 5V21M5 8H8M5 12H8M16 8H19M16 12H19',
    box:'M3 7L12 2L21 7V17L12 22L3 17ZM3 7L12 12L21 7M12 12V22M8 4L16.5 9',
    tasks:'M9 5H5V21H19V5H15M9 3H15V7H9ZM9 13L11 15L15 11',
    note:'M5 3H19V21H5ZM3 7H7M3 12H7M3 17H7M14 4V20',
    message:'M3 9H8L20 4V19L8 14H3ZM8 9V14L10 21H6L4 14',
    refresh:'M20 6V12H14M20 12A8 8 0 1 0 19 16',
    store:'M3 10L6 4H18L21 10Q20 15 15 12Q12 15 9 12Q4 15 3 10ZM5 14V21H19V14M10 21V16H14V21'
  };
  const icon = (id, n=20) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id]||paths.modules}"/></svg>`;
  const logo = '<svg aria-hidden="true" width="36" height="36" viewBox="0 0 40 40"><path fill="#184FDB" d="M37 5H14a10.5 10.5 0 0 0 0 21h7.5l4.8-7.5H14a3 3 0 0 1 0-6h18.2Z"/><path fill="#2087EC" d="M3 35h23a10.5 10.5 0 0 0 0-21h-7.5l-4.8 7.5H26a3 3 0 0 1 0 6H7.8Z"/></svg>';
  const modules = {
    'relation':['relation','blue'],'zone:cuisine':['chef','blue'], 'zone:salle':['room','green'], 'zone:nettoyage':['star','grey'],
    'zone:chacroque':['store','orange'], 'zone:reservations':['calendar','orange'], 'assistant-telephone':['phone','purple'], 'zone:general':['gear','slate']
  };
  const quickIcons = {journal:'note',repairs:'wrench',recipes:'chef','cuisine-tasks':'tasks',relation:'relation',lunch:'book',reservations:'note',teo:'phone','salle-tasks':'tasks',temperatures:'temp',
    'receipt:cuisine':'box','receipt:salle':'box','inventory:cuisine':'modules','inventory:salle':'modules',idea:'message',suggestions:'book'};
  const spanIcon = (id,color) => `<span class="sf131-icon sf131-${color}">${icon(id)}</span>`;
  const actor = () => typeof session !== 'undefined' && session?.authMode==='supabase' && session.id || '';
  const shown = () => document.querySelector('#app:not(.hidden) #sf70Home:not(.hidden)');
  const context = () => window.stopflowReservations?.bookingContext?.();
  const management = () => typeof isAdmin==='function' && isAdmin();
  const nav = () => window.stopflow070CardNavigation;
  const journal = () => window.stopflowTeo?.canReadJournal?.() === true;
  const readings = () => nav()?.hasPermission('temperatures.readings.use','cuisine') === true;
  const time = () => M.local(new Date().toISOString());
  const num = (n, label, plural=label+'s') => `${n} ${n>1?plural:label}`;
  function currentDate(day) {
    const s = new Intl.DateTimeFormat('fr-BE',{timeZone:'Europe/Brussels',weekday:'long',day:'numeric',month:'long'}).format(new Date(day+'T11:00Z'));
    return s[0].toUpperCase()+s.slice(1);
  }

  const areas=['cuisine','salle'];
  const label={cuisine:'Cuisine',salle:'Salle',nettoyage:'Entretien'};
  const has=(key,area)=>nav()?.hasPermission(key,area)===true;
  function profileName(s){
    if(s.director)return 'Direction';
    const departments=Object.keys(label).filter(d=>[...nav().runtime.signatures].some(sig=>sig.endsWith('|'+d)));
    const home=session.department||session.departement;
    const primary=departments.length===1?departments[0]:departments.includes(home)?home:'';
    return primary==='salle'?'Équipe de salle':label[primary]||'Équipe';
  }
  function scope(){
    return areas.flatMap(dep=>['journal.use','repairs.use','inventory.use','checklists.run','articles.manage','orders.manage']
      .filter(k=>has(k,dep)).map(k=>dep+'|'+k));
  }
  let state=null, selected=null, timer;
  const controls = (id,content,options='') => `<button type="button" class="sf131-btn" data-home-go="${id}" ${options}>${content}</button>`;
  // Both periods come from the same authorized projection for this user and day.
  function overview(s){
    const periods=['midi','soir'],{midi,soir}=s.data;
    const total=`<div class="sf143-total">${icon('calendar',22)}<div><strong>Journée</strong><span>${num(midi.covers+soir.covers,'couvert')} · ${num(midi.bookings+soir.bookings,'réservation')}</span></div></div>`;
    const switches=periods.map(id=>{
      const v=s.data[id],closed=v.closed?' · Fermé':'';
      return controls(id,icon(id,21)+`<span><strong>${id==='midi'?'Midi':'Soir'}${closed}</strong><span>${num(v.covers,'couvert')} · ${num(v.bookings,'réservation')}</span></span>`,
        'aria-pressed="'+(s.period===id)+'"');
    });
    return `<div class="sf143-day" role="group" aria-label="Services du jour">${total}${switches.join('')}</div>`;
  }
  function dashboard(s) {
    const v=s.data?.[s.period], wide=s.desktop&&!!v, canBook=s.manage && v && !v.closed, evening=s.period==='soir';
    const periodSwitch = `<div class="sf131-shifts" role="group" aria-label="Service">${['midi','soir'].map(id =>
      controls(id,icon(id,17)+(id==='midi'?'Midi':'Soir'),`aria-pressed="${s.period===id}"`)).join('')}</div>`;
    const date = `<h1>${currentDate(s.day)}<span> ${s.day.slice(0,4)}</span></h1>`;
    const top=`<div class="sf131-top">${date}${s.view&&!wide?periodSwitch:''}<div class="sf131-options">
      ${s.view?controls('plan',icon('plan',18)+'Plan de salle'):''}
      ${canBook?controls('new',icon('new')+'Nouvelle réservation'):''}</div></div>`;
    let center='';
    if (v) {
      const meter=v.seats;
      const seats=meter?num(meter.free,'place libre','places libres'):'';
      const gauge=meter?`<div class="sf131-meter" style="--pct:${meter.percent}%" aria-label="${meter.percent} % de la capacité des plans sur des tables occupées"><b>${meter.percent} %</b><span>${seats}</span></div>`:'';
      const subtitle=v.closed?'Service fermé':v.expected?num(v.expected,'arrivée attendue','arrivées attendues'):'Aucune arrivée attendue';
      const max=Math.max(1,...v.bars.map(b=>b.count));
      const bars=v.bars.length?`<div class="sf131-bars">${v.bars.map(b=>`<div><div class="sf131-fill${b.count===max?' peak':''}" style="height:${b.count*100/max}%"><b>${b.count}</b></div><small>${b.time}</small></div>`).join('')}</div>`:`<p>${v.closed?'Service fermé':'Aucune réservation confirmée'}</p>`;
      const chart=s.director?`<div class="sf131-chart"><strong>Couverts par heure d’arrivée</strong>${bars}</div>`:'';
      const hero=`<div class="sf131-hero${evening?' sf131-evening':''}">
        <div class="sf131-figures"><div class="sf131-shift">${icon(s.period)} Service du ${s.period}</div>
        <div class="sf131-total"><b>${v.covers}</b> ${v.covers>1?'couverts':'couvert'}</div>
        <div class="sf131-minor">${num(v.bookings,'réservation')}<span>${seats?' · '+seats:''}</span></div>
        ${gauge||`<strong class="sf131-state">${subtitle}</strong>`}</div>${chart}</div>`;
      const tip=meter?'Les places libres correspondent aux tables entièrement disponibles sur les plans actifs. Vérifiez le placement avant de confirmer.':'';
      const notice = v.closed ? `<div class="sf131-closed">Service du ${s.period} fermé. ${v.bookings?'Les réservations déjà inscrites restent visibles.':''}</div>` : '';
      const content=wide&&!s.director?
        arrivals(v)+`<div class="sf143-summary">${hero}${follow(s,null)}</div>`:
        hero+(s.director?follow(s,v):arrivals(v))+(wide?arrivals(v):'');
      center=notice+`<div class="sf131-balance" title="${tip}">${content}</div>`;
    } else if(s.failed || s.offline){
      center=`<div class="sf131-problem" role="status">${s.offline?'Hors ligne. Actualisez dès le retour du réseau.':'Les données du service sont indisponibles.'} ${controls('retry',icon('refresh',17)+'Réessayer')}</div>`;
    } else if(s.loading){
      center='<div class="sf131-wait" role="status">Lecture du service…</div>';
    }
    const mobile=`<nav class="sf131-dock" aria-label="Navigation du service">
      ${controls('home',icon('home')+'Accueil','aria-current="page"')}
      ${s.view?controls('plan',icon('plan')+'Plan'):''}
      ${canBook?controls('new','<span>'+icon('new',23)+'</span>Réserver'):''}
      ${s.teo?controls('teo',icon('phone')+'Téo'):''}
      ${controls('modules',icon('modules')+'Modules')}
    </nav>`;
    return top+(wide?overview(s):'')+center+((!v||!s.director&&!wide)&&!s.offline?follow(s,null):'')+mobile;
  }
  function follow(s,v){
    const rows=[],p=s.priorities||{},positive=x=>Number.isSafeInteger(x)&&x>0;
    const row=(id,ic,color,text,dep='')=>rows.push(controls(id,spanIcon(ic,color)+`<span>${text}</span>`+icon('next',16),dep?'data-dep="'+dep+'"':''));
    if(positive(p.urgent)&&areas.some(d=>has('repairs.use',d)))
      row('repairs','wrench','red',num(p.urgent,'panne urgente','pannes urgentes'));
    if(positive(p.notes)&&areas.some(d=>has('journal.use',d)))
      row('journal','note','blue',num(p.notes,'note à lire','notes à lire'));
    const pending=v?.pending??(s.view&&s.manage?s.data?.[s.period]?.pending:0);
    if(pending)row('pending','calendar','orange',num(pending,'réservation à placer','réservations à placer'));
    if(s.temp&&positive(s.temperatures))row('temperatures','temp','orange',num(s.temperatures,'température à relever','températures à relever'));
    if(v){
      const urgent=window.stopflowRelation?.summary()?.urgent;
      if(positive(urgent))row('relation','relation','orange',num(urgent,'dossier prioritaire','dossiers prioritaires'));
      if(s.journal){
        const n=s.calls?.todo;
        const calls=typeof n!=='number'||s.calls.partial&&!n?'Vérifier le journal de Téo':
          n?(s.calls.partial?'Au moins ':'')+num(n,'appel','appels')+' de Téo à vérifier':'Aucun appel de Téo à traiter';
        if(n!==0||s.calls?.partial||!rows.length)row('teo','phone','purple',calls);
      }
    }
    for(const dep of areas){
      if(has('inventory.use',dep)&&positive(p.deliveries?.[dep]))row('delivery','box','orange',
        num(p.deliveries[dep],'bon à contrôler','bons à contrôler')+' · '+label[dep],dep);
      if(has('checklists.run',dep)&&positive(p.checklists?.[dep]))row('tasks','tasks','blue',
        num(p.checklists[dep],'checklist à reprendre','checklists à reprendre')+' · '+label[dep],dep);
    }
    if(v&&!v.pending&&rows.length<3)row('plan','calendar','blue','Toutes les réservations sont placées');
    if(v&&s.temp&&!s.temperatures&&rows.length<3)
      row('temperatures','temp','blue',s.temperatures===0?'Températures relevées':'Relevés du jour');
    if(!rows.length&&!s.partial)return '';
    const limit=s.desktop?7:3,extra=rows.length-limit;
    const expand=extra>0?controls('expand',s.expanded?'Réduire':num(extra,'autre suivi','autres suivis')+' '+icon('next',15),
      'aria-expanded="'+!!s.expanded+'"'):'';
    return `<section class="sf131-follow sf131-panel${v?'':' sf142-follow'}"><header><h2>À suivre</h2>${controls('retry',icon('refresh',18),'aria-label="Actualiser le tableau de bord"')}</header>
      ${s.partial?'<p class="sf142-warning" role="status">Suivi incomplet. Actualisez pour réessayer.</p>':''}
      ${(s.expanded?rows:rows.slice(0,limit)).join('')}${expand}</section>`;
  }
  function arrivals(v){
    const body=v.arrivals.map((b,i)=>{
      const labels=b.labels.length?(b.labels.length>1?'Tables ':'Table ')+b.labels.join(' + '):'À placer';
      return controls('arrival',`<b>${b.time.replace(':',' h ')}</b><strong>${num(b.covers,'couvert')}</strong>
        <span class="sf131-label${b.labels.length?'':' missing'}">${esc(labels)}</span>
        <small>${esc(b.hint)||'—'}</small>`,`data-row="${i}"`);
    }).join('');
    return `<section class="sf131-arrivals sf131-panel"><header><h2>Prochaines arrivées</h2>${controls('list','<span>Tout voir</span><b>Réservations</b>'+icon('next',16))}</header>
      ${body?'<div class="sf131-cols"><span>Heure</span><span>Couverts</span><span>Table</span><span>Demande</span></div>'+body:
      '<p>Aucune arrivée en attente pour ce service.</p>'}</section>`;
  }

  function decorate(home, bar, s) {
    let brand=bar.querySelector('.sf131-brand');
    if(!brand){
      brand=document.createElement('div');brand.className='sf131-brand';
      brand.innerHTML=logo+'StopFlow<small>'+icon('store',19)+'L’Union <span>· Nivelles</span></small>';
      bar.prepend(brand);
    }
    let profile=bar.querySelector('.sf131-profile');
    if(!profile){
      profile=document.createElement('button');profile.type='button';profile.className='sf131-profile';
      profile.setAttribute('aria-label','Mon profil');profile.onclick=()=>bar.querySelector('[data-pilot-action=profile]')?.click();
      bar.querySelector('[data-pilot-tools]').before(profile);
    }
    const role=profileName(s);
    if(profile.dataset.role!==role){
      profile.dataset.role=role;
      profile.innerHTML=spanIcon(role==='Équipe de salle'?'room':'user','blue')+
        `<span><span class="sf131-long-role">${role}</span><span class="sf131-short-role">${role==='Équipe de salle'?'Salle':role}</span><small>L’Union</small></span>`;
    }
    const intro=home.querySelector('.sf70-home-intro');
    if(intro&&!intro.querySelector('.sf131-modules')){
      const h=document.createElement('h2');h.className='sf131-modules';h.textContent='Modules';intro.prepend(h);
      intro.tabIndex=-1;
    }
    window.stopflowRelation?.decorate(home);
    for(const card of home.querySelectorAll('.sf70-card-grid .sf70-action-card:not([data-sf131])')){
      const pair=modules[card.dataset.sf70Card];if(!pair)continue;
      card.dataset.sf131=pair[1];const pic=card.querySelector('.sf70-card-icon');
      if(pic)pic.innerHTML=icon(pair[0],24);
      const arrow=card.querySelector('.sf70-card-arrow');if(arrow)arrow.innerHTML=icon(card.disabled?'lock':'next',17);
      if(card.disabled)card.querySelector('.sf70-card-description').textContent='En travaux';
    }
    const q=home.querySelector('.sf101-quick');
    if(q){
      for(const b of q.querySelectorAll('.sf120-shortcuts > button:not([data-sf131])')){
        const pic=b.querySelector('span');b.dataset.sf131='quick';
        if(pic)pic.innerHTML=icon(quickIcons[b.dataset.quick]||'modules',20);
      }
      const edit=q.querySelector('[data-quick-customize]');
      if(edit&&!edit.querySelector('svg'))edit.insertAdjacentHTML('afterbegin',icon('edit',16));
    }
  }

  function draw(s) {
    if(s!==state || actor()!==s.user || !shown())return;
    const home=shown();
    home.dataset.sf131View=s.director?'direction':s.view?'salle':'equipe';
    const bar=document.getElementById('sfPilotToolbar');
    if(!bar?.querySelector('[data-pilot-tools]'))return;
    decorate(home,bar,s);
    let box=home.querySelector('.sf131-board');
    if(!box){
      box=document.createElement('div');box.className='sf131-board';home.prepend(box);
      box.addEventListener('click',choose);
    }
    s.desktop=!!window.stopflowDesktop?.enabled();
    const html=dashboard(s);
    if(box.sfMarkup===html)return;
    const focus=box.contains(document.activeElement)?document.activeElement.dataset.homeGo:null;
    box.sfMarkup=html;box.innerHTML=html;
    if(focus)box.querySelector('[data-home-go="'+focus+'"]')?.focus({preventScroll:true});
  }
  async function choose(event) {
    const btn=event.target.closest('button[data-home-go]'),s=state;
    if(!btn||!s||!shown()||actor()!==s.user)return;
    let go=btn.dataset.homeGo;
    if(go==='home'){
      shown().scrollTop=0;return;
    }
    if(go==='modules'){
      const dest=shown().querySelector('.sf70-home-intro');
      dest?.scrollIntoView({block:'start'});dest?.focus({preventScroll:true});return;
    }
    if(go==='retry'){if(!s.pending)return renew();return;}
    if(go==='expand'){s.expanded=!s.expanded;draw(s);return;}
    if(go==='journal'||go==='repairs'){
      const d=areas.find(x=>has(go+'.use',x));
      if(d)return window.stopflowJournal?.open(d,go,go==='journal'?'unread':'active');
      return;
    }
    if(go==='delivery'||go==='tasks'){
      const dep=btn.dataset.dep;
      if(!areas.includes(dep)||!has(go==='delivery'?'inventory.use':'checklists.run',dep))return;
      nav().runtime.currentZone=dep;
      if(go==='delivery')return window.stopflowReceipts?.open(dep);
      window.SF54.state.checklistRoute='checklist-resume';
      return nav().runDepartmentCard(dep,{action:'checklists'});
    }
    if(go==='relation')return window.stopflowRelation?.open();
    if(go==='teo')return window.stopflowTeo?.open();
    if(go==='temperatures'&&s.temp&&readings())return window.stopflow070TemperatureV3?.open();
    if(go==='midi'||go==='soir'){
      s.period=go;selected={day:s.day,user:s.user,period:go};draw(s);return;
    }
    if(!s.view || !s.data || s.day!==M.today() || s.est!==context()?.establishmentId)return renew();
    const v=s.data[s.period];
    if(go==='new'&&(!s.manage||v.closed))return;
    const booking=go==='arrival'?v.arrivals[Number(btn.dataset.row)]?.id:go==='pending'?v.firstPending:null;
    await window.stopflowService.openFromHome({actor:s.user,est:s.est,day:s.day,period:s.period,
      target:booking?'booking':go,booking});
  }

  function dispose() {
    clearTimeout(timer);
    state?.controller.abort();state=null;
    document.body.classList.remove('sf131-on');
    document.querySelector('#sf70Home .sf131-board')?.remove();
  }
  function renew(){
    if(!shown())return;
    if(state){state.controller.abort();state=null;}
    window.stopflowHarmony?.refresh();
  }
  async function fetchToday(s) {
    const {signal}=s.controller;
    const live=()=>state===s&&!signal.aborted&&actor()===s.user&&shown();
    const rpc=async(name,args={})=>{
      const query=supabaseClient.rpc(name,args);
      const {data,error}=await (query.abortSignal?query.abortSignal(signal):query);
      if(error||!live())throw Error('UNAVAILABLE');
      return data;
    };
    if(s.offline){s.loading=false;draw(s);return;}
    if(s.follow){
      s.pending=true;
      void rpc('pilot_service_priorities').then(data=>{
        if(!live())return;
        if(!data||data.day!==s.day)throw Error('OUTDATED');
        s.priorities=data;
        if(s.temp&&Number.isInteger(data.temperatures)&&data.temperatures>=0)s.temperatures=data.temperatures;
      }).catch(()=>{if(live())s.partial=true;})
        .finally(()=>{if(live()){s.pending=false;draw(s);}});
    }
    if(!s.est)return;
    if(s.journal&&s.director)loadCalls(s);
    try{
      const access=await rpc('reservations_booking_context',{p_establishment_id:s.est});
      if(!live() || access?.can_view!==true || access.timezone!=='Europe/Brussels')return;
      const args={p_est:s.est,p_day:s.day};
      const [rows,plan,flags]=await Promise.all([rpc('reservations_service_day',args),
        rpc('reservations_read',{p_establishment_id:s.est}),rpc('reservations_service_state',args)]);
      if(!live())return;
      s.data=model.project(s.day,rows,plan,flags);
      s.view=true;s.manage=access.can_manage===true;
    } catch { if(live())s.failed=true; }
    finally { if(live()){s.loading=false;draw(s);} }
  }
  function sync(p,bar) {
    const user=actor(),home=shown();
    if(!user||!home||p!==home||!nav()?.runtime.loaded||!bar.querySelector('[data-pilot-tools]')){
      if(state||document.body.classList.contains('sf131-on'))dispose();
      if(!user)selected=null;
      return;
    }
    const ctx=context(),est=ctx?.actor===user && window.stopflowReservations?.canOpen()?ctx.establishmentId:'';
    const now=time(),day=now.slice(0,10),director=management(),temp=readings();
    const teo=Boolean(home.querySelector('[data-sf70-card="assistant-telephone"]'));
    const offline=navigator.onLine===false;
    const grants=scope();
    const follow=temp||grants.some(g=>!g.endsWith('.manage'));
    const key=JSON.stringify([user,est,day,director,temp,offline,grants]);
    const entering=!document.body.classList.contains('sf131-on');
    document.body.classList.add('sf131-on');
    if(entering)home.scrollTop=0;
    if(state?.key===key){
      state.teo=teo;
      if(state.journal!==journal()){
        state.journal=journal();state.calls=null;
        if(state.journal&&state.director)loadCalls(state);
      }
      draw(state);return;
    }
    state?.controller.abort();clearTimeout(timer);
    const period=selected?.day===day&&selected.user===user?selected.period:M.period(now);
    state={user,est,day,director,period,key,offline,temp,teo,follow,journal:journal(),loading:!!est,
      controller:new AbortController()};
    draw(state);
    // Refresh on return to the home page and at most once per 2 min while visible.
    timer=setTimeout(()=>{if(!document.hidden)renew();},120000);
    void fetchToday(state);
  }
  function loadCalls(s) {
    if(s.offline||!s.est)return;
    void window.stopflowTeo.summary(s.controller.signal).then(data=>{
      if(state===s&&journal()){s.calls=data;draw(s);}
    }).catch(()=>{});
  }
  window.stopflowServiceHome=Object.freeze({sync,icon,logo,iconFor:(id,quick)=>quick?quickIcons[id]||'modules':modules[id]?.[0]||'modules'});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)renew()});
  window.addEventListener('pagehide',()=>{selected=null;dispose()});
  window.addEventListener('pageshow',e=>{if(e.persisted&&!state)renew();});
  window.addEventListener('offline',renew);
  window.addEventListener('online',renew);
  window.stopflowHarmony?.refresh();
})();
