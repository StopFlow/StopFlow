/* Réservations · Fiches clients. Les résultats restent dans la vue ouverte. */
(function(root){
  'use strict';
  const labels={asc:'Nom · A → Z',desc:'Nom · Z → A',newest:'Inscription · Récentes',oldest:'Inscription · Anciennes'};
  const choices={asc:'Nom de A à Z',desc:'Nom de Z à A',newest:'Inscriptions les plus récentes',oldest:'Inscriptions les plus anciennes'};
  const html=s=>String(s??'').replace(/[<>"'&]/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
  const date=d=>d?d.slice(0,10).split('-').reverse().join('/'):'inconnue';
  const localPhone=p=>String(p||'').replace(/^\+32(\d{3})(\d\d)(\d\d)(\d\d)$/,'0$1 $2 $3 $4');
  const valid=d=>typeof d==='string' && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
  const zone=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Brussels'});
  const day=t=>t&&Number.isFinite(Date.parse(t))?zone.format(new Date(t)):'';
  const registered=t=>day(t)?'Inscription le '+date(day(t)):'Date d’inscription inconnue';
  function anniversary(d){
    if(!valid(d))return '';
    const [y,m,n]=d.split('-').map(Number);
    return new Date(Date.UTC(y+3,m-1,Math.min(n,new Date(Date.UTC(y+3,m,0)).getUTCDate()))).toISOString().slice(0,10);
  }
  function retention(history,today=zone.format(new Date())){
    let last='',future='',here=false,review=!valid(today);
    for(const b of history){
      if(b.status==='cancelled'||b.presence_state==='no_show')continue;
      const d=day(b.starts_at),at=day(b.arrived_at);
      if(!d||b.status!=='confirmed'){review=true;continue;}
      if(b.presence_state==='expected'){
        if(d<today)review=true;
        else if(!future||d<future)future=d;
      }else if(['arrived','departed'].includes(b.presence_state)){
        if(b.presence_state==='arrived')here=true;
        if(!at||at>today||at!==d)review=true;
        else if(at>last)last=at;
      }else review=true;
    }
    const due=anniversary(last);
    return {last,due,info:here?'Service en cours · fiche protégée.':future?'Réservation le '+date(future)+' · fiche protégée.':
      review||!due?'Historique à vérifier pour calculer l’échéance.':due<=today?'Échéance atteinte · fiche à vérifier.':'Échéance indicative le '+date(due)+'.'};
  }
  function parameters(c,name,email,est){
    return {p_est:est,p_id:c.id,p_expected:{name:c.name,phone:c.phone,email:c.email??null},p_name:name.trim(),p_email:email.trim()||null};
  }
  function message(err){
    if(err?.code==='42501')return 'Accès aux fiches clients indisponible pour ce compte.';
    if(err?.code==='40001')return 'Cette fiche a changé. Fermez puis rouvrez-la avant de corriger.';
    if(['22023','23514'].includes(err?.code))return 'Vérifiez le nom et l’adresse e-mail.';
    return 'Enregistrement non confirmé. Relisez la fiche avant de réessayer.';
  }
  const glyphs={
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    filter:'<path d="M3 7h3m6 0h9M3 17h9m6 0h3"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
    phone:'<path d="M5 3h4l2 5-3 2q2 4 6 6l2-3 5 2v4q0 3-5 2C8 19 5 15 3 8Q2 3 5 3Z"/>',
    mail:'<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>',
    pen:'<path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4"/>'};
  const icon=k=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[k]}</svg>`;
  function modal(host,title,body){
    const d=document.createElement('dialog');
    d.className='sf123-pop';d.setAttribute('aria-label',title);
    d.innerHTML=`<div class="sf123-line"><h3>${html(title)}</h3><button type="button" class="sf123-x" aria-label="Fermer">×</button></div>${body}`;
    host.appendChild(d);d.querySelector('.sf123-x').onclick=()=>d.close();
    d.onclose=()=>d.remove();d.showModal();return d;
  }
  function edit(host,c,io,after){
    if(!io.manage()||!io.current())return;
    const d=modal(host,'Modifier la fiche',`<p>${html(localPhone(c.phone))} · Les anciennes réservations gardent leur nom.</p>
     <form autocomplete="off"><label>Nom et prénom<input name="clientName" required maxlength="120" value="${html(c.name)}"></label>
     <label>E-mail facultatif<input name="clientMail" type="email" maxlength="254" value="${html(c.email)}"></label>
     <p>Vérifiez aussi l’e-mail avec le client.</p><p role="alert"></p>
     <button class="sf123-primary" type="submit">Enregistrer la correction</button></form>`);
    const form=d.querySelector('form'),alert=form.querySelector('[role=alert]');
    let saving=false;
    d.oncancel=e=>{if(saving)e.preventDefault()};
    form.onsubmit=async e=>{
      e.stopPropagation();e.preventDefault();
      if(saving||!io.current()||!io.manage())return;
      const data=new FormData(form),args=parameters(c,data.get('clientName'),data.get('clientMail'),io.est);
      if(!args.p_name){alert.textContent='Précisez le nom.';return;}
      saving=true;alert.textContent='Enregistrement…';
      d.querySelectorAll('button,input').forEach(x=>x.disabled=true);
      try{
        const saved=await io.rpc('reservations_correct_client',args);
        if(!io.current()||!d.isConnected)return;
        if(saved?.id!==c.id||saved.phone!==c.phone||saved.name!==args.p_name||saved.email!==args.p_email)throw Error();
        d.close();after(saved);
      }catch(err){
        if(!d.isConnected)return;
        saving=false;alert.textContent=message(err);
        d.querySelectorAll('button,input').forEach(x=>x.disabled=false);
      }
    };
  }
  function start(container,io){
    const $=s=>container.querySelector(s);
    const alive=()=>container.isConnected&&io.current();
    let sort='asc',page=0,total=0,items=[],selected='',seq=0,detailSeq=0,timer;
    container.innerHTML=`<div class="sf123-grid"><section class="sf123-panel sf123-directory" aria-label="Répertoire">
     <div class="sf123-line sf123-bar"><label>${icon('search')}<input type="search" aria-label="Chercher par téléphone, nom ou prénom" placeholder="Tél. / Nom" maxlength="120" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
     <button type="button" class="sf123-filter" aria-haspopup="dialog">${icon('filter')}Filtrer</button></div>
     <div class="sf123-line sf123-meta"><span role="status"></span><span class="sf123-by"></span></div>
     <div class="sf123-list"></div><div class="sf123-pages"></div></section>
     <section class="sf123-panel sf123-details" aria-label="Fiche sélectionnée"><button type="button" class="sf123-back">‹ Retour à la liste</button>
     <div class="sf123-profile"></div></section></div>`;
    const input=$('input'),list=$('.sf123-list'),pages=$('.sf123-pages'),count=$('[role=status]'),box=$('.sf123-profile');
    const active=()=>alive()&&selected;
    const prompt=msg=>`<p class="sf123-message">${html(msg)}</p>`;
    const back=()=>container.classList.remove('sf123-open');
    function denied(err){
      ++seq;++detailSeq;clearTimeout(timer);selected='';items=[];back();
      container.innerHTML=prompt(message(err));
    }
    $('.sf123-back').onclick=back;
    function profile(c,h,notice=''){
      const state=retention(h);
      const visits=h.map(b=>{
        const status=b.status==='cancelled'?'Annulée':({expected:day(b.starts_at)<zone.format(new Date())?'Présence inconnue':'À venir',arrived:'En salle',departed:'Honorée',no_show:'Absent'})[b.presence_state]||'À vérifier';
        const tables=io.tables(b);
        return `<li><div><strong>${html(date(day(b.starts_at)))} · ${html(io.interval(b))}</strong><small>${html(b.covers)} couvert${b.covers===1?'':'s'}${tables?' · '+html(tables):''}</small>${b.contact_name&&b.contact_name!==c.name?'<small>Réservation au nom de '+html(b.contact_name)+'</small>':''}</div><span>${html(status)}</span></li>`;
      }).join('');
      box.innerHTML=`${notice?'<p role="status" class="sf123-success">'+html(notice)+'</p>':''}
       <div class="sf123-line sf123-person"><div><h3>${html(c.name)}</h3><small>${registered(c.created_at)}</small></div>${io.manage()?'<button type="button" class="sf123-edit">'+icon('pen')+'Modifier</button>':''}</div>
       <p>${icon('phone')}${html(localPhone(c.phone))}</p><p>${icon('mail')}${html(c.email||'E-mail non renseigné')}</p>
       ${io.manage()?'<button type="button" class="sf123-reserve">Réserver pour ce client</button>':''}
       <section class="sf123-rules"><div class="sf123-line"><button type="button" disabled>${icon('lock')}RGPD · 3 ans</button>
       <button class="sf123-help" type="button" aria-label="Règles de conservation" aria-haspopup="dialog">?</button></div>
       ${state.last?'<p>Dernière visite confirmée le '+date(state.last)+'</p>':''}<p>${html(state.info)}</p></section>
       <h4>Réservations (${h.length})</h4>${visits?'<ul>'+visits+'</ul>':prompt('Aucune réservation enregistrée.')}`;
      $('.sf123-help').onclick=()=>modal(container,'Conservation des fiches',`<p><b>Règle interne de L’Union</b></p><p>Le délai de trois ans repart à chaque visite honorée et enregistrée. Une simple correction, une annulation ou une absence ne le prolonge pas.</p><p>Une réservation à venir ou un service en cours protège la fiche. Une date incertaine demande une vérification.</p><p>La date d’inscription sert uniquement au tri. Aucune suppression automatique n’est activée.</p>`);
      if(io.manage()){
        $('.sf123-reserve').onclick=()=>{if(active()===c.id)io.reserve(c)};
        $('.sf123-edit').onclick=()=>edit(container,c,io,saved=>{
          if(active()!==c.id)return;
          profile(saved,h,'Fiche mise à jour.');
          void load(true);
        });
      }
    }
    async function show(c,explicit){
      const token=++detailSeq;selected=c.id;
      if(explicit)container.classList.add('sf123-open');
      list.querySelectorAll('[data-client-id]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.clientId===selected)));
      box.innerHTML=prompt('Ouverture de la fiche…');
      try{
        const res=await io.rpc('reservations_service_clients',{p_est:io.est,p_phone:c.phone});
        if(active()!==c.id||token!==detailSeq)return;
        if(res?.client?.id!==c.id||res.client.phone!==c.phone||!Array.isArray(res.history))throw Error();
        profile(res.client,res.history);
      }catch(err){
        if(active()!==c.id||token!==detailSeq)return;
        if(err?.code==='42501'){denied(err);return;}
        box.innerHTML=prompt('Fiche indisponible.')+'<button type="button">Réessayer</button>';
        box.querySelector('button').onclick=()=>show(c,explicit);
      }
    }
    function fill(){
      count.textContent=total+(total===1?' client':' clients');
      $('.sf123-by').textContent=labels[sort];
      list.innerHTML=items.map((c,i)=>{
        const initials=c.name.trim().split(/\s+/).slice(0,2).map(p=>p.charAt(0)).join('').toUpperCase();
        return `<button type="button" data-client-id="${html(c.id)}" aria-pressed="${c.id===selected}">
         <span class="sf123-avatar shade${i%4}" aria-hidden="true">${html(initials)}</span><span><b>${html(c.name)}</b><small>${html(localPhone(c.phone))}</small>${['newest','oldest'].includes(sort)?'<small>'+registered(c.created_at)+'</small>':''}</span><span aria-hidden="true">›</span></button>`;
      }).join('')||prompt(input.value?'Aucune fiche trouvée.':'Aucune fiche enregistrée.');
      if(!items.length&&input.value){
        list.insertAdjacentHTML('beforeend','<button type="button" class="sf123-clear">Effacer la recherche</button>');
        $('.sf123-clear').onclick=()=>{input.value='';input.oninput();input.focus()};
      }
      pages.innerHTML=total>50?`<button type="button" data-step="-1" ${page?'':'disabled'}>‹ Précédent</button><span>${page+1} / ${Math.ceil(total/50)}</span><button type="button" data-step="1" ${50*(page+1)<total?'':'disabled'}>Suivant ›</button>`:'';
      list.scrollTop=0;
    }
    async function load(keep=false){
      const ticket=++seq;clearTimeout(timer);
      if(!keep){++detailSeq;selected='';box.innerHTML='';back();}
      count.textContent='Recherche…';$('.sf123-by').textContent=labels[sort];list.innerHTML='';pages.innerHTML='';
      try{
        const res=await io.rpc('reservations_client_directory',{p_est:io.est,p_query:input.value.trim(),p_sort:sort,p_offset:page*50});
        if(!alive()||ticket!==seq)return;
        if(!Number.isSafeInteger(res?.total)||res.total<0||!Array.isArray(res.items)||res.items.length>50)throw Error();
        if(page&&!res.items.length){page=0;return load(keep);}
        total=res.total;items=res.items;fill();
        if(!keep&&items.length&&!window.matchMedia('(max-width:740px)').matches)void show(items[0],false);
        if(!keep&&!items.length)box.innerHTML=prompt('Les détails du client apparaîtront ici.');
      }catch(err){
        if(!alive()||ticket!==seq)return;
        if(err?.code==='42501'){denied(err);return;}
        if(['PGRST202','42883'].includes(err?.code)){io.legacy(container);return;}
        const reason=err?.code==='57014'?'La liste a mis trop de temps à charger.':
          window.navigator?.onLine===false?'Appareil hors ligne. Reconnectez-vous à Internet.':
          'Impossible de charger la liste pour le moment.';
        count.textContent='';list.innerHTML=prompt(reason)+
          '<button type="button" class="sf123-retry">Réessayer</button>';
        $('.sf123-retry').onclick=()=>load();
      }
    }
    list.onclick=e=>{
      const id=e.target.closest('[data-client-id]')?.dataset.clientId;
      const c=items.find(r=>r.id===id);if(c&&alive())void show(c,true);
    };
    pages.onclick=e=>{const b=e.target.closest('[data-step]');if(!b||b.disabled)return;page+=Number(b.dataset.step);void load()};
    input.oninput=()=>{
      ++seq;++detailSeq;selected='';page=0;clearTimeout(timer);
      list.innerHTML='';pages.innerHTML='';box.innerHTML='';count.textContent='Recherche…';
      timer=setTimeout(()=>{if(alive())void load()},220);
    };
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void load()}};
    $('.sf123-filter').onclick=()=>{
      const d=modal(container,'Filtrer les fiches',Object.entries(choices).map(([v,label])=>`<button type="button" data-order="${v}" aria-pressed="${v===sort}">${label}${v===sort?' ✓':''}</button>`).join('')+'<p>Les inscriptions sans date figurent à la fin du tri par date.</p>');
      d.querySelectorAll('[data-order]').forEach(b=>b.onclick=()=>{sort=b.dataset.order;page=0;d.close();void load()});
    };
    void load();
  }
  const api={start,edit,retention,anniversary,parameters,registered,day,localPhone};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.stopflowDirectory=api;
})(globalThis);
