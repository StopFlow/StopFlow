/* Dictée facultative de la préparation. Seul le texte relu rejoint le brouillon. */
(function(root){
 'use strict';
 const engine=()=>root.SpeechRecognition||root.webkitSpeechRecognition;
 let active=null;
 const available=()=>!!engine()&&!!root.HTMLDialogElement?.prototype.showModal;
 const control=()=>available()
   ?`<div class="r-tools"><button type="button" data-rec="dictate"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3M8 22h8"/></svg>Dicter la préparation</button></div>`
   :'<small>Pour dicter, utilisez le micro de votre clavier si disponible. Vous pouvez aussi écrire ci-dessous.</small>';
 function teardown(){active?.close();}
 function open(field,allowed){
   if(active||!available()||!allowed()||!field)return;
   const box=document.createElement('dialog');
   box.className='sf141-voice';box.setAttribute('aria-labelledby','sf141VoiceTitle');
   box.innerHTML=`<h3 id="sf141VoiceTitle">Dicter la préparation</h3>
    <p>Dictez une étape à la fois, puis relisez les quantités, durées et températures.</p>
    <small>Le navigateur peut transmettre le son à son service de reconnaissance vocale. StopFlow ne conserve aucun son. Évitez les informations personnelles.</small>
    <div class="r-tools"><button type="button" data-mic="record" class="primary">Démarrer la dictée</button><button type="button" data-mic="stop" hidden>Arrêter le micro</button></div>
    <p role="status" aria-live="polite">Micro éteint</p>
    <label>Texte à relire<textarea rows="5" spellcheck="true" placeholder="La transcription apparaîtra ici."></textarea></label>
    <small>« Ajouter » conserve le texte déjà écrit dans la préparation. Il faudra encore enregistrer la recette.</small>
    <div class="r-tools"><button type="button" data-mic="cancel">Annuler</button><button type="button" data-mic="append" class="primary" disabled>Ajouter à la préparation</button></div>`;
   field.closest('#sf137Recipes').append(box);
   const get=k=>box.querySelector('[data-mic="'+k+'"]');
   const text=box.querySelector('textarea'),status=box.querySelector('[role=status]');
   let mic=null,limit,grace,prior='',finals='',partial='';
   const valid=()=>active?.box===box&&field.isConnected&&allowed();
   const combined=()=>[field.value,text.value.trim()].filter(Boolean).join('\n');
   function state(msg){
     if(msg)status.textContent=msg;
     text.readOnly=!!mic;
     get('record').hidden=!!mic;get('stop').hidden=!mic;
     get('record').textContent=text.value.trim()?'Dicter la suite':'Démarrer la dictée';
     get('append').disabled=!!mic||!text.value.trim()||combined().length>field.maxLength;
     if(!mic&&combined().length>field.maxLength)status.textContent='Préparation trop longue. Raccourcissez le texte avant de l’ajouter.';
   }
   function release(){
     clearTimeout(limit);clearTimeout(grace);
     const old=mic;mic=null;
     if(old){
       old.onresult=old.onend=old.onerror=old.onstart=null;
       try{old.abort();}catch{}
     }
   }
   function close(){
     release();active=null;
     if(box.open)box.close();box.remove();
   }
   function finish(reason){
     release();
     if(!valid())return close();
     state(reason||(partial?'Vérifiez la fin de la transcription provisoire.':finals?'Micro éteint. Relisez le texte.':'Aucune parole reconnue. Vous pouvez réessayer.'));
   }
   function stop(){
     if(!mic||get('stop').disabled)return;
     get('stop').disabled=true;status.textContent='Arrêt du micro…';
     grace=setTimeout(()=>finish('Dictée interrompue. Vérifiez le texte.'),4000);
     try{mic.stop();}catch{finish();}
   }
   get('record').onclick=()=>{
     if(mic||!valid())return;
     prior=text.value.trimEnd();finals='';partial='';
     try{
       const Voice=engine(),source=mic=new Voice();
       source.lang='fr-BE';source.continuous=true;source.interimResults=true;source.maxAlternatives=1;
       source.onstart=()=>{if(source===mic)state('Micro actif · Parlez maintenant');};
       source.onresult=e=>{
         if(source!==mic)return;
         if(!valid())return close();
         const parts=[],pending=[];
         for(let i=0;i<e.results.length;i++){
           const result=e.results[i];(result.isFinal?parts:pending).push(result[0].transcript.trim());
         }
         finals=parts.join(' ');partial=pending.join(' ');
         text.value=[prior,[finals,partial].filter(Boolean).join(' ')].filter(Boolean).join('\n');
       };
       source.onerror=e=>{
         if(source===mic)finish(({'not-allowed':'Accès au micro refusé.','service-not-allowed':'Reconnaissance vocale désactivée.',
           'no-speech':'Aucune parole détectée.','audio-capture':'Micro indisponible.','network':'Service vocal indisponible.',
           'language-not-supported':'Français de Belgique indisponible.'}[e.error]||'Dictée interrompue.')+' Vous pouvez écrire ou utiliser le micro du clavier.');
       };
       source.onend=()=>{if(source===mic)finish();};
       get('stop').disabled=false;state('En attente du micro…');
       limit=setTimeout(stop,120000);source.start();
     }catch{finish('Micro indisponible. Vous pouvez utiliser le micro du clavier ou écrire.');}
   };
   get('stop').onclick=stop;
   get('cancel').onclick=close;
   text.oninput=()=>state('Micro éteint · Texte en relecture');
   get('append').onclick=()=>{
     if(!valid())return close();
     if(mic||!text.value.trim()||combined().length>field.maxLength)return;
     field.value=combined();close();
     field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();
     field.setSelectionRange(field.value.length,field.value.length);
   };
   box.oncancel=e=>{e.preventDefault();close();};
   active={box,close,pause:()=>{if(mic)finish('Micro arrêté en quittant l’écran. Vérifiez le texte.');}};
   try{box.showModal();}catch{close();}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)active?.pause();});
 root.addEventListener('pagehide',teardown);
 root.stopflowDictation=Object.freeze({control,open,teardown,pending:()=>!!active});
})(window);
