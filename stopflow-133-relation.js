/* StopFlow · Relation client. Dossiers manuels et consultation Facebook à la demande. */
(() => {
 'use strict';
 const env=()=>window.stopflowEnvironment;
 const actor=()=>env()?.environment==='development' && env().supabaseUrl==='https://mmrdpyhoawwoplbzqwag.supabase.co'
  && typeof session!=='undefined' && session?.authMode==='supabase' ? session.id : null;
 const current=async id=>{if(!id||actor()!==id)throw Error('SESSION');
  const {data}=await supabaseClient.auth.getSession();
  if(data?.session?.user?.id!==id||actor()!==id)throw Error('SESSION')};
 let latest, flight, active, lastRead=0; // Seule l’heure de la dernière lecture survit à la fermeture du module.
 const summary=()=>actor() && latest?.user===actor() && latest.summary?.access?latest.summary:null;
 function change(id,value){
  if(actor()!==id)return;
  const before=JSON.stringify(summary());latest={user:id,summary:value,at:Date.now()};
  if(!value?.access&&active)active.stop();
  if(JSON.stringify(summary())!==before)window.stopflowHarmony?.refresh();
 }
 function check(force=false){
  const id=actor();if(!id){latest=null;return}
  if(flight?.id===id||(!force&&latest?.user===id&&Date.now()-latest.at<45000))return;
  const token=flight={id};
  void (async()=>{
   try{
    await current(id);
    const {data,error}=await supabaseClient.from('pilot_relation_home').select('summary').limit(1);
    if(flight===token)change(id,error?null:data?.[0]?.summary);
   }catch{if(flight===token)change(id,null)}
   finally{if(flight===token)flight=null}
  })();
 }
 const relationStyle='stopflow-133-relation.css?v=20261231-rc24';
 let warmed=false;
 function warmStyles(){
  if(warmed||!document.head)return;
  warmed=true;
  const link=document.createElement('link');
  link.rel='preload';link.as='style';link.href=relationStyle;
  const light=document.createElement('style');
  light.textContent='#sfRelation::backdrop{background:#f4f7fc!important;transition:none!important;animation:none!important}#sfRelation[open]{color-scheme:light;animation:none!important;transition:none!important;opacity:1!important;filter:none!important}';
  document.head.append(light,link);
 }
 function decorate(home){
  check();
  const grid=home.querySelector('.sf70-card-grid');if(!grid)return;
  let el=grid.querySelector('[data-sf70-card="relation"]');
  const s=summary();if(!s){el?.remove();return}warmStyles();
  if(!el){
   el=document.createElement('button');el.type='button';el.className='sf70-action-card sf70-tone-blue';
   el.dataset.sf70Card='relation';
   el.innerHTML='<span class="sf70-card-icon"></span><span class="sf70-card-title">Relation client</span><span class="sf70-card-description"></span><span class="sf70-card-meta"><span></span><span class="sf70-card-arrow"></span></span>';
   el.onclick=()=>open();grid.append(el);
  }
  const sub=el.querySelector('.sf70-card-description'),t=Number(s.pending)>0?Number(s.pending)+' à traiter · Messages et avis':'Messages, avis et suivi';
  if(sub.textContent!==t)sub.textContent=t;
 }
 const channels={direct:'En direct',google:'Google',facebook:'Facebook',messenger:'Messenger',whatsapp:'WhatsApp',instagram:'Instagram',tripadvisor:'Tripadvisor',outlook:'Outlook'};
 const kinds={booking:'Réservation',question:'Demande simple',review:'Avis',comment:'Commentaire public',complaint:'Réclamation',praise:'Compliment'};
 const themes={welcome:'Qualité de l’accueil',staff:'Amabilité du personnel',wait:'Temps d’attente',food:'Qualité de la cuisine',heat:'Température des plats et boissons',portion:'Quantité dans les assiettes',value:'Rapport qualité-prix',clean:'Propreté',service:'Organisation du service',order:'Erreur de commande',booking:'Réservation et placement',other:'Autres remarques'};
 const opinions={positive:'Positif',mixed:'Mitigé',negative:'Négatif'};
 const stages={draft:'Brouillon',review:'À valider',approved:'Validé · non envoyé'};
 const states={open:'À traiter',waiting:'Attente client',closed:'Clôturé'};
 const rights={access:'Accès à Relation client',booking:'Consulter les demandes de réservation',reply:'Répondre aux demandes simples et aux réservations',complaints:'Consulter et traiter les réclamations',reviews:'Préparer les réponses aux avis',publish:'Publier les réponses publiques',gift:'Accorder un geste commercial',stats:'Consulter les statistiques sensibles',cost:'Consulter les coûts',instructions:'Modifier les consignes IA',connections:'Administrer les connexions'};
 const labels={view:'Consultation',create:'Ouverture de dossier',grant:'Autorisations modifiées',config:'Réglages modifiés',draft:'Brouillon modifié',submit:'Demande de validation',approve:'Réponse validée',record:'Envoi externe déclaré',in:'Retour client',note:'Note interne',gift:'Geste consigné',praise:'Compliment',assign:'Suivi modifié',task:'Tâche ajoutée',done:'Mesure consignée',flag:'Passage en réclamation',request:'Demande de table préparée',link:'Lien client vérifié',unlink:'Lien retiré',wait:'Attente client',reopen:'Réouverture',close:'Clôture'};
 const limits={google:'Fiche vérifiée et accès professionnel requis. Avis et réponses après autorisation.',facebook:'Droits distincts pour les commentaires et les recommandations de la Page.',messenger:'Autoriser la Page et contrôler le délai de réponse pour chaque échange.',whatsapp:'Compte Business. Vérifier la période de réponse, les modèles autorisés, le consentement et les tarifs.',instagram:'Compte professionnel et autorisations de messagerie requis.',tripadvisor:'Réponse sur le site. Connexion directe à vérifier avec le partenaire.',outlook:'Boîte clientèle à définir. Séparer lecture et envoi.'};
 const sites={google:'https://business.google.com/',facebook:'https://business.facebook.com/',messenger:'https://business.facebook.com/latest/inbox/',instagram:'https://www.instagram.com/direct/inbox/',whatsapp:'https://web.whatsapp.com/',tripadvisor:'https://www.tripadvisor.com/Owners',outlook:'https://outlook.office.com/mail/'};
 const E=v=>String(v??'').replace(/[<>"'&]/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
 const logo='<svg aria-hidden="true" width="36" height="36" viewBox="0 0 40 40"><path fill="#184FDB" d="M37 5H14a10.5 10.5 0 0 0 0 21h7.5l4.8-7.5H14a3 3 0 0 1 0-6h18.2Z"/><path fill="#2087EC" d="M3 35h23a10.5 10.5 0 0 0 0-21h-7.5l-4.8 7.5H26a3 3 0 0 1 0 6H7.8Z"/></svg>';
 /* ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
 */
 // Channel marks from Simple Icons (CC0), for identification only.
 const icons={"alarm-clock": " <circle cx=\"12\" cy=\"13\" r=\"8\" /> <path d=\"M12 9v4l2 2\" /> <path d=\"M5 3 2 6\" /> <path d=\"m22 6-3-3\" /> <path d=\"M6.38 18.7 4 21\" /> <path d=\"M17.64 18.67 20 21\" /> ", "arrow-left": " <path d=\"m12 19-7-7 7-7\" /> <path d=\"M19 12H5\" /> ", "arrow-right": " <path d=\"M5 12h14\" /> <path d=\"m12 5 7 7-7 7\" /> ", "calendar-days": " <path d=\"M8 2v3\" /> <path d=\"M16 2v3\" /> <rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\" /> <path d=\"M3 9h18\" /> <path d=\"M8 13h.01\" /> <path d=\"M12 13h.01\" /> <path d=\"M16 13h.01\" /> <path d=\"M8 17h.01\" /> <path d=\"M12 17h.01\" /> <path d=\"M16 17h.01\" /> ", "calendar-plus": " <path d=\"M16 18h6\" /> <path d=\"M16 2v3\" /> <path d=\"M19 15v6\" /> <path d=\"M21 11.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8.3\" /> <path d=\"M3 9h18\" /> <path d=\"M8 2v3\" /> ", "cap": " <path d=\"M11.04 4.017a12 12 0 0 0-2.631 11.101\" /> <path d=\"M5 16c3.298 0 6-3 10-3a8 8 0 0 1 6.81 3.799 1.33 1.33 0 0 1 .19.701.5.5 0 0 1-.5.5c-.732.001-2.04-1.004-3.5-1-3.005.008-5.197 2.982-8 3-2.761 0-5-1.79-5-4-1.5 0-2.543-.664-2.713-1.3A8.5 8.5 0 1 1 19 12.5a8.6 8.6 0 0 1-.131 1.496\" /> ", "chart-no-axes-combined": " <path d=\"M12 16v5\" /> <path d=\"M16 14.639V21\" /> <path d=\"M20 10.656V21\" /> <path d=\"m22 3-8.646 8.646a.5.5 0 0 1-.708 0L9.354 8.354a.5.5 0 0 0-.707 0L2 15\" /> <path d=\"M4 18.463V21\" /> <path d=\"M8 14.656V21\" /> ", "check": " <path d=\"M20 6 9 17l-5-5\" /> ", "chevron-right": " <path d=\"m9 18 6-6-6-6\" /> ", "circle-check": " <circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"m16 9-5.5 5.5L8 12\" /> ", "clipboard-list": " <rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\" /> <path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\" /> <path d=\"M12 11h4\" /> <path d=\"M12 16h4\" /> <path d=\"M8 11h.01\" /> <path d=\"M8 16h.01\" /> ", "contact-round": " <path d=\"M16 2v2\" /> <path d=\"M17.915 21a6 6 0 1 0-12 0\" /> <path d=\"M8 2v2\" /> <circle cx=\"12\" cy=\"11\" r=\"4\" /> <rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\" /> ", "copy": " <rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\" /> <path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\" /> ", "download": " <path d=\"M12 15V3\" /> <path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\" /> <path d=\"m7 10 5 5 5-5\" /> ", "external-link": " <path d=\"M15 3h6v6\" /> <path d=\"M10 14 21 3\" /> <path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\" /> ", "eye": " <path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\" /> <circle cx=\"12\" cy=\"12\" r=\"3\" /> ", "file-pen-line": " <path d=\"M14.364 13.634a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506l4.013-4.009a1 1 0 0 0-3.004-3.004z\" /> <path d=\"M14.487 7.858A1 1 0 0 1 14 7V2\" /> <path d=\"M20 19.645V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l2.516 2.516\" /> <path d=\"M8 18h1\" /> ", "flag": " <path d=\"M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528\" /> ", "gift": " <path d=\"M12 7v14\" /> <path d=\"M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8\" /> <path d=\"M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5\" /> <rect x=\"3\" y=\"7\" width=\"18\" height=\"4\" rx=\"1\" /> ", "heart": " <path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\" /> ", "history": " <path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\" /> <path d=\"M3 3v5h5\" /> <path d=\"M12 7v5l4 2\" /> ", "hourglass": " <path d=\"M5 22h14\" /> <path d=\"M5 2h14\" /> <path d=\"M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22\" /> <path d=\"M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2\" /> ", "inbox": " <polyline points=\"22 12 16 12 14 15 10 15 8 12 2 12\" /> <path d=\"M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11\" /> ", "info": " <circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"M12 16v-4\" /> <path d=\"M12 8h.01\" /> ", "layout-dashboard": " <rect width=\"7\" height=\"9\" x=\"3\" y=\"3\" rx=\"1\" /> <rect width=\"7\" height=\"5\" x=\"14\" y=\"3\" rx=\"1\" /> <rect width=\"7\" height=\"9\" x=\"14\" y=\"12\" rx=\"1\" /> <rect width=\"7\" height=\"5\" x=\"3\" y=\"16\" rx=\"1\" /> ", "list-filter": " <path d=\"M2 5h20\" /> <path d=\"M6 12h12\" /> <path d=\"M9 19h6\" /> ", "list-plus": " <path d=\"M16 5H3\" /> <path d=\"M11 12H3\" /> <path d=\"M16 19H3\" /> <path d=\"M18 9v6\" /> <path d=\"M21 12h-6\" /> ", "lock-keyhole": " <circle cx=\"12\" cy=\"16\" r=\"1\" /> <rect x=\"3\" y=\"10\" width=\"18\" height=\"12\" rx=\"2\" /> <path d=\"M7 10V7a5 5 0 0 1 10 0v3\" /> ", "mail": " <path d=\"m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7\" /> <rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\" /> ", "messages-square": " <path d=\"M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z\" /> <path d=\"M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1\" /> ", "panel-right-open": " <rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" /> <path d=\"M15 3v18\" /> <path d=\"m10 15-3-3 3-3\" /> ", "person": " <path d=\"M12 8v6\" /> <path d=\"m15 21-.578-1.734A26.6 26.6 0 0 0 12 14a26.6 26.6 0 0 0-2.422 5.266L9 21\" /> <path d=\"M7 13s2.415-5 5-5 5 5 5 5\" /> <circle cx=\"12\" cy=\"4\" r=\"1\" fill=\"currentColor\" /> ", "plus": " <path d=\"M5 12h14\" /> <path d=\"M12 5v14\" /> ", "refresh-cw": " <path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\" /> <path d=\"M21 3v5h-5\" /> <path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\" /> <path d=\"M8 16H3v5\" /> ", "reply": " <path d=\"M20 18v-2a4 4 0 0 0-4-4H4\" /> <path d=\"m9 17-5-5 5-5\" /> ", "rotate-ccw": " <path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\" /> <path d=\"M3 3v5h5\" /> ", "save": " <path d=\"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z\" /> <path d=\"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7\" /> <path d=\"M7 3v4a1 1 0 0 0 1 1h7\" /> ", "search": " <path d=\"m21 21-4.34-4.34\" /> <circle cx=\"11\" cy=\"11\" r=\"8\" /> ", "settings-2": " <path d=\"M14 17H5\" /> <path d=\"M19 7h-9\" /> <circle cx=\"17\" cy=\"17\" r=\"3\" /> <circle cx=\"7\" cy=\"7\" r=\"3\" /> ", "sparkles": " <path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\" /> <path d=\"M20 2v4\" /> <path d=\"M22 4h-4\" /> <circle cx=\"4\" cy=\"20\" r=\"2\" /> ", "star": " <path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z\" /> ", "summary": " <path d=\"M15 4H7\" /> <path d=\"m18 16 3 3-3 3\" /> <path d=\"M3 4v13a2 2 0 0 0 2 2h16\" /> <path d=\"M7 14h7\" /> <path d=\"M7 9h12\" /> ", "unlink": " <path d=\"m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13\" /> <path d=\"m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11\" /> <path d=\"M17 20v2\" /> <path d=\"M2 7h2\" /> <path d=\"M20 17h2\" /> <path d=\"M7 2v2\" /> ", "user-round-check": " <path d=\"M2 21a8 8 0 0 1 13.292-6\" /> <circle cx=\"10\" cy=\"8\" r=\"5\" /> <path d=\"m16 19 2 2 4-4\" /> ", "user-round-search": " <circle cx=\"10\" cy=\"8\" r=\"5\" /> <path d=\"M2 21a8 8 0 0 1 10.434-7.62\" /> <circle cx=\"18\" cy=\"18\" r=\"3\" /> <path d=\"m22 22-1.9-1.9\" /> ", "brand-messenger": "<svg fill=\"currentColor\" aria-hidden=\"true\" role=\"img\" viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><title>Messenger</title><path d=\"M12 0C5.24 0 0 4.952 0 11.64c0 3.499 1.434 6.521 3.769 8.61a.96.96 0 0 1 .323.683l.065 2.135a.96.96 0 0 0 1.347.85l2.381-1.053a.96.96 0 0 1 .641-.046A13 13 0 0 0 12 23.28c6.76 0 12-4.952 12-11.64S18.76 0 12 0m6.806 7.44c.522-.03.971.567.63 1.094l-4.178 6.457a.707.707 0 0 1-.977.208l-3.87-2.504a.44.44 0 0 0-.49.007l-4.363 3.01c-.637.438-1.415-.317-.995-.966l4.179-6.457a.706.706 0 0 1 .977-.21l3.87 2.505c.15.097.344.094.491-.007l4.362-3.008a.7.7 0 0 1 .364-.13\"/></svg>", "brand-whatsapp": "<svg fill=\"currentColor\" aria-hidden=\"true\" role=\"img\" viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><title>WhatsApp</title><path d=\"M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z\"/></svg>", "brand-facebook": "<svg fill=\"currentColor\" aria-hidden=\"true\" role=\"img\" viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><title>Facebook</title><path d=\"M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z\"/></svg>", "brand-google": "<svg fill=\"currentColor\" aria-hidden=\"true\" role=\"img\" viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><title>Google</title><path d=\"M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z\"/></svg>", "brand-instagram": "<svg fill=\"currentColor\" aria-hidden=\"true\" role=\"img\" viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><title>Instagram</title><path d=\"M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077\"/></svg>", "brand-tripadvisor": "<svg fill=\"currentColor\" aria-hidden=\"true\" role=\"img\" viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><title>Tripadvisor</title><path d=\"M12.006 4.295c-2.67 0-5.338.784-7.645 2.353H0l1.963 2.135a5.997 5.997 0 0 0 4.04 10.43 5.976 5.976 0 0 0 4.075-1.6L12 19.705l1.922-2.09a5.972 5.972 0 0 0 4.072 1.598 6 6 0 0 0 6-5.998 5.982 5.982 0 0 0-1.957-4.432L24 6.648h-4.35a13.573 13.573 0 0 0-7.644-2.353zM12 6.255c1.531 0 3.063.303 4.504.903C13.943 8.138 12 10.43 12 13.1c0-2.671-1.942-4.962-4.504-5.942A11.72 11.72 0 0 1 12 6.256zM6.002 9.157a4.059 4.059 0 1 1 0 8.118 4.059 4.059 0 0 1 0-8.118zm11.992.002a4.057 4.057 0 1 1 .003 8.115 4.057 4.057 0 0 1-.003-8.115zm-11.992 1.93a2.128 2.128 0 0 0 0 4.256 2.128 2.128 0 0 0 0-4.256zm11.992 0a2.128 2.128 0 0 0 0 4.256 2.128 2.128 0 0 0 0-4.256z\"/></svg>"};
 Object.assign(icons,{
  integrate:'<rect x="3" y="3" width="7" height="7" rx="1.7"/><rect x="3" y="14" width="7" height="7" rx="1.7"/><rect x="14" y="14" width="7" height="7" rx="1.7"/><path d="M17.5 3v7M14 6.5h7"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  more:'<g fill="currentColor" stroke="none"><circle cx="4.5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19.5" cy="12" r="2"/></g>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  shield:'<path d="m12 3 8 3v6c0 4-4 8-8 9-4-1-8-5-8-9V6Z"/><path d="m9 12 2 2 4-4"/>',
  settings:'<path d="m9 4 1-2h4l1 2 2 1 2.5.1 2 3.5L20 11v2l1.5 2.4-2 3.5L17 19l-2 1-1 2h-4l-1-2-2-1-2.5-.1-2-3.5L4 13v-2L2.5 8.6l2-3.5L7 5Z"/><circle cx="12" cy="12" r="3.3"/>',
  comment:'<path d="M21 13a6 6 0 0 1-6 6H9l-5 3v-6a6 6 0 0 1-1-3V9a6 6 0 0 1 6-6h6a6 6 0 0 1 6 6Z"/>',
  chart:'<path d="M4 20V10m8 10V4m8 16v-7" stroke-width="2.4"/>',
 });
 icons['brand-x']='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.5 2h3.3l-7.3 8.3L23 22h-6.7l-5.2-6.9L5 22H1.7l7.8-8.9L1.3 2h6.9l4.7 6.2Zm-1.2 18h1.8L7.2 3.9H5.3Z"/></svg>';
 icons['brand-google']='<svg viewBox="0 0 24 24"><path fill="#4285F4" d="M23 12.3c0-.8-.1-1.5-.2-2.3H12v4.4h6.2a5.2 5.2 0 0 1-2.3 3.4v2.9h3.7c2.2-2 3.4-4.9 3.4-8.4Z"/><path fill="#34A853" d="M12 23.5c3.1 0 5.7-1 7.6-2.8l-3.7-2.9A7 7 0 0 1 5.5 14H1.7v3.1A11.5 11.5 0 0 0 12 23.5Z"/><path fill="#FBBC05" d="M5.5 14a7 7 0 0 1 0-4.1V6.8H1.7a11.5 11.5 0 0 0 0 10.3Z"/><path fill="#EA4335" d="M12 5a6.3 6.3 0 0 1 4.5 1.8L20 3.5A11.5 11.5 0 0 0 1.7 6.8l3.8 3.1C6.5 7 9 5 12 5Z"/></svg>';
 const ico=(k,n=18)=>k?`<svg class="icon i-${k}" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k]||''}</svg>`:'';
 const brand=(k,w=24)=>`<span aria-hidden="true" class="brandicon ${k}" style="--w:${w}px">${icons['brand-'+k]||ico('mail',w)}</span>`;
 const menu=(label,content)=>`<details class="menuwrap"><summary class="square" title="${E(label)}" aria-label="${E(label)}">${ico('more',21)}</summary><div class="menubox">${content}</div></details>`;
 const connDiagram=()=>`<div aria-hidden="true" class="diagram">
 <svg viewBox="0 0 286 114" fill="none"><path d="M45 31H94Q108 31 108 45V49Q108 57 118 57H165Q179 57 179 41V40Q179 24 195 24H240M51 88H87Q105 88 105 73Q105 57 121 57M160 57Q180 57 180 72Q180 88 198 88H221" stroke="#b6cbf7" stroke-width="1.6" stroke-dasharray="4.5 4.5"/>
 <g fill="#88aaff"><circle cx="80" cy="31" r="3"/><circle cx="193" cy="87" r="3"/><circle cx="217" cy="24" r="3"/><circle cx="101" cy="83" r="3"/></g></svg>
 <b class="di1">${ico('comment',21)}</b><b class="di2">${ico('heart',17)}</b><b class="di3">${ico('star',18)}</b><b class="di4">${ico('mail',20)}</b><b class="hub">${logo}</b></div>`;
 const badge=(s,c='blue')=>`<span class="tag ${c}">${E(s)}</span>`;
 const platform=k=>`<span aria-label="${E(channels[k])}" class="platform ${k}">${icons['brand-'+k]||ico(k==='outlook'?'mail':'messages-square',22)}</span>`;
 const btn=(act,txt,icon='',cls='',v='',disabled=false)=>`<button type="button" class="${cls}" aria-label="${E(txt)}" data-act="${act}" data-v="${E(v)}" ${disabled?'disabled':''}>${ico(icon)}${E(txt)}</button>`;
 const save=(t='Enregistrer',k='save')=>`<button type="submit" class="primary">${ico(k)}${E(t)}</button>`;
 const row=(s,extra='')=>`<div class="row ${extra}">${s}</div>`;
 const box=(s,extra='')=>`<section class="card ${extra}">${s}</section>`;
 const tip=(t,tone='')=>`<div class="hint ${tone}">${ico(tone==='orange'?'lock-keyhole':'info')}<span>${E(t)}</span></div>`;
 const title=(t,sub='')=>`<div class="grow"><h3>${E(t)}</h3>${sub?'<small>'+E(sub)+'</small>':''}</div>`;
 const input=(key,label,v='',type='text',extra='')=>`<label>${E(label)}<input name="${key}" type="${type}" value="${E(v)}" ${extra}></label>`;
 const area=(key,l,v='',r=4,len=4000,extra='')=>`<label>${E(l)}<textarea name="${key}" rows="${r}" maxlength="${len}" ${extra}>${E(v)}</textarea></label>`;
 const select=(key,l,map,v='',blank='',required=false)=>`<label>${E(l)}<select name="${key}" ${required?'required':''}>${blank?'<option value="">'+E(blank)+'</option>':''}${Object.entries(map).map(([id,t])=>`<option value="${E(id)}" ${v===id?'selected':''}>${E(t)}</option>`).join('')}</select></label>`;
 const checkBox=(name,t,on=false,disable=false)=>`<label class="tick"><input type="checkbox" name="${E(name)}" ${on?'checked':''} ${disable?'disabled':''}>${E(t)}</label>`;
 const form=(k,s,attrs='')=>`<form autocomplete="off" data-form="${k}" ${attrs}>${s}</form>`;
 // Un seul formateur par format, créé au premier usage du module.
 let dayFormat,timeFormat;
 const day=t=>(dayFormat??=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit'})).format(new Date(t));
 const time=t=>(timeFormat??=new Intl.DateTimeFormat('fr-BE',{timeZone:'Europe/Brussels',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})).format(new Date(t));
 const date=t=>t?day(t).split('-').reverse().join('/')+' · '+time(t):'—';
 const stamp=t=>t?day(t)+'T'+time(t):'';
 function brussels(s){
  if(!s)return null;
  let ms=Date.parse(s+'Z');for(let i=0;i<3;i++)ms+=Date.parse(s+'Z')-Date.parse(stamp(ms)+'Z');
  if(stamp(ms)!==s)throw Error('RC_DATE');return new Date(ms).toISOString();
 }
 const review=c=>['review','comment'].includes(c.kind);
 const due=c=>c.status!=='closed'&&[c.due,c.task_due].some(t=>t&&Date.parse(t)<=Date.now());
 const number=c=>'RC-'+String(c.seq).padStart(3,'0');
 const visibleLink=k=>Object.hasOwn(sites,k)?`<a href="${sites[k]}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${ico('external-link',16)}Ouvrir ${E(channels[k])}</a>`:'';
 const next=list=>list.filter(c=>c.status!=='closed').sort((a,b)=>Number(b.priority)-Number(a.priority)||Number(due(b))-Number(due(a))||Number(b.unread)-Number(a.unread)||Date.parse(b.changed_at)-Date.parse(a.changed_at));
 async function open(initial='desk'){
  const user=actor(); if(!user||active||!summary())return;
  const modal=document.createElement('dialog'),host=document.createElement('div'),root=host.attachShadow({mode:'open'});
  modal.id='sfRelation';modal.setAttribute('aria-label','Relation client');
  modal.style.cssText='position:fixed;inset:0;margin:0;padding:0;border:0;border-radius:0;width:100%;height:100%;max-width:100%;max-height:100%;overflow:hidden;background:#f4f7fc';
  const base=document.createElement('div'),style=document.createElement('link'),controller=new AbortController(),{signal}=controller;
  warmStyles();
  if(base.style)base.style.visibility='hidden';
  style.onload=style.onerror=()=>{base.style.visibility=''};
  style.rel='stylesheet';style.href=relationStyle;
  root.append(style,base);modal.append(host);document.body.append(modal);
  let google,profile,screen=initial,items=[],team=[],selected=null,filters={},range='month',section='connections',data=null,choice=null;
  let tab='conversation',dirty=false,busy=false,popup='',message='',subscription,clock,allLoaded=true,foldersReady=false;
  let suspended=null,suspendTimer,visibilityEpoch=0;
  let fbTimer,fbRefreshing=false,reading=null,readVersion=0,fbSummary=null,summaryAt=0,summaryJob=null;
  const allow=k=>profile?.rights.includes(k),admin=()=>profile?.admin,manager=()=>profile?.manager,canCreate=()=>manager()&&['reviews','reply','booking','complaints'].some(allow);
  const one=s=>base.querySelector(s),many=s=>[...base.querySelectorAll(s)];
  const name=id=>team.find(t=>t.id===id)?.name||'Équipe';
  const ownerMap=()=>Object.fromEntries(team.map(x=>[x.id,x.name]));
  const pages=()=>({desk:fbAllowed()?'Réception':'Vue d’ensemble',messages:'Suivi',...(fbAllowed()?{summary:'Vue d’ensemble'}:{}),...(allow('reviews')?{reviews:'Avis'}:{}),...(allow('complaints')?{cases:'Suivi'}:{}),...(admin()?{stats:'Statistiques',settings:'Intégrations'}:{})});
  const valid=()=>!signal.aborted&&user===actor();
  function stop(event){
   if(signal.aborted)return;
   cancelSummary();forgetFacebook();controller.abort();clearInterval(clock);clearTimeout(fbTimer);subscription?.unsubscribe();root.replaceChildren();active=null;
   if(modal.open)modal.close();modal.remove();
   // Sur Safari, pagehide peut précéder le passage du document en arrière-plan.
   if(event?.type!=='pagehide'&&actor()===user&&!document.hidden)check(true);
  }
  active={stop};
  const discard=()=>!dirty&&!google?.changed()&&!(deskActive()&&hasDraft())||confirm('Quitter sans enregistrer les changements en cours ?');
  modal.addEventListener('cancel',e=>{e.preventDefault();if(!profile)return stop();const m=one('.menuwrap[open]');if(m){m.open=false;m.querySelector('summary').focus();return}if(!busy&&discard()){if(popup)closePopup();else stop()}});
  modal.addEventListener('close',stop,{once:true});window.addEventListener('pagehide',stop,{signal,once:true});
  // Un retour immédiat, sans montrer de données avant le contrôle des droits.
  const opening=document.createElement('div');opening.className='rc-opening';
  if(opening.style)opening.style.cssText='color:#11274a;background:#f4f7fc;min-height:100vh;font-family:system-ui,sans-serif';
  opening.innerHTML=`<header><div class="navwrap"><button type="button" class="logo bare" aria-label="Retour à l’accueil">${logo}StopFlow</button></div></header>
   <div role="status"><h1>Relation client</h1><p>Vérification de tes accès…</p></div>`;
  opening.querySelector('button').onclick=stop;
  root.append(opening);modal.showModal();
  clock=setInterval(()=>{if(!valid())return stop();if(!busy&&profile)void recheck()},30000);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){
    host.style.visibility='hidden';
    visibilityEpoch++;
    hideHub();google?.suspend();
    const hadReading=!!reading;
    if(hadReading)suspendReader();
    if(hadReading&&!popup)draw();
    else if(busy&&(fbWorkspace()||screen==='desk'||(screen==='settings'&&section==='connections')))feedback('');
   }else void recheck(true)},{signal});
  async function rpc(action,p={}){
   if(!valid())throw Error('SESSION');await current(user);
   const request=supabaseClient.rpc('pilot_relation',{p_action:action,p_data:p});
   const {data,error}=await (request.abortSignal?request.abortSignal(signal):request);
   if(!valid())throw Error('SESSION');if(error)throw Error(error.code==='42501'?'RC_DENIED':error.message);
   return data;
  }
  async function recheck(resumed=false){
   const epoch=visibilityEpoch;
   try{const p=await rpc('access');if(profile&&JSON.stringify(p)!==JSON.stringify(profile))return stop();
    if(valid()&&!document.hidden&&epoch===visibilityEpoch){
     if(suspended){
      if(!resumed)return;
      // Pendant l’attente, seuls ces mots sont visibles. Le lecteur reste masqué.
      const notice=document.createElement('p');
      if(suspended.view?.edit?.sending){
       notice.setAttribute('role','status');notice.style.padding='24px';
       notice.textContent='Vérification de l’envoi dans StopFlow…';modal.append(notice);
      }
      try{await resumeReader(epoch)}finally{notice.remove()}
      if(!valid()||document.hidden||epoch!==visibilityEpoch||suspended)return;
     }
     if(resumed){
      await google?.resume();await restoreHub(epoch);
      if(!valid()||document.hidden||epoch!==visibilityEpoch)return;
     }
     host.style.visibility='visible';
     if(resumed||data?.checkAt<=Date.now())void refreshPendingFacebook();
    }
   }catch{stop()}
  }
  function feedback(t,error=false){
   const el=one('#flash');if(!el)return;
   el.textContent=t;el.className=error?'error':'success';el.hidden=!t;
  }
  async function work(cb){
   if(busy||!valid())return;busy=true;base.setAttribute('aria-busy','true');base.inert=true;
   try{await cb()}catch(e){
    if(signal.aborted)return;
    if(e.message==='SESSION')return stop();
    const text=({RC_DENIED:'Accès refusé ou modifié. Actualise les autorisations.',RC_CONFLICT:'Ce dossier a changé. Copie tes modifications puis actualise avant de réessayer.',RC_INVALID:'Vérifie les champs et la prochaine action.',RC_PENDING:'Termine les tâches et traite ou efface le brouillon avant de clôturer.',RC_ASSIGNEE:'Cette personne ne peut pas consulter le dossier.',RC_DATE:'Cette heure n’existe pas à Bruxelles.',RC_CLOSED:'Le dossier est déjà clôturé.'})[e.message]||'Opération non confirmée. Vérifie les informations et actualise avant de réessayer.';
    if(!one('#flash')||e.message==='RC_DENIED'){
     rememberSummary(null);forgetFacebook();
     base.innerHTML=box(title('Relation client')+tip(text,'orange')+btn('exit','Retour à l’accueil','arrow-left'));dirty=false;
    }else feedback(text,true);
   }finally{busy=false;base.inert=false;base.removeAttribute('aria-busy')}
  }
  async function load(){
   // Ne jamais rendre un lot partiel réutilisable en cas d'interruption.
   foldersReady=false;
   const first=await rpc('list'),rows=first.cases.slice(0,500);
   let complete=first.cases.length<=500;
   for(let offset=500;!complete&&offset<10000;offset+=500){
    const more=await rpc('list',{offset});rows.push(...more.cases.slice(0,500));complete=more.cases.length<=500;
   }
   items=Array.from(new Map(rows.map(c=>[c.id,c])).values());
   team=first.team;allLoaded=complete;foldersReady=true;
  }
  async function detail(id){
   selected=await rpc('detail',{id});
   const found=items.find(c=>c.id===id);if(found)found.unread=false;
  }
  function item(c){
   const meta=stages[c.stage]||states[c.status], t=c.last_in;
   return `<button type="button" data-act="item" data-v="${c.id}" class="item ${selected?.id===c.id?'sel':''}">
    ${platform(c.channel)}<span class="grow"><span class="row"><strong class="grow">${E(c.customer)}</strong><small>${day(t)===day(Date.now())?time(t):date(t).slice(0,5)}</small></span>
    <span class="snippet">${E(c.subject)}</span><span class="row meta">${badge(meta,c.status==='closed'?'green':'blue')}${c.priority?badge('Prioritaire','red'):''}${due(c)?badge('Relance','orange'):''}${c.unread?badge('Non lu','purple'):''}</span>
    <small>${E(channels[c.channel])} · ${E(c.preview)}</small></span></button>`;
  }
  const empty=(text,sub='')=>`<div class="empty">${ico('inbox',31)}<strong>${E(text)}</strong><small>${E(sub)}</small></div>`;
  const batch=(l,n)=>l.filter(n).length;
  function home(){
   const pending=items.filter(c=>c.status==='open'),list=next(items),unread=batch(pending,c=>c.unread),urgent=list.filter(c=>c.priority);
   const tiles=[['priority','Prioritaires','flag',urgent.length],['unread','Non lus','mail',unread],['waiting','Attente client','hourglass',batch(items,c=>c.status==='waiting')],['late','Relances','alarm-clock',batch(items,due)]];
   if(allow('reviews'))tiles.unshift(['new','Avis et commentaires non lus','star',batch(list,c=>review(c)&&c.unread)]);
   if(manager())tiles.push(['review','À valider','file-pen-line',batch(list,c=>c.stage==='review')]);
   const metrics=tiles.map(([id,n,k,v])=>`<button type="button" class="metric" data-act="filter" data-v="${id}"><strong>${ico(k,20)} ${v}</strong>${n}</button>`).join('');
   return `<div class="dashboard"><div class="hero"><div><h3>${ico('messages-square')} Dossiers de l’équipe ouverts</h3><div class="big">${pending.length}</div><b>${unread} non lus · ${pending.length-unread} déjà lus</b>${btn('filter','Voir les dossiers','arrow-right','','open')}</div><div class="tiles">${metrics}</div></div>
   ${box(row(title('Priorités du jour')+badge(urgent.length,'red'))+(urgent.slice(0,2).map(item).join('')||empty('Aucune urgence','Les dossiers prioritaires apparaîtront ici.'))+(urgent.length>2?btn('filter','Voir les priorités','flag','lite','priority'):''))}
   ${box(row(title('À reprendre',date(Date.now())+' · Bruxelles')+btn('folders','Tout voir','chevron-right','bare','messages'))+(list.slice(0,5).map(item).join('')||empty('Aucun dossier en attente',manager()?'Ajoute une demande reçue en salle, au téléphone ou sur une plateforme.':'Les demandes qui te sont accessibles apparaîtront ici.')))}
   ${box(title('Canaux de réception')+row(platform('google')+platform('facebook')+platform('messenger')+platform('instagram')+platform('whatsapp')+platform('tripadvisor'))+
    tip('Les dossiers de l’équipe et les retours Facebook sont comptés séparément.')+(admin()?btn('page','Voir les intégrations','settings-2','lite','settings'):'')+(admin()?overview():'') )}
   </div>`;
  }

  function filtered(){
   const f=filters;
   return items.filter(c=>{
    if(screen==='reviews'&&!review(c)||screen==='cases'&&!(c.sensitive||['praise','complaint'].includes(c.kind)||c.task_due))return false;
    if(f.channel&&c.channel!==f.channel||f.kind&&c.kind!==f.kind||f.theme&&c.theme!==f.theme||f.responsible&&c.responsible!==f.responsible)return false;
    if(f.from&&day(c.created_at)<f.from||f.to&&day(c.created_at)>f.to)return false;
    if(f.text&&![c.subject,c.customer,c.preview,number(c)].join(' ').toLowerCase().includes(f.text.toLowerCase()))return false;
    return !f.state||({priority:c.priority&&c.status!=='closed',late:due(c),new:c.status!=='closed'&&review(c)&&c.unread,unread:c.status==='open'&&c.unread,read:!c.unread})[f.state]||c.status===f.state||c.stage===f.state;
   }).sort((a,b)=>(Date.parse(b.last_in||b.created_at)||0)-(Date.parse(a.last_in||a.created_at)||0));
  }
  function filterForm(){
   return form('filters',input('text','Nom, objet ou aperçu',filters.text,'search','maxlength="100"')+
    row(select('channel','Plateforme',channels,filters.channel,'Toutes')+select('kind','Type',kinds,filters.kind,'Tous'))+
    select('state','Suivi',{...states,unread:'Non lus à traiter',read:'Déjà lus',priority:'Prioritaires',late:'À relancer',new:'Avis non lus',...stages},filters.state,'Tous')+
    select('theme','Thème',themes,filters.theme,'Tous')+(manager()?select('responsible','Responsable',ownerMap(),filters.responsible,'Tous'):'')+
    row(input('from','Du',filters.from,'date')+input('to','Au',filters.to,'date'))+row(btn('clear','Effacer','rotate-ccw')+save('Appliquer','check')));
  }
  function describe(c){
   const vote=c.rating?`<span class="stars" aria-label="${c.rating} sur 5">${'★'.repeat(c.rating)}${'☆'.repeat(5-c.rating)}</span>`:'';
   return row(platform(c.channel)+title(c.customer,channels[c.channel]+' · '+number(c)+' · '+kinds[c.kind])+vote)+
    row(badge(states[c.status])+badge(themes[c.theme],'grey')+(c.priority?badge('Prioritaire','red'):'')+(c.sensitive?badge('Réclamation','orange'):'')+(c.opinion?badge(opinions[c.opinion],c.opinion==='negative'?'red':'green'):''));
  }
  function thread(c){
   const open=c.status!=='closed';
   const entries=c.entries.filter(e=>['in','out'].includes(e.kind)).map(e=>`<div class="bubble ${e.kind}"><small>${e.kind==='in'?'Retour reçu':'Réponse déclarée envoyée'} · ${date(e.at)}</small><p>${E(e.body)}</p></div>`).join('');
   const draft=c.canDraft&&open?form('draft',row(title(c.public?'Réponse publique':'Réponse privée')+(stages[c.stage]?badge(stages[c.stage]):'')+btn('help','Aide','sparkles','lite'))+
    area('body','Texte destiné au client',c.draft,4)+row(save('Sauvegarder')+(c.stage==='draft'?btn('submit','Soumettre','arrow-right'):'')+(['draft','review'].includes(c.stage)&&(!c.public||admin())?btn('preview','Valider','eye','lite'):'')+(c.stage==='approved'?btn('preview','Voir le texte validé','eye','lite'):''))+
    `<small>${c.public&&!admin()?'Publication réservée à la direction. ':''}Aucun envoi depuis StopFlow.</small>`):tip(open?'Consultation uniquement pour ce profil.':'Dossier clôturé.');
   return box(describe(c)+`<h2>${E(c.subject)}</h2>`+row(btn('tab','Échanges','messages-square','lite','conversation')+btn('tab','Détails','panel-right-open','detailsOnly','details')+(manager()&&open?btn('popup','Nouveau retour','plus','','in'):'')+visibleLink(c.channel))+
    `<div class="thread">${entries}</div>`+draft,'dialogue '+(tab==='details'?'hideNarrow':''));
  }
  function side(c){
   const open=c.status!=='closed',manage=manager(),r=c.request;
   const tasks=c.tasks.map(t=>`<div class="block">${title(t.title,name(t.responsible)+' · '+date(t.due))}${t.done_at?badge('Fait','green')+'<p>'+E(t.result)+'</p>':btn('taskDone','Consigner le résultat','check','lite',t.id)}</div>`).join('');
   const notes=c.entries.filter(e=>['note','praise','gift'].includes(e.kind)).map(e=>`<div class="memo"><b>${E(labels[e.kind])}${e.amount?' · '+(e.amount/100).toFixed(2)+' €':''}</b><p>${E(e.body)}</p><small>${E(e.author)} · ${date(e.at)}</small></div>`).join('');
   return box(btn('tab','Retour au fil','arrow-left','detailsOnly','conversation')+
    (manage?title('Suivi par '+name(c.responsible),c.due?'Échéance · '+date(c.due):'Aucune échéance')+(open?btn('popup','Attribuer ou modifier','user-round-check','','assign'):'')+
    (allow('booking')?(c.client?title(c.client.name,[c.client.phone,c.client.email].filter(Boolean).join(' · '))+btn('popup','Fiche et historique','contact-round','lite','client'):tip('Aucune fiche liée. Vérifie le nom et le téléphone avec le client avant de créer le lien.')+(open?btn('popup','Vérifier l’identité','user-round-search','','match'):'')):''):'')+
    (r?title('Demande de réservation',r.day.split('-').reverse().join('/')+' · '+r.time+' · '+r.covers+' pers.')+tip('Demande uniquement. Aucune table confirmée par ce module.'):'')+
    (open&&manage&&allow('booking')?btn('popup',r?'Modifier la demande':'Demande de réservation','calendar-plus','primary','request'):'')+
    (open&&r&&manage&&allow('booking')&&window.stopflowReservations?.canOpen()?btn('booking','Ouvrir dans le carnet','calendar-days','lite'):'')+
    (manage&&open?row(btn('popup','Tâche','list-plus','','task')+(!c.sensitive&&allow('complaints')?btn('flag','Réclamation','flag'):'')+btn('popup','Relancer','alarm-clock','','wait')):'')+tasks+
    (manage?`<h3>${ico('lock-keyhole')} Notes internes</h3><small>Jamais incluses dans la réponse.</small>`+notes+(open?row(btn('popup','Note','plus','','note')+btn('popup','Compliment','heart','','praise')+(allow('gift')?btn('popup','Geste','gift','','gift'):'')):'')+btn(open?'close':'reopen',open?'Clôturer le dossier':'Rouvrir le dossier',open?'circle-check':'history'):'')+
    (!manage?tip('Le responsable gère le suivi du dossier.'):''),
   'side '+(tab==='details'?'':'hideNarrow'));
  }
  function inbox(){
   const f=filtered(),count=Object.values(filters).filter(Boolean).length;
   if(!selected&&!f.length&&!count){
    if(screen==='cases')return box(row(ico('clipboard-list',22)+title('Aucun dossier de suivi',
     'Les réclamations, les compliments et les dossiers avec une tâche apparaissent ici.')));
   }
   const list=box(row(title(f.length+' dossier'+(f.length===1?'':'s'))+btn('popup',count?'Filtres · '+count:'Filtres','list-filter','lite','filters'))+
    (count?btn('clear','Tout afficher','rotate-ccw','bare'):'')+`<div class="stream">${f.map(item).join('')||empty('Aucun dossier',count?'Essaie un autre filtre.':'Les dossiers sont créés manuellement.')}</div>`,'listing '+(selected?'hidePhone':''));
   return `<div class="inbox ${selected?'has':''}">${list}${selected?thread(selected)+side(selected):box(empty(f.length?'Choisis un dossier':'Aucun dossier à afficher',count&&!f.length?'Modifie ou efface les filtres pour retrouver tes dossiers.':'Ouvrir un message le marque comme lu, sans clôturer le dossier.')+(canCreate()?btn('popup','Ajouter un dossier','plus','primary','create'):''),'welcome')}</div>`;
  }
  function overview(){
   const ans=items.filter(c=>c.first_reply),elapsed=ans.reduce((sum,c)=>sum+Date.parse(c.first_reply)-Date.parse(c.created_at),0);
   return row(title('Première réponse',ans.length?Math.round(elapsed/ans.length/60000)+' min en moyenne':'Aucun délai mesuré')+btn('page','Statistiques','chart-no-axes-combined','bare','stats'));
  }
  function stats(){
   const now=new Date(),start=day(now),parts=start.split('-').map(Number),year=parts[0],month=parts[1]-1;
   let from=new Date(start+'T12:00Z');
   if(range==='week')from.setUTCDate(from.getUTCDate()-(from.getUTCDay()+6)%7);
   else from=new Date(Date.UTC(year,range==='year'?0:range==='quarter'?Math.floor(month/3)*3:month,1,12));
   // Comparer des jours de Bruxelles déjà convertis, même pour les bilans annuels.
   const since=day(from),dates=new Map();
   const a=items.filter(c=>{
    const d=day(c.created_at);if(d<since||d>start)return false;
    dates.set(c,d);return true;
   }),compl=a.filter(c=>c.sensitive),positive=a.filter(c=>c.opinion==='positive'||c.kind==='praise'||c.has_praise),closed=batch(a,c=>c.status==='closed');
   const local=a.filter(c=>c.channel==='direct'),scored=local.filter(c=>c.rating),avg=arr=>arr.length?(arr.reduce((v,c)=>v+c.rating,0)/arr.length).toFixed(1)+' / 5':'—';
   const grouped=(list,map,by)=>Object.entries(map).map(([k,n])=>[n,batch(list,c=>c[by]===k)]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]);
   const bars=(pairs,total)=>pairs.length?pairs.map(([s,n])=>`<div>${row('<span class="grow">'+E(s)+'</span><b>'+n+'</b>')}<progress max="${total||1}" value="${n}"></progress></div>`).join(''):`<small>Pas encore de données pour cette période.</small>`;
   const problems=grouped(compl,themes,'theme'),wins=grouped(positive,themes,'theme');
   const series=[];
   const num=range==='week'?7:range==='month'?Math.ceil(parts[2]/7):range==='quarter'?month%3+1:month+1;
   for(let j=0;j<num;j++){
    const d=new Date(from);if(range==='week'||range==='month')d.setUTCDate(d.getUTCDate()+j*(range==='week'?1:7));else d.setUTCMonth(d.getUTCMonth()+j);
    const begin=day(d);if(begin>start)break;
    const end=new Date(d);if(range==='week'||range==='month')end.setUTCDate(end.getUTCDate()+(range==='week'?1:7));else end.setUTCMonth(end.getUTCMonth()+1);
    const until=day(end),group=a.filter(c=>dates.get(c)>=begin&&dates.get(c)<until),answered=group.filter(c=>c.first_reply);
    const elapsed=answered.reduce((v,c)=>v+Date.parse(c.first_reply)-Date.parse(c.created_at),0);
    series.push(row('<b>'+begin.slice(5).split('-').reverse().join('/')+'</b><span>'+batch(group,c=>c.sensitive)+' récl.</span><span>'+avg(group.filter(c=>c.rating&&c.channel==='direct'))+'</span><span>'+(answered.length?Math.round(elapsed/60000/answered.length)+' min':'—')+'</span>','spread'));
   }
   return row(Object.entries({week:'Semaine',month:'Mois',quarter:'Trimestre',year:'Année'}).map(([k,s])=>btn('period',s,'',range===k?'primary':'',k)).join('')+btn('export','Bilan interne','download','bare'))+
    `<small>Dossiers ouverts entre le ${since.split('-').reverse().join('/')} et le ${start.split('-').reverse().join('/')} · Mesures internes uniquement.</small>
    <div class="figures">${[['Dossiers',a.length],['Réclamations',compl.length],['Clôturés',a.length?Math.round(100*closed/a.length)+' %':'—'],['Note directe',avg(scored)]].map(([n,v])=>box('<small>'+n+'</small><h2>'+v+'</h2>')).join('')}</div>
    <div class="figures three">${box(title('Satisfaction','Retours directs qualifiés')+bars(grouped(local,opinions,'opinion'),local.length))}
    ${box(title('Points à améliorer')+bars(problems,compl.length))}
    ${box(title('Points forts')+bars(wins,positive.length))}</div>
    <div class="pair">${box(title('Évolution','Début · Réclamations · Note directe · Délai')+series.join(''))}${box(title('À discuter en réunion')+
     tip(problems.length?'Commencer par le thème « '+problems[0][0]+' ». Désigner un responsable et fixer une date de bilan.':'Consigner les actions et leur résultat dans le suivi.')+
     tip(wins.length?'Valoriser en équipe « '+wins[0][0]+' ».':'Les compliments seront regroupés ici par thème.')+
     '<small>Les notes publiques restent séparées. Aucune moyenne externe sans accès autorisé.</small>')}</div>`;
  }
  const returnUrl='https://mmrdpyhoawwoplbzqwag.supabase.co/functions/v1/stopflow-facebook-retour';
  const fbButton=(key,label,style='',icon='')=>btn('facebook',label,icon,style,key);
  const fbChecks={
   unlisted:'Facebook ne liste pas cette Page pour ton profil. Dans Meta Business Suite, vérifie la Page sélectionnée et les personnes qui y ont accès.',
   unlisted_no_business:'La Page reste lisible mais elle manque dans la liste des Pages de ton profil. Vérifie ton accès à cette Page dans Meta Business Suite. Pour une Page liée à un portefeuille, Meta peut aussi exiger business_management. Cet accès étendu est à examiner avec la direction.',
   no_tasks:'Facebook reconnaît la Page sans préciser tes droits. Dans Meta Business Suite, vérifie les accès de ton profil sur cette Page.',
   no_moderation:'Facebook a fourni tes droits sur cette Page. La modération des commentaires manque. Dans Meta Business Suite, vérifie l’accès de ton profil à l’activité de la communauté.',
   no_page_token:'Facebook n’a pas donné de nouvel accès à la Page pour les réponses. Vérifie que tu as sélectionné la Page affichée ici pendant l’autorisation. La connexion précédente reste en place.',
   task_lookup:'Impossible de récupérer les droits de ton profil auprès de Facebook. La connexion précédente reste en place. Réessaie plus tard.'
  };
  const fbError={
   page:'Le numéro de Page ne correspond pas à celui enregistré dans StopFlow. Association bloquée.',
   page_access:'Facebook a renvoyé d’autres Pages. Vérifie que la Page indiquée ci-dessus est autorisée pour StopFlow dans Meta.',
   pages_empty:'Facebook ne donne accès à aucune Page. Vérifie les accès de StopFlow dans les intégrations professionnelles de Facebook.',
   page_name:'StopFlow ne reconnaît pas le nom de la Page. Vérifie son numéro dans Meta Business Suite.',
   page_ambiguous:'Plusieurs Pages portent ce nom. Vérifie le numéro de la Page du restaurant dans Meta Business Suite.',
   page_token:'Facebook a reconnu la Page sans donner de jeton de lecture. Vérifie les droits du profil sur cette Page et les accès de StopFlow dans Meta.',
   expired:'L’accès Facebook a expiré. Déconnecte la Page de StopFlow si nécessaire, puis reconnecte-la.',
   conflict:'Cette demande a expiré ou a déjà été traitée. Vérifie la connexion.',
   inactive:'Cette demande a expiré ou a été annulée. Clique sur « Connecter Facebook » pour recommencer.',
   permissions:'Accès incomplet. Vérifie tes droits sur la Page et les autorisations de lecture dans Meta.',
   provider:'Facebook ne répond pas ou a refusé la demande. Vérifie la configuration Meta avant de réessayer.',
   slow:'Patiente quelques instants avant une nouvelle lecture.',
   setup:'Configuration du serveur incomplète. Aucun accès à Facebook.',
   denied:'La session ne permet pas de gérer Facebook. Reconnecte-toi au pilote avec un compte de la direction.',
   offline:'Le serveur de connexion est momentanément indisponible. Les dossiers manuels restent accessibles.',
   engagement:'Facebook n’a pas accordé les réponses. Dans Meta, ajoute pages_manage_engagement à la configuration Facebook Login for Business utilisée par StopFlow. Puis relance l’autorisation. La lecture reste active.',
   moderate:'Facebook n’a pas confirmé le droit de modérer cette Page. La lecture reste active.',
   invalid:'Vérifie le texte et retire les caractères de contrôle.',
   stale:'Ce délai de validation est dépassé. Copie ton texte, puis actualise Facebook.',
   changed:'Le retour a changé ou n’est plus accessible. Copie ton brouillon puis actualise Facebook.',
   history:'La liste des avis a changé. Actualise Facebook pour revenir aux plus récents.',
   already_answered:'Une réponse de la Page est déjà visible sur Facebook. Aucun envoi. Actualise Facebook pour la lire.',
   thread_unverified:'Impossible de vérifier les réponses au dernier moment. Aucun envoi. Vérifie le fil sur Facebook avant de continuer.',
   no_thread:'Facebook ne confirme pas que tu peux commenter cet avis. Ton brouillon reste disponible.',
   ai_limit:'Plafond mensuel atteint ou fixé à zéro. La rédaction manuelle reste disponible.',
   correction_unsafe:'Correction trop différente ou ambiguë. Ton brouillon est intact. Vérifie le sens et les chiffres.',
   ai_used:'Cette demande a déjà été prise en compte ou ce retour a été classé.',
   ai_disabled:'La génération IA est indisponible sur ce pilote. Tu peux rédiger une réponse.',
   ai_unavailable:'Brouillon IA indisponible. Ton texte a été conservé. Aucun nouvel essai automatique.',
   busy_reply:'Ce retour a déjà été pris en charge ou doit être vérifié. Actualise Facebook.',
   origin:'Utilise l’adresse habituelle du pilote StopFlow pour gérer Facebook.'
  };
  async function facebook(action='status',extra={},ctrl=new AbortController()){
   if(!admin()||!allow('connections')||!valid())throw Error('RC_DENIED');
   if(location.origin!=='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app')return {error:'origin'};
   await current(user);
   const payload={...extra,action};
   if(action==='confirm')payload.id=data?.id;
   if(signal.aborted||ctrl.signal.aborted)throw Error('SESSION');
   const timeout=setTimeout(()=>ctrl.abort(),['status','overview'].includes(action)?8000:action==='finish'?65000:50000);
   const abort=()=>ctrl.abort();signal.addEventListener('abort',abort,{once:true});
   try{
    const {data:answer,error}=await supabaseClient.functions.invoke('stopflow-facebook',{body:payload,signal:ctrl.signal});
    if(!valid())throw Error('SESSION');
    if(ctrl.signal.aborted)return {error:'offline'};
    if([401,403].includes(error?.context?.status)){await recheck();return {error:'denied'}}
    if(error||!answer||typeof answer!=='object')return {error:'offline'};
    if(answer.url){
     const u=new URL(answer.url);
     if(u.origin!=='https://www.facebook.com'||u.pathname!=='/v26.0/dialog/oauth'||
        u.searchParams.get('redirect_uri')!==returnUrl||u.searchParams.get('response_type')!=='code')return {error:'offline'};
    }
    if(Number.isFinite(answer.remainingMs))answer.checkAt=Date.now()+answer.remainingMs;
    if(action!=='preview'||document.hidden)delete answer.preview;
    return answer;
   }catch(e){if(['SESSION','RC_DENIED'].includes(e.message))throw e;return {error:'offline'}}
   finally{clearTimeout(timeout);signal.removeEventListener('abort',abort)}
  }
  const fbReadable=x=>x?.stage==='connected'||(x?.upgrade===true&&x.linked!==false);
  const fbPending=x=>['waiting','returned','checking','confirm'].includes(x?.stage);
  function reconcileFacebook(next,previous){
   if(!fbPending(previous)||next.error)return next;
   if(next.stage==='ready')next.error='inactive';
   // The login URL belongs to one attempt. A newer request in a second tab replaces it.
   if(next.stage==='waiting'&&previous.stage==='waiting'&&next.expiresAt===previous.expiresAt)
    next.url=previous.url;
   return next;
  }
  function scheduleFacebook(){
   clearTimeout(fbTimer);
   if(screen!=='settings'||section!=='connections'||!fbPending(data)||!Number.isFinite(data.checkAt))return;
   fbTimer=setTimeout(refreshPendingFacebook,Math.max(250,data.checkAt-Date.now()+100));
  }
  async function refreshPendingFacebook(){
   const before=data;
   const visible=()=>valid()&&!busy&&!popup&&!document.hidden&&screen==='settings'&&section==='connections'&&data===before;
   if(fbRefreshing||!visible()||!fbPending(before)||!admin()||!allow('connections'))return;
   fbRefreshing=true;
   try{
    // Only consult StopFlow. Exchange, association and preview require their own clicks.
    const next=await facebook('status');
    if(!visible())return;
    data=reconcileFacebook(next,before);
    if(data.stage===before.stage&&data.expiresAt===before.expiresAt&&!data.error)scheduleFacebook();
    else draw();
   }catch{if(valid())stop()}
   finally{fbRefreshing=false}
  }
  // Aucune donnée de lecture dans les dossiers, les réglages ou le stockage du navigateur.
  const fbAllowed=()=>admin()&&allow('connections')&&allow('reviews');
  const fbWorkspace=()=>fbAllowed()&&!selected&&screen==='desk'&&!google?.active();
  function forgetFacebook(){
   readVersion++;reading=null;clearTimeout(suspendTimer);suspended=null;
  }
  // Un changement d’onglet Safari masque le lecteur. Aucun texte dans le DOM
  // masqué, dans le stockage du navigateur ou dans la demande de reprise.
  function suspendReader(){
   const view=reading,d=view.edit,field=one('[name="fbText"]');
   const ref=d?.item.ref||(view.preview&&fbRows(view.preview).find(r=>r.key===view.selectedKey)?.item.ref)||view.preview?.reviews?.[0]?.ref||view.preview?.comments?.[0]?.ref;
   const until=lastRead+600000;
   const position=one('#workspace')?.scrollTop||0;
   const cursor=field?[field.selectionStart,field.selectionEnd,field.scrollTop]:null;
   forgetFacebook();
   if(!fbWorkspace()||!view.preview||view.pending||view.notice||!ref||popup||(busy&&!d))return;
   const expired={expired:true,sent:!!d?.sending};
   if(Date.now()>=until){suspended=expired;return}
   // A previous review ticket and checkbox must never survive a tab switch.
   if(d?.ticket){
    d.ticket='';if(!d.sending)d.warning='Ton texte est conservé. Relis-le à nouveau avant de publier.';
   }
   suspended={view:{...view},ref,until,position,cursor};
   suspendTimer=setTimeout(()=>{
    if(suspended)suspended=expired;
   },until-Date.now());
  }
  async function resumeReader(epoch){
   const paused=suspended;
   // Wait for the one request started by the explicit confirmation. Reading
   // its status too early could mistake a pending write for an open item.
   const pending=paused.view?.edit?.sending;
   const receipt=pending?await pending:null;
   const currentView=()=>valid()&&!document.hidden&&epoch===visibilityEpoch&&!!suspended;
   if(!currentView())return;
   // StopFlow checks the existing reference against the current session, Page
   // and access rights. It does not read Facebook or extend the preview.
   const check=paused===suspended&&!paused.expired&&Date.now()<paused.until?
    await facebook('resume_view',{ref:paused.ref}):null;
   if(!currentView())return;
   const restore=paused===suspended&&check?.stage==='resumed'&&Date.now()<paused.until&&fbWorkspace();
   forgetFacebook();
   if(!restore){
    feedback(pending||paused.sent?'Impossible de vérifier l’envoi dans StopFlow. Ne renvoie rien avant d’avoir vérifié le fil sur Facebook.':
     'La lecture a expiré ou l’accès a changé. Actualise Facebook pour rouvrir les retours.',true);return;
   }
   reading=paused.view;
   const d=reading.edit;
   if(pending||d&&!['open','refused','unverified'].includes(check.state)){
    // "open" alone is never proof that a submitted reply was rejected.
    const result=check.state==='open'&&beforeSendError(receipt?.error)?receipt:{state:check.state};
    showReplyResult(d,result);
   }else fbRedraw();
   one('#workspace').scrollTop=paused.position;
   const field=one('[name="fbText"]');
   if(field&&paused.cursor){
    const [start,end,scroll]=paused.cursor;
    field.setSelectionRange(start,end);field.scrollTop=scroll;
   }
  }
  // Un seul classement par retour. Les compteurs de l’accueil ne chargent aucun texte.
  const fbModes={open:'À traiter',done:'Traités',handled:'Ignorés',uncertain:'À vérifier'};
  const fbTypes={all:'Tous les types',messages:'Commentaires',reviews:'Avis',recommendations:'Recommandations'};
  const fbStamp=x=>Number.isFinite(x)?x:Date.parse(x)||0;
  const fbDate=(x,compact=false)=>{
   if(!fbStamp(x))return 'Date inconnue';
   if(day(x)===day(Date.now()))return (compact?'':'Aujourd’hui à ')+time(x);
   return compact?date(x).slice(0,10):date(x);
  };
  function fbRows(p){
   const rows=[];
   function add(list,review){
    if(!Array.isArray(list))return;
    list.forEach((item,index)=>{
     const rating=Number.isInteger(item.rating)&&item.rating>=1&&item.rating<=5;
     const choice=['positive','negative'].includes(item.opinion);
     // Le choix déclaré sur Facebook est indépendant du ton du texte.
     const lane=!review?'messages':choice&&!rating?'recommendations':'reviews';
     rows.push({item,review,lane,key:(review?'r-':'c-')+index});
    });
   }
   if(!p.problems?.[0])add(p.reviews,true);
   if(!p.problems?.[1])add(p.comments,false);
   return rows.sort((a,b)=>fbStamp(b.item.at)-fbStamp(a.item.at));
  }
  function fbTotals(rows){
   const counts={open:0,handled:0,done:0,uncertain:0};
   for(const {item} of rows)counts[fbBucket(item)]++;
   return counts;
  }
  function fbWarnings(p){
   const issue=i=>fbError[p.problems?.[i]]||'Cette liste est momentanément indisponible.';
   const c=p.coverage,notes=[];
   if(reading.notice)notes.push(tip(reading.notice,'orange'));
   if(!Array.isArray(p.reviews)||p.problems?.[0])notes.push(tip('Avis indisponibles. '+issue(0),'orange'));
   if(!p.history){
    if(!Array.isArray(p.comments)||p.problems?.[1])notes.push(tip('Commentaires indisponibles. '+issue(1),'orange'));
    else{
     const info=[];
     if(c?.missing)info.push('Facebook n’a pas fourni la liste des commentaires pour '+c.missing+' publication'+(c.missing>1?'s':'')+'.');
     if(c?.paged)info.push('Pour '+c.paged+' publication'+(c.paged>1?'s':'')+', Facebook indique une suite au-delà des commentaires reçus.');
     if(c?.capped)info.push('Seuls 20 commentaires sont affichés pour les cinq dernières publications.');
     if(c?.unreadable)info.push('Certaines données reçues ne sont pas lisibles.');
     if(!c&&p.incomplete)info.push('Facebook n’a pas transmis tous les commentaires des publications.');
     if(info.length)notes.push(tip(info.join(' ')));
    }
   }
   return notes.join('');
  }
  function fbHistory(p){
   if(!p)return '';
   const n=p.history||0;
   const before=n>1?btn('fb-history','Avis plus récents','arrow-left','bare',String(n-1)):'';
   const next=p.hasMore?btn('fb-history','Avis plus anciens','','lite',String(n+1)):'';
   const scope=n?'Avis et recommandations · Page '+(n+1)+' · Compteurs de cette page':
    '10 avis et recommandations au maximum · Jusqu’à 20 commentaires sur les 5 dernières publications · Hors Messenger';
   const limit=p.historyLimit?' · Suite à consulter sur Facebook':'';
   return '<div class="history">'+(before||next?row(before+next,'history-links'):'')+
    '<small class="rc-note">'+E(scope+limit)+'</small></div>';
  }
  function pageResponse(x,review){
   const t=x.thread;
   if(t?.status==='page'){
    const when=fbStamp(t.at)?'<time>'+E(fbDate(t.at))+'</time>':'';
    return '<section class="response"><b>'+ico('reply',18)+'Réponse de L’Union</b>'+when+
     (t.body?'<p dir="auto">'+E(t.body)+'</p>':'<small>Facebook n’a pas fourni le texte de la réponse.</small>')+
     (t.truncated?'<small>Extrait de la réponse</small>':'')+
     (t.truncated||!t.body?row(fbPublicPage(reading.id,review)):'')+'</section>';
   }
   if(x.replyState!=='unverified')return '';
   const why=({
    no_thread:'Facebook ne fournit pas le fil de discussion de ce retour.',
    identity:'Certains auteurs ou commentaires sont masqués. Impossible de savoir si L’Union a déjà répondu.',
    incomplete:'Facebook n’a pas permis de vérifier toutes les réponses du fil.',
    already_answered:'Une réponse de la Page est apparue après la lecture. Actualise Facebook pour la retrouver.',
    slow:'Facebook limite temporairement la lecture des réponses.'
   })[t?.status]||'Les réponses de cette discussion sont momentanément indisponibles.';
   return tip(why+' Vérifie le fil sur Facebook pour éviter un doublon.')+
    (!reading.edit&&x.canDraft!==false?row(fbPublicPage(reading.id,review)):'');
  }
  function fbIdentity({lane,item:x},big=false){
   const kind=lane==='messages'?'comment':lane==='reviews'?'review':'reco';
   const label={comment:'Commentaire',review:'Avis',reco:'Recommandation'}[kind];
   const symbol={comment:'comment',review:'star',reco:'heart'}[kind];
   const rating=Number.isInteger(x.rating)&&x.rating>=1&&x.rating<=5?x.rating+' / 5':'';
   const vote=x.opinion==='positive'?'Recommande':x.opinion==='negative'?'Ne recommande pas':'';
   const detail=kind==='comment'?'Publication Facebook':([rating,vote].filter(Boolean).join(' · ')||'Avis Facebook');
   const face=`<span class="avatar ${kind} ${big?'big':''}" aria-hidden="true">${ico(symbol,big?25:20)}${brand('facebook',big?20:17)}</span>`;
   return {face,label,detail,kind,symbol,rating,vote};
  }
  function fbLine(r,focus){
   const {face,label,detail,kind,symbol}=fbIdentity(r),{item:x,key}=r;
   const state=({published:'Réponse publiée',manual:'Déjà traité',refused:'Réponse refusée',unverified:'Réponse à vérifier',unknown:'Envoi à vérifier',sending:'Envoi en cours'})[x.replyState];
   return `<button type="button" class="line ${focus?'active':''}" aria-pressed="${focus}" data-act="fb-select" data-v="${key}" data-lane="${r.lane}">
    ${face}<span class="entry"><span class="lineTop"><b>${label}</b><time>${E(fbDate(x.at,true))}</time></span>
    <span class="extract">${E(x.body||'Texte non fourni')}</span>
    <span class="lineType"><span class="fb-meta ${kind}">${ico(symbol,15)}${E(state||detail)}</span>${focus&&reading.edit?' <span class="draft">Brouillon</span>':''}</span></span></button>`;
  }
  function fbDetail(r){
   const {face,label,vote,rating}=fbIdentity(r,true),{item:x,key,review}=r;
   const meta=review?row((vote?badge(vote,x.opinion==='positive'?'green':'orange'):'')+(rating?badge(rating,'grey'):'')):
    `<div class="post">${ico('messages-square',17)}<span>Publication · <b>${E(x.post||'Extrait indisponible')}</b>${fbStamp(x.postAt)?' · '+E(date(x.postAt)):''}</span></div>`;
   return `<article class="reader" data-source="facebook" aria-label="Retour sélectionné">
    <div class="fb-back">${btn('fb-list','Retour à la liste','arrow-left','bare')}</div>
    <div class="author">${face}<div><h2>${label} Facebook</h2><small>${E(fbDate(x.at))} · Bruxelles</small></div></div>
    ${meta}<p class="full" dir="auto">${E(x.body||'Texte non fourni')}</p>
    ${x.canDraft===false?tip(fbIncomplete(x),'orange'):''}
    ${pageResponse(x,review)}
    ${reading.edit?fbEditor():fbActions(x,key,review)}</article>`;
  }
  // Réglages du responsable. Les notes historiques restent distinctes du profil IA.
  const defaultVoice={version:2,identity:'Direction de L’Union',person:'je',address:'vous',tone:'Chaleureux, naturel et professionnel',words:100,lang:'auto',emoji:'jamais',sign:'Quentin – L’Union',avoid:'ressenti, désagrément, malentendu',favor:'merci pour votre fidélité, au plaisir',
    prompt:'Parle comme un restaurateur de Nivelles. Réponds d’abord au point qui compte le plus pour le client. Si la visite a déçu, présente une seule excuse précise et sans justification. Si un plat a plu, cite-le quand il est identifié. Varie la première et la dernière phrase. N’invente aucun fait et ne promets jamais de geste commercial.'};
  const rewrites={warm:'Plus chaleureux',short:'Plus court',personal:'Plus personnel',again:'Autre proposition'};
  const rewriteTools=(a)=>'<div class="rc-intents">'+Object.entries(rewrites).map(([v,t])=>btn(a,t,'','bare',v)).join('')+'</div>';
  function languageOf(body=''){
   const t=' '+String(body).split(/\(Translated by Google\)/i)[0].toLowerCase().replace(/[^\p{L}]+/gu,' ')+' ';
   let lang='fr',best=0;
   for(const [k,words] of Object.entries({fr:'le une les et très bon nous pour repas merci mais accueil',nl:'de het een eten lekker lekkere heel zeer vriendelijke bediening bedankt en was niet geweldig goed',en:'the good great excellent food service and nice very for thanks we delicious our friendly wait disappointing',de:'die das sehr gutes essen und freundlich wunderbar vielen dank',es:'la los muy bueno gracias comida servicio excelente para',it:'il molto grazie ottimo cucina buona servizio cibo'})){
    const count=words.split(' ').filter(w=>t.includes(' '+w+' ')).length;
    if(count>best){lang=k;best=count}
   }
   return lang;
  }
  const writingOptions=(x,intent='normal',ordinal=0)=>({intent,ordinal,language:languageOf(x.body)});
  function voiceSettings(){
   const raw=String(data.instructions||'');
   let v={...defaultVoice,internal:raw};
   if(raw.startsWith('LUNION/2\n'))try{v={...defaultVoice,...JSON.parse(raw.slice(9))}}catch{}
   const field=(k,l,n)=>n>80?area(k,l,v[k],2,n):`<label>${l}<input name="${k}" maxlength="${n}" value="${E(v[k])}"></label>`;
   const pick=(k,l,options)=>`<label>${l}<select name="${k}">${Object.entries(options).map(([key,t])=>`<option value="${key}" ${String(v[k])===key?'selected':''}>${t}</option>`).join('')}</select></label>`;
   return box(form('writer',`<div class="rc-voice">
    <div>${title('Le ton de L’Union','Google et Facebook · version '+(data.rev||1))}</div>
    <div class="rc-duo">${field('identity','Qui répond ?',80)}${field('tone','Ton souhaité',100)}
    ${pick('person','Personne',{je:'Je · direction',nous:'Nous · équipe'})}${pick('address','Adresse au client',{vous:'Vouvoiement',tu:'Tutoiement'})}
    ${pick('lang','Langue',{auto:'Langue détectée · français en cas de doute',fr:'Français',nl:'Néerlandais',en:'Anglais',de:'Allemand',es:'Espagnol',it:'Italien'})}
    ${pick('words','Longueur maximale',{35:'35 mots',65:'65 mots',100:'100 mots',150:'150 mots'})}
    ${pick('emoji','Émojis',{jamais:'Aucun',parfois:'Occasionnellement'})}${field('sign','Signature · vide pour ne pas signer',80)}</div>
    ${area('prompt','Mes consignes de rédaction',v.prompt,6,1550,'required')}
    <div class="rc-duo">${field('favor','Expressions à privilégier',180)}${field('avoid','Expressions à éviter · séparées par une virgule',180)}</div>
    <small>Ces paramètres seront transmis à OpenAI lors des générations. N’inscris aucune donnée client. Les corrections gardent ton texte.</small>
    <details><summary>Notes internes · hors IA</summary>${area('internal','Ces notes ne sont pas envoyées au modèle.',v.internal||'',4,3000)}</details>
    <div class="rc-try"><h3>Tester mes consignes</h3>
    <select name="example" aria-label="Avis fictif"><option value="slow">2 ★ · Longue attente, mais excellente tarte al djote</option><option value="happy">5 ★ · Très bon accueil et excellent lunch</option><option value="stars">5 ★ · Note sans commentaire</option></select>
    ${btn('rc-sample','Tester sur cet exemple','sparkles','lite')}<small>0,01 $ US par essai. Aucun avis réel et aucune publication.</small><p class="rc-copy" id="rc-example" role="status"></p></div>
    <div class="rc-line">${save('Enregistrer mes consignes')}${btn('page','Revenir à la réception','arrow-left','bare','desk')}</div>
    </div>`));
  }
  function voiceInput(f){
   const {internal,example,...values}=Object.fromEntries(new FormData(f).entries());
   if(!values.prompt.trim()||Object.values(values).some(s=>/[<>@]|https?:|www\.|(?:\d[\s()+./-]*){7}/iu.test(s))){
    feedback('Complète les consignes sans coordonnées, liens ni balises.',true);return;
   }
   return {...values,version:2,words:Number(values.words)};
  }
  async function serverJSON(path,input){
   const s=(await supabaseClient.auth.getSession())?.data?.session;
   if(!valid()||document.hidden||s?.user?.id!==user||!s?.access_token)throw Error('SESSION');
   const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),path.includes('plan')?110000:47000);
   const abort=()=>ctrl.abort();signal.addEventListener('abort',abort,{once:true});
   try{
    const r=await fetch(path,{method:'POST',redirect:'error',cache:'no-store',signal:ctrl.signal,
     headers:{'content-type':'application/json',authorization:'Bearer '+s.access_token},body:JSON.stringify(input)});
    await current(user);
    if(!valid())throw Error('SESSION');
    return r.ok?await r.json():{error:r.status===403?'denied':'check'};
   }finally{clearTimeout(timeout);signal.removeEventListener('abort',abort)}
  }
  async function exampleVoice(){
   const f=one('[data-form="writer"]');if(!f||!admin())return;
   const voice=voiceInput(f);if(!voice||!confirm('Tester ces consignes sur un exemple fictif avec OpenAI pour 0,01 $ US ?'))return;
   const out=one('#rc-example');out.textContent='Préparation de l’exemple…';
   const answer=await serverJSON('/api/facebook-draft',{style:'direction',requestId:crypto.randomUUID(),consent:true,
    writing:{sample:f.elements.example.value,language:'fr',intent:'normal',ordinal:0,voice}}).catch(()=>({}));
   out.textContent=answer.draft||fbError[answer.error]||'Exemple indisponible. Tes consignes restent modifiables.';
  }

  // Multi-channel inbox. One in-memory window, cleared on timeout, profile change or close.
  let deskMode='home',hub=emptyHub(),hubTimer,hubJob=0,hubHidden=false,hubPosition=0,hubCursor=null;
  function emptyHub(){return {page:'feed',rows:[],channel:'all',mode:'open',size:15,spacing:5,notice:'',until:0}}
  const deskActive=()=>!!google&&fbWorkspace()&&deskMode==='home'&&!reading;
  function dropHub(){
   clearTimeout(hubTimer);hubJob++;hub=emptyHub();hubHidden=false;hubCursor=null;
  }
  function markOff(){
   for(const r of hub.rows){r.approved=false;r.care=false}
  }
  const picked=()=>hub.rows.filter(r=>r.pick&&!r.queued);
  const hasDraft=()=>hub.rows.some(r=>r.text?.trim()&&!r.queued);
  function freshHub(clear=false){
   const scroll=one('#workspace')?.scrollTop||0;
   if(deskActive()&&!document.hidden&&!hubHidden){
    draw();const w=one('#workspace');if(w)w.scrollTop=clear?0:scroll;
   }
  }
  function expireHub(){
   dropHub();hub.notice='La lecture a expiré après dix minutes. Actualise les plateformes pour reprendre.';freshHub();
  }
  function hideHub(){
   if(!deskActive()||hubHidden)return;
   hubHidden=true;hubJob++;markOff();hubPosition=one('#workspace')?.scrollTop||0;
   const field=root.activeElement;
   hubCursor=field?.name==='rcText'?[field.dataset.idx,field.selectionStart,field.selectionEnd]:null;
   if(hub.pending){
    hub.notice=hub.pending==='send'?'Demande interrompue. Vérifie la file avant de poursuivre.':'Traitement interrompu. Les brouillons terminés sont conservés.';
    if(hub.pending==='send')hub.uncertain=true;
    hub.pending='';
   }
   draw();
  }
  async function restoreHub(epoch){
   if(!hubHidden||!deskActive())return;
   const snap=hub;
   if(snap.until){
    const ref=snap.rows.find(r=>r.channel==='facebook'&&r.x.ref)?.x.ref;
    const [g,f]=await Promise.all([snap.g?google.same(snap.g.attempt):true,ref?facebook('resume_view',{ref}):null]);
    if(document.hidden||epoch!==visibilityEpoch||hub!==snap)return;
    if(!g||snap.f&&!ref&&snap.rows.some(r=>r.channel==='facebook')||ref&&f?.stage!=='resumed'||Date.now()>=snap.until)return expireHub();
   }
   hubHidden=false;freshHub();one('#workspace').scrollTop=hubPosition;
   if(hubCursor){
    const [id,a,b]=hubCursor,el=one('[name=rcText][data-idx="'+id+'"]');
    el?.focus({preventScroll:true});el?.setSelectionRange(a,b);
   }
  }
  const qState={waiting:'Programmée',sending:'En cours',published:'Publiée',pending:'Modération',rejected:'Refusée',changed:'Avis modifié',denied:'Accès à vérifier',quota:'Limite atteinte',uncertain:'À vérifier',expired:'Expirée',cancelled:'Annulée'};
  const qErrors={unavailable:'La programmation n’est pas encore disponible. Tes textes sont conservés.',denied:'Vérifie les droits de ton profil.',changed:'Un avis a changé. Vérifie le fil avant de poursuivre.',stale:'Une référence a expiré. Actualise les avis.',duplicate:'Une réponse a déjà été programmée pour cet avis.',paused:'La file est en pause.',sensitive:'Confirme aussi la relecture des avis sensibles.',similar:'Deux réponses sont trop proches. Personnalise-les.',full:'File complète ou trop longue. Réduis le nombre de réponses ou le délai.',ai_limit:'Plafond IA atteint. Tu peux toujours écrire tes réponses.',busy_reply:'Une réponse existe déjà. Actualise le fil.'};
  const rcButton=(a,t,kind='lite',v='',disabled=false,icon='')=>btn('rc-'+a,t,icon,kind,String(v),disabled);
  const rcTime=s=>s?date(s):'';
  function channelCard(k){
   const g=k==='google',value=g?hub.g:hub.f,prior=g?null:fbSummary?.overview;
   const rows=hub.rows.filter(r=>r.channel===k);
   const count=value?rows.filter(r=>r.open&&!r.queued).length:prior?.open;
   const last=value?rcTime(hub.when):rcTime(prior?.checked_at);
   const scope=value?rows.length+(rows.length===1?' retour chargé':' retours chargés')+(g&&value.preview.total!=null?' sur '+value.preview.total:''):last?'Dernière lecture du '+last:'À actualiser';
   const label=g?'Avis Google':'Facebook';
   return `<section class="rc-source">
    <div class="rc-line"><div class="rc-symbol">${brand(k,27)}<h2>${label}</h2></div>
    ${g&&Number.isFinite(value?.preview.average)?'<span class="rc-rating">'+E(value.preview.average.toFixed(1).replace('.',','))+' / 5</span>':''}</div>
    <div class="rc-figure"><strong>${Number.isInteger(count)?count:'—'}</strong> ${g?'sans réponse':'à traiter'}</div>
    <div class="rc-line"><small>${E(hub[k+'Error']||scope)}</small>
    ${btn(g?'g-open':'fb-sync',g?'Ouvrir Google':'Actualiser Facebook',g?'arrow-right':'refresh-cw','lite','',!!hub.pending)}</div></section>`;
  }
  function rowLabel(r){
   const x=r.x;
   const rating=x.rating?ico('star',15)+' '+Number(x.rating)+'/5':x.opinion==='negative'?'Ne recommande pas':x.opinion==='positive'?'Recommande':'Commentaire';
   return `<div class="rc-by">${brand(r.channel,16)}<b>${channels[r.channel]}</b><span>${rating}</span><small>${rcTime(x.at)}</small></div>`;
  }
  const negative=r=>r.x.rating<=2&&!!r.x.rating||r.x.opinion==='negative'||r.x.brief?.tone==='déçu';
  const positive=r=>r.x.rating>=4||r.x.opinion==='positive'||r.x.brief?.tone==='satisfait';
  function visibleRows(){
   return hub.rows.filter(r=>(hub.channel==='all'||r.channel===hub.channel)&&
    ({open:r.open&&!r.queued,all:true,bad:negative(r),good:positive(r),draft:!!r.text&&!r.queued,check:r.check})[hub.mode]);
  }
  function hubFeed(){
   const list=visibleRows(),n=picked().length;
   const chooser=(name,options,v)=>`<select name="${name}" aria-label="${name==='rcChannel'?'Réseau':'Filtrer les avis'}">${Object.entries(options).map(([k,t])=>`<option value="${k}" ${v===k?'selected':''}>${t}</option>`).join('')}</select>`;
   return `<div class="rc-sources">${channelCard('google')}${channelCard('facebook')}</div>
    <section class="rc-sheet"><div class="rc-line rc-bar"><h2>Boîte commune</h2>
    <div class="rc-fields">${chooser('rcChannel',{all:'Tous les réseaux',google:'Google',facebook:'Facebook'},hub.channel)}
    ${chooser('rcMode',{open:'Sans réponse',bad:'Avis négatifs',good:'Avis positifs',draft:'Brouillons',check:'À vérifier',all:'Tous les retours'},hub.mode)}</div></div>
    ${hub.when?`<div class="rc-line rc-selection"><small>${list.length} affichés · ${n} sélectionnés sur 10</small><div class="rc-fields">
     ${rcButton('pick',n?'Désélectionner':'Sélectionner jusqu’à 10','bare','',!!hub.pending||!n&&!list.some(r=>r.can&&!r.queued))}
     ${rcButton('batch','Préparer les réponses'+(n?' ('+n+')':''),'primary','',!n||!!hub.pending)}</div></div>`:''}
    ${!list.length?`<div class="rc-zero">${ico('inbox',30)}<h3>${hub.pending?'Chargement des avis…':hub.when?'Aucun retour dans cette sélection':'Retrouve tes avis au même endroit'}</h3>
     <p>${hub.when?'Les filtres portent sur les avis chargés.':'« Tout actualiser » réunit les derniers avis Google et les commentaires et recommandations Facebook.'}</p></div>`:
     list.slice(0,hub.size).map(r=>`<div class="rc-entry ${negative(r)?'rc-low':''}">
       ${r.can&&!r.queued?`<input type="checkbox" aria-label="Sélectionner le retour ${r.i+1}" name="rcPick" data-idx="${r.i}" ${r.pick?'checked':''}>`:'<span></span>'}
       <div>${rowLabel(r)}<p class="rc-excerpt" dir="auto">${E(r.x.body||'Note sans commentaire')}</p>
       <small>${r.queued?'Programmée':r.text?'Brouillon':r.check?'À vérifier':r.open?r.can?'Sans réponse':'Réponse à traiter séparément':'Déjà traité'}</small></div>
       ${rcButton('open','Ouvrir','bare',r.i,!!hub.pending,'arrow-right')}</div>`).join('')}
     ${list.length>hub.size?rcButton('more','Afficher la suite'):''}</section>
     <small>${hub.when?'Lecture du '+rcTime(hub.when)+' · Les avis et brouillons restent dix minutes dans cet onglet. ':''}Pour les avis plus anciens, ouvre la plateforme concernée.</small>`;
  }
  function hubDraft(){
   const rows=picked(),approved=rows.filter(r=>r.approved&&(!negative(r)||r.care));
   const canSend=approved.length>0&&hub.queue?.ready&&!hub.queue?.paused&&!hub.uncertain&&!hub.pending;
   return `<div class="rc-line"><h2>${rows.length} réponse${rows.length>1?'s':''} à préparer</h2>
     ${rcButton('generate','Générer les textes manquants','primary','',!rows.some(r=>!r.text.trim())||!!hub.pending,'sparkles')}</div>
    <small>Vérifie chaque texte. Modifier une réponse annule sa validation. Les avis sensibles demandent une seconde lecture.</small>
    ${rows.map((r,j)=>`<section class="rc-sheet rc-review" id="rcdraft${r.i}">
     <div class="rc-line">${rowLabel(r)}${rcButton('remove','Retirer','bare',r.i,!!hub.pending)}</div>
     <p class="rc-copy" dir="auto">${E(r.x.body||'Note sans commentaire')}</p>
     <label>Réponse ${j+1} · ${E(r.source||'Texte libre')}<textarea name="rcText" rows="5" data-idx="${r.i}" maxlength="1200" autocomplete="off" dir="auto" ${hub.pending?'readonly':''}>${E(r.text)}</textarea></label>
     <div class="rc-fields">${Object.entries(rewrites).map(([k,t])=>rcButton('variant',t,'lite',r.i+'-'+k,!!hub.pending)).join('')}${r.prior?rcButton('undo','Rétablir mon texte','bare',r.i,!!hub.pending):''}</div>
     ${r.warning?tip(r.warning,'orange'):''}
     <label class="rc-check"><input type="checkbox" name="rcApprove" data-idx="${r.i}" ${r.approved?'checked':''} ${hub.pending?'disabled':''}>Je valide cette réponse pour ${channels[r.channel]}.</label>
     ${negative(r)?`<label class="rc-check rc-attention"><input type="checkbox" name="rcCare" data-idx="${r.i}" ${r.care?'checked':''} ${hub.pending?'disabled':''}>J’ai relu cette critique et vérifié les faits.</label>`:''}
    </section>`).join('')}
    <section class="rc-sheet rc-review"><div class="rc-line"><h2 id="rc-count">${approved.length} sur ${rows.length} validées</h2>
     <select name="rcDelay" aria-label="Intervalle de publication">${[5,10,15,30,60].map(n=>`<option value="${n}" ${hub.spacing===n?'selected':''}>Toutes les ${n} min</option>`).join('')}</select></div>
    <small>Première réponse dans environ deux minutes si la file est vide. Envois successifs même après fermeture de Safari. Expiration après douze heures.</small>
    ${!hub.queue?.ready?tip('Vérifie la programmation avant le premier envoi. Un contrôle à vide ne publie rien.')+rcButton('probe','Vérifier la programmation','lite','',!!hub.pending):hub.queue.paused?tip('La file est en pause.'):''}
    ${rcButton('approve','Programmer les réponses validées','primary','',!canSend,'clock')}</section>`;
  }
  function outboxView(){
   const q=hub.queue;if(!q)return `<div class="rc-zero">${hub.pending?'Vérification en cours…':'Lecture indisponible. Réessaie dans un instant.'}</div>`;
   const waiting=q.rows.filter(r=>['waiting','sending'].includes(r.state)),done=q.rows.filter(r=>r.finished);
   const sum=(states,k)=>q.stats.filter(r=>states.includes(r.state)&&(!k||k===r.channel)).reduce((n,r)=>n+r.n,0);
   const line=r=>`<div class="rc-line rc-order"><div>${brand(r.channel,18)} <b>${channels[r.channel]} · ${qState[r.state]||'À vérifier'}</b>
    <small>${r.spacing?'Lot · référence '+E(r.id.slice(0,6)):'Réponse directe'} · ${r.finished?rcTime(r.finished):q.paused?'Horaire suspendu':'Prévue vers '+rcTime(r.due)}</small></div>
    ${r.state==='waiting'?rcButton('cancel','Annuler','lite',r.id,!!hub.pending):''}</div>`;
   return `<section class="rc-sheet rc-review">
   <div class="rc-line"><h2>${q.paused?'File en pause':'File de publication'} · ${waiting.length}</h2><div class="rc-fields">
   ${rcButton('queue','Actualiser','bare','',!!hub.pending,'refresh-cw')}
   ${q.paused?rcButton('resume','Reprendre','primary','',!!hub.pending):rcButton('pause','Mettre en pause','lite','',!!hub.pending||!waiting.length)}</div></div>
   <small>Heure de Bruxelles · La pause concerne les deux réseaux et les envois qui n’ont pas encore commencé.</small>
   ${q.paused?tip('Contrôle les derniers résultats avant la reprise. Un envoi incertain ne sera pas rejoué.','orange'):''}
   ${waiting.map(line).join('')||'<p>Aucune réponse en attente.</p>'}
   ${!q.ready?rcButton('probe','Tester la programmation à vide','lite','',!!hub.pending):''}</section>
   <section class="rc-sheet rc-review"><h2>Publications · 30 derniers jours</h2>
    <div class="rc-totals">${[['Google',sum(['published'],'google')],['Facebook',sum(['published'],'facebook')],['En modération',sum(['pending'])],['À vérifier',sum(['changed','rejected','denied','quota','uncertain'])]].map(([k,n])=>`<div><strong>${n}</strong>${k}</div>`).join('')}</div>
    <small>Résultats au moment de l’envoi depuis cette mise à jour · 100 derniers événements, sans texte des clients.</small>
    ${done.slice(0,100).map(line).join('')||'<p>Aucun envoi enregistré.</p>'}</section>`;
  }
  function hubView(){
   if(hubHidden||document.hidden)return '<p class="rc-note">Vérification de tes accès…</p>';
   return `<section class="rc-hub">
    <div class="rc-line rc-top"><div><small>L’Union · Nivelles</small><h1>Relation client</h1></div>
    <div class="rc-fields">${rcButton('settings','Consignes IA','lite','',!!hub.pending,'settings-2')}
    ${hub.page==='feed'?rcButton('all','Tout actualiser','primary','',!!hub.pending,'refresh-cw'):rcButton('feed','Retour aux avis','lite','',!!hub.pending,'arrow-left')}</div></div>
    <div class="rc-switch">${[['feed','Vue d’ensemble'],['batch','Brouillons'+(picked().length?' · '+picked().length:'')],['queue','Programmation et historique']].map(([k,t])=>rcButton(k,t,k===hub.page?'primary':'bare','',!!hub.pending||k!=='feed'&&!allow('publish')||k==='batch'&&!picked().length)).join('')}</div>
    ${hub.notice?tip(hub.notice,'orange'):''}
    ${hub.pending?`<div class="rc-line rc-running" role="status"><span>${E(hub.status||'Vérification en cours…')}</span>${hub.pending==='ai'?rcButton('stop','Arrêter après ce texte','lite'):''}</div>`:''}
    ${hub.page==='feed'?hubFeed():hub.page==='batch'?hubDraft():outboxView()}
   </section>`;
  }

  function hubInput(el,input){
   const r=hub.rows[Number(el.dataset?.idx)];
   if(el.name==='rcText'&&r&&!hub.pending){
    if(input){
     r.text=el.value;r.approved=false;r.care=false;r.warning='';r.source='Modifiée';
     for(const c of el.closest('.rc-review').querySelectorAll('input[type=checkbox]'))c.checked=false;
     const b=one('[data-act=rc-approve]');if(b)b.disabled=true;
     const counter=one('#rc-count');
     if(counter)counter.textContent=picked().filter(y=>y.approved&&(!negative(y)||y.care)).length+' sur '+picked().length+' validées';
    }
    return;
   }
   if(input||hub.pending)return;
   if(el.name==='rcChannel'){hub.channel=el.value;hub.size=15}
   else if(el.name==='rcMode'){hub.mode=el.value;hub.size=15}
   else if(el.name==='rcDelay')hub.spacing=Number(el.value);
   else if(!r)return;
   else if(el.name==='rcPick'){
    if(el.checked&&picked().length>=10){el.checked=false;return feedback('Sélectionne dix avis à la fois.',true)}
    r.pick=el.checked;r.approved=false;r.care=false;
   }else if(el.name==='rcCare')r.care=el.checked;
   else if(el.name==='rcApprove'){
    if(el.checked&&(!r.text.trim()||new TextEncoder().encode(r.text.trim()).length>4096)){
     el.checked=false;return feedback('Écris un texte de moins de 4 096 octets.',true)
    }
    r.approved=el.checked;
   }
   freshHub();
  }
  async function queueCall(action,id){
   if(['probe','schedule','resume'].includes(action))return serverJSON('/api/reply-plan',action==='schedule'?id:{action,confirmed:true});
   const {data:result,error}=await supabaseClient.functions.invoke('stopflow-replies',{body:{action,id,confirmed:action!=='list'},signal});
   if(error||!result)throw Error('check');
   return result;
  }
  function duplicateText(r){
   const words=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\d]+/gu,' ').trim().split(' ');
   const pairs=x=>new Set(x.slice(1).map((w,i)=>x[i]+' '+w));
   const a=words(r.text),l=pairs(a);
   return picked().some(y=>{
    if(y===r||!y.text.trim())return false;
    const b=words(y.text),m=pairs(b);
    return a.join(' ')===b.join(' ')||Math.min(a.length,b.length)>=6&&2*[...l].filter(k=>m.has(k)).length/(l.size+m.size)>=0.8;
   });
  }
  async function hubTask(a,v){
   if(!deskActive()||hubHidden||document.hidden||!allow('publish')&&!['all','feed','open','more','settings'].includes(a))return;
   if(a==='stop'){hub.cancel=true;hub.status='Arrêt demandé. Le texte en cours sera conservé.';return freshHub()}
   if(hub.pending)return;
   const [id,intent]=v.split('-'),r=hub.rows[Number(id)];
   const snap=hub;
   if(hub.until&&Date.now()>=hub.until)return expireHub();
   if(a==='settings'){if(!discard())return;section='instructions';return go('settings')}
   if(a==='feed'){hub.page='feed';return freshHub(true)}
   if(a==='more'){hub.size+=25;return freshHub()}
   if(a==='pick'){
    const clear=picked().length;
    if(clear){for(const x of hub.rows)x.pick=false;markOff()}
    else for(const x of visibleRows().filter(x=>x.can&&!x.queued).slice(0,10))x.pick=true;
    return freshHub();
   }
   if(a==='open'&&r){
    if(hub.rows.some(y=>y!==r&&y.text.trim()&&!y.queued)&&!confirm('Quitter la sélection et effacer les autres brouillons ?'))return;
    const p=hub.g,f=hub.f,when=hub.when;
    if(r.channel==='google'){google.adopt(p,r.key,when,r.text);deskMode='detail'}
    else{
     lastRead=when;deskMode='detail';
     reading={type:'all',mode:fbBucket(r.x),page:f.page,id:f.id,preview:f.preview,replies:f.replies,selectedKey:r.key,detail:true};
     if(r.text&&r.can)reading.edit={item:r.x,body:r.text,review:r.review,warning:'',ticket:''};
    }
    dropHub();draw();return;
   }
   if(a==='remove'&&r){
    r.pick=false;r.approved=false;r.care=false;r.text='';r.prior='';
    if(!picked().length)hub.page='feed';return freshHub();
   }
   if(a==='undo'&&r){r.text=r.prior;r.prior='';r.approved=false;r.care=false;r.source='Restauré';r.warning='';return freshHub()}
   const seq=++hubJob,live=()=>valid()&&!document.hidden&&deskActive()&&snap===hub&&hubJob===seq&&!hubHidden;
   const busyHub=(kind,s)=>{hub.pending=kind;hub.status=s;hub.notice='';freshHub()};
   const ensure=x=>{if(x?.error)throw Error(x.error);return x};
   const queue=async()=>{const q=ensure(await queueCall('list'));if(live()&&q.stage==='queue')hub.queue=q};
   try{
    if(a==='all'){
     if(hasDraft()&&!confirm('Actualiser et effacer les brouillons de cette lecture ?'))return;
     cancelSummary();busyHub('read','Lecture de Google et Facebook…');
     const when=Date.now();
     const [g,f]=await Promise.all([google.collect().catch(()=>null),facebook('preview').catch(()=>null)]);
     if(!live())return;
     if(!g?.preview&&!f?.preview){
      hub.notice='Échec de l’actualisation. '+(hub.when?'La dernière lecture est conservée. ':'')+'Vérifie les connexions dans Intégrations.';return;
     }
     clearTimeout(hubTimer);
     Object.assign(hub,emptyHub(),{when,g:g?.preview?g:null,f:f?.preview?f:null,until:when+600000,googleError:'',facebookError:''});
     const add=(channel,x,key,review,open,check,can)=>hub.rows.push({channel,x,key,review,open,check,can:!!(allow('publish')&&can&&open&&x.ref&&x.canDraft!==false),text:'',pick:false});
     if(hub.g)hub.g.preview.items.forEach((x,i)=>add('google',x,i,true,x.state==='none',!['none','published'].includes(x.state),hub.g.renewable&&!x.incomplete));
     else hub.googleError='Google indisponible · vérifier la connexion';
     if(hub.f){
      lastRead=when;
      rememberSummary({stage:'connected',overview:f.overview,page:f.page,replies:f.replies});
      fbRows(f.preview).forEach(({item:x,key,review})=>add('facebook',x,key,review,fbBucket(x)==='open',fbBucket(x)==='uncertain',f.replies&&x.canReply));
      if(f.preview.problems?.some(Boolean))hub.facebookError='Lecture partielle · ouvrir Facebook';
     }else hub.facebookError=f?.error==='slow'?'Patiente quelques secondes':'Facebook indisponible · vérifier la connexion';
     hub.rows.sort((a,b)=>(negative(b)&&b.open?1:0)-(negative(a)&&a.open?1:0)||fbStamp(b.x.at)-fbStamp(a.x.at));
     hub.rows.forEach((x,i)=>x.i=i);
     if(!hub.rows.some(x=>x.open))hub.mode='all';
     hubTimer=setTimeout(expireHub,Math.max(1,hub.until-Date.now()));
    }else if(a==='batch'||a==='queue'){
     if(a==='batch'&&!picked().length)return;
     hub.page=a;busyHub('list','Vérification de la file…');freshHub(true);await queue();
    }else if(['probe','pause','resume','cancel'].includes(a)){
     if(a!=='probe'&&!confirm(({pause:'Suspendre tous les prochains envois ?',resume:'Reprendre les envois déjà approuvés ?',cancel:'Annuler cet envoi programmé ?'})[a]))return;
     busyHub('queue',a==='probe'?'Test à vide, aucune publication…':'Mise à jour de la file…');
     const result=ensure(await queueCall(a,v));if(!live())return;
     if(a==='probe'){
      for(let i=0;i<8&&live();i++){
       await new Promise(resolve=>setTimeout(resolve,1500));if(!live())return;
       await queue();if(hub.queue?.ready)break;
      }
      if(live())hub.notice=hub.queue?.ready?'Programmation vérifiée. Aucune réponse envoyée.':'Contrôle en cours. Actualise la file dans un instant.';
     }else hub.queue=result;
    }else if(a==='generate'||a==='variant'){
     const list=a==='variant'&&r?[r]:picked().filter(x=>!x.text.trim());
     if(!list.length||!confirm('Créer '+list.length+' proposition(s) à partir des thèmes et des consignes avec OpenAI ? Réservation maximale de '+(list.length/100).toFixed(2).replace('.',',')+' $ US. Rien ne sera publié.'))return;
     hub.cancel=false;
     for(const [j,x] of list.entries()){
      if(!live()||hub.cancel)break;
      busyHub('ai','Rédaction de la réponse '+(j+1)+' sur '+list.length+'…');
      const arg={ref:x.x.ref,style:'direction',variant:((x.variant||0)+j)%3,requestId:crypto.randomUUID(),consent:true,
       writing:writingOptions(x.x,intent||'normal',picked().indexOf(x)),...(x.channel==='google'?{channel:'google',attempt:hub.g.attempt}:{})};
      const ans=await serverJSON('/api/facebook-draft',arg);if(!live())return;
      if(!ans?.draft){x.warning=qErrors[ans?.error]||'Aucune proposition retenue. Ton texte est conservé.';if(ans?.error==='ai_limit')break;continue}
      x.prior=x.text;x.text=ans.draft;x.source=ans.source==='maison'?'Proposition maison':'Proposition IA';
      x.variant=(x.variant||0)+1;x.approved=false;x.care=false;
      x.warning=duplicateText(x)?'Formulation proche d’une autre réponse. Personnalise ce texte.':'';
     }
    }else if(a==='approve'){
     const rows=picked().filter(r=>r.approved&&(!negative(r)||r.care));
     if(!rows.length||hub.uncertain||!hub.queue?.ready||hub.queue.paused)return;
     if(rows.some(duplicateText))throw Error('similar');
     if(!confirm('Programmer ces '+rows.length+' réponses publiques relues, à '+hub.spacing+' min d’intervalle, même si tu fermes Safari ? Les autres brouillons ne seront pas envoyés.'))return;
     busyHub('send','Vérification des avis et des autorisations…');
     const response=ensure(await queueCall('schedule',{action:'schedule',confirmed:true,spacing:hub.spacing,items:rows.map(x=>({
       channel:x.channel,text:x.text.trim(),ref:x.x.ref,approved:true,care:!!x.care,...(x.channel==='google'?{attempt:hub.g.attempt}:{})
     }))}));
     if(!live())return;
     if(response.stage!=='queued'||response.ids?.length!==rows.length)throw Error('check');
     rows.forEach((x,j)=>{x.queued=response.ids[j];x.pick=false;x.text='';x.prior=''});
     hub.page='queue';hub.notice=rows.length+' réponse(s) programmée(s). Vérifie les résultats dans l’historique.';
     await queue();
    }
   }catch(e){
    if(!live())return;
    if(hub.pending==='send'&&!qErrors[e.message])hub.uncertain=true;
    hub.notice=qErrors[e.message]||(hub.uncertain?'Résultat à vérifier dans la file. Aucun renvoi automatique.':'Action indisponible. Tes textes sont conservés.');
   }finally{if(live()){hub.pending='';freshHub()}}
  }

  signal.addEventListener('abort',dropHub,{once:true});
  function reception(){
   if(deskActive())return hubView();
   if(google?.active())return google.inbox(fbReadable(fbSummary));
   const p=reading?.preview,s=fbSummary?.overview,linked=fbSummary?.stage==='connected'||!!p;
   const waiting=!!reading?.pending,rows=p?fbRows(p):[];
   const checking=!!summaryJob&&!reading,canRefresh=linked||!fbSummary||fbSummary.error==='offline';
   const group=reading?.type||'all',mode=reading?.mode||'open';
   const groupRows=group==='all'?rows:rows.filter(r=>r.lane===group);
   const shown=groupRows.filter(r=>fbBucket(r.item)===mode);
   const focus=shown.find(r=>r.key===reading.selectedKey)||shown[0];
   if(focus)reading.selectedKey=focus.key;
   const count=p?fbTotals(groupRows):s?{...s,handled:s.ignored}:{};
   const tabs=Object.entries(fbModes).filter(([k])=>k!=='uncertain'||count[k]||k===mode)
    .map(([k,t])=>`<button type="button" class="tab" data-act="fb-mode" data-v="${k}" aria-pressed="${k===mode}" ${waiting||checking?'disabled':''}>${t}${count[k]?'<b class="number">'+E(count[k])+'</b>':''}</button>`).join('');
   const picker=`<div class="select">${ico('list-filter',18)}<select name="fbType" aria-label="Type de retour" ${!p?'disabled':''}>${Object.entries(fbTypes).filter(([k])=>!p?.history||k!=='messages').map(([k,t])=>`<option value="${k}" ${k===group?'selected':''}>${t}</option>`).join('')}</select>${ico('down',16)}</div>`;
   const hint=waiting?reading.pending:checking?'Chargement des compteurs…':!fbSummary?'Actualisation manuelle':!linked?(fbSummary?.error?'Connexion à vérifier':'Page à connecter'):
    (p||s?.checked_at?'Dernière lecture · '+fbDate(p?lastRead:s.checked_at):'Actualisation manuelle')+
    ((reading?.replies??fbSummary?.replies)&&allow('publish')?'':' · Lecture seule');
   const reload=p?.history?btn('fb-history','Retour à la réception','arrow-left','btn primary','0'):canRefresh?btn('fb-sync',waiting?'Actualisation…':'Actualiser Facebook','refresh-cw','btn primary','',waiting):
    btn('page','Voir les intégrations','integrate','btn primary','settings');
   const head=`<div class="rc-heading"><div><h1>${p?.history?'Avis plus anciens · Page '+(p.history+1):'Boîte de réception'}</h1><p class="source">${brand('facebook',19)}Facebook · ${E(hint)}</p></div>${google&&!reading?.edit&&!p?.history?'<div class="g-actions">'+reload+google.shortcut()+'</div>':reload}</div>`;
   const blank=waiting?empty(reading.pending):checking?empty('Chargement du dernier relevé…'):
    fbSummary?.error==='offline'?empty('Compteurs indisponibles','Tu peux réessayer avec Actualiser Facebook.'):
    !linked&&fbSummary?empty('Facebook','Vérifie la connexion dans Intégrations.'):
    !fbSummary?empty('Actualise Facebook pour lire les retours'):
    !p?empty('Actualise Facebook pour lire les retours','Les compteurs portent sur les retours reçus à la dernière actualisation.'):
    empty('Aucun retour dans cette sélection',group!=='all'?'Essaie « Tous les types ».':count.uncertain&&mode!=='uncertain'?'Consulte aussi les retours à vérifier.':'');
   const contents=focus?`<div class="sidebyside"><div class="fb-list" role="group" aria-label="Retours du plus récent au plus ancien">${shown.map(r=>fbLine(r,r===focus)).join('')}</div>${fbDetail(focus)}</div>`:blank;
   return `<div class="rc-reception ${waiting?'fb-loading':''} ${focus&&reading.detail?'reading':''}">
     ${head}${p?fbWarnings(p):reading?.error?row(tip(reading.error,'orange')+btn('page','Intégrations','integrate','lite','settings')):''}
     <section class="surface mailbox"${checking?' aria-busy="true"':''}>${linked?'<div class="bar"><div class="tabs" role="group" aria-label="Statut">'+tabs+'</div>'+picker+'</div>':''}${contents}</section>
     ${fbHistory(p)}</div>`;
  }
  // Les onglets et le filtre ne font que parcourir la lecture déjà demandée.
  function changeView(next){
   if(!fbWorkspace()||reading?.pending)return;
   reading={...reading,edit:null,detail:false,selectedKey:null,...next};
   draw();
  }
  // Compteurs de StopFlow uniquement. Ils ne survivent ni au module ni à un changement de droits.
  function cancelSummary(){
   if(!summaryJob)return;
   summaryJob.cancelled=true;summaryJob.ctrl.abort();summaryJob=null;
  }
  function rememberSummary(value){
   cancelSummary();
   fbSummary=value;summaryAt=fbReadable(value)?performance.now():0;
  }
  function loadFbSummary(){
   if(!fbAllowed()){rememberSummary(null);return}
   if(summaryAt&&performance.now()-summaryAt<30000)return;
   if(summaryJob)return summaryJob.promise;
   const job=summaryJob={ctrl:new AbortController()};
   job.promise=facebook('overview',{},job.ctrl).then(value=>{
    if(!valid()||summaryJob!==job)return;
    summaryJob=null;rememberSummary(value);
   }).catch(e=>{
    if(summaryJob!==job)return;
    summaryJob=null;throw e;
   });
   return job.promise;
  }
  function openInbox(){
   const request=loadFbSummary();
   draw();
   if(!request)return;
   if(deskActive()){
    const initial=hub;
    void request.then(()=>{
     if(valid()&&initial===hub&&deskActive()&&!hub.when&&!hub.pending&&hub.page==='feed')freshHub();
    }).catch(()=>{if(valid()&&initial===hub)stop()});
    return;
   }
   const job=summaryJob,target=one('.rc-reception');
   // Ne pas reconstruire la navigation ou le bouton sous le doigt pendant un clic.
   void request.then(()=>{
    if(!valid()||!fbWorkspace()||reading||job.cancelled||!target.isConnected)return;
    const next=document.createElement('template');next.innerHTML=reception();
    const update=selector=>target.querySelector(selector).replaceWith(next.content.querySelector(selector));
    update('.rc-heading .source');update('.mailbox');
    if(target.querySelector('.rc-heading button').dataset.act!==next.content.querySelector('.rc-heading button').dataset.act)
     update('.rc-heading button');
    const nav=one('nav [data-v="desk"]'),count=fbSummary?.overview?.open;
    nav.querySelector('.number')?.remove();
    if(count){
     const badge=document.createElement('b');badge.className='number';badge.textContent=count;nav.append(badge);
    }
   }).catch(()=>{if(valid()&&!job.cancelled)stop()});
  }
  async function syncFbSummary(){
   dropHub();deskMode='detail';
   google?.leave();
   if(!fbAllowed()||document.hidden||!(screen==='desk'||(screen==='settings'&&section==='connections')))return;
   if(screen!=='desk'){
    if(!fbReadable(data))return;
    screen='desk';selected=null;filters={};
    if(!fbReadable(fbSummary)){rememberSummary({stage:'connected',page:data.page,replies:data.replies});summaryAt=0}
    data=null;
   }
   return readFacebook();
  }
  const fbBucket=x=>({unverified:'uncertain',handled:'handled',published:'done',manual:'done',sending:'uncertain',unknown:'uncertain'})[x.replyState]||'open';
  const fbCanWork=x=>fbBucket(x)==='open'||x.replyState==='unverified';
  const fbCanSend=d=>fbBucket(d.item)==='open'&&allow('publish')&&reading?.replies&&d.item.canReply===true&&!!d.item.ref;
  const fbPublicPage=(id,review)=>/^\d{4,24}$/.test(id)?'<a href="https://www.facebook.com/'+id+(review?'/reviews/':'/')+'" rel="noopener noreferrer" target="_blank" referrerpolicy="no-referrer">Ouvrir Facebook '+ico('external-link',16)+'</a>':'';
  const fbIncomplete=x=>x.truncated?'Texte coupé. Vérifie le message complet sur Facebook.':'Facebook n’a fourni ni texte ni évaluation.';
  function fbActions(x,key,review){
   if(reading.notice)return '';
   const b=fbBucket(x);
   if(b==='uncertain'&&x.replyState!=='unverified')return tip('Envoi à vérifier sur Facebook. Un deuxième envoi est bloqué.','orange')+row(fbPublicPage(reading.id,review));
   if(x.replyState==='published'){
    if(x.thread?.status==='page')return '';
    return row(ico('circle-check',20)+'Réponse publiée sur Facebook','respond rc-published')+
     (x.thread?'<small>Le texte de la réponse n’est pas disponible dans cette lecture.</small>':'');
   }
   if(!fbCanWork(x))return row(badge(b==='handled'?'Ignoré':'Traité',b==='handled'?'grey':'green')+
    (x.ref?btn('fb-item-reopen','Remettre à traiter','rotate-ccw','lite',key):''),'respond');
   const manual=x.ref?menu('Classement du retour',btn('fb-item-manual','Déjà traité ailleurs','check','menurow',key)):'';
   return (x.thread?.status==='clear'&&x.replyState==='open'?'<small class="thread-clear">Aucune réponse de la Page visible lors de cette lecture.</small>':'')+
    (x.replyState==='refused'?tip('Facebook a refusé la réponse. Vérifie les droits de la Page.','orange'):'')+
    row((x.canDraft===false?fbPublicPage(reading.id,review):btn('fb-item-write',!x.canReply?'Préparer une réponse':'Répondre','reply','btn primary',key))+
     (x.ref?btn('fb-item-ignore','Ignorer','','bare text',key):'')+'<span class="spacer"></span>'+manual,'respond');
  }
  function fbAssistant(d){
   if(!d.item.ref)return '';
   const context=d.item.brief;
   const points=Array.isArray(context?.points)?context.points.slice(0,4):[];
   const topics=points.length?points:Array.isArray(context?.tags)?context.tags.slice(0,4):[];
   const brief=context?'<small>'+E([context.tone,...topics].filter(Boolean).join(' · '))+'</small>':'';
   const style=select('fbStyle','Style',{direction:'Direction · je',naturel:'Chaleureux · nous',court:'Court · nous',posé:'Professionnel · nous'},d.style||'direction');
   return '<details class="fb-assist"><summary>'+ico('settings-2',16)+'Options de rédaction '+ico('down',16)+'</summary>'+
    row(style+'<span class="another" '+(d.body.trim()?'':'hidden')+'>'+btn('fb-item-ai','Générer une autre réponse','sparkles','lite')+'</span>')+brief+
    '<small>Pour générer, OpenAI reçoit des indications sans le texte du client. Pour corriger, seul ton brouillon est envoyé après ton accord. Chaque demande IA réserve 0,01 $ US.</small></details>';
  }
  function fbEditor(){
   const {edit:d,page,id}=reading,can=fbCanSend(d),has=!!d.body.trim();
   const warning=d.warning?tip(d.warning,'orange'):'';
   const as=page||'la Page';
   if(d.ticket)return '<div class="write fb-editor"><h3>Vérifier la réponse</h3>'+warning+
    '<p class="quote" dir="auto">'+E(d.body)+'</p>'+
    checkBox('fbApprove','Je valide cette réponse publique au nom de '+as+'.',false)+
    row(btn('fb-item-publish','Publier sur Facebook','check','primary btn','',true)+btn('fb-item-edit','Modifier','','bare text'),'confirmBtns')+'</div>';
   const size=Math.max(6,Math.min(15,d.body.split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/54)),1)));
   const field=`<textarea id="fbText" name="fbText" rows="${size}" maxlength="1200" autocomplete="off" placeholder="Écris ta réponse…" ${d.proposal?'readonly':''}>${E(d.body)}</textarea>`;
   if(d.proposal)return '<div class="write fb-editor"><label for="fbText">Mon texte original</label>'+warning+field+
    '<div class="rc-proposal"><b>Correction proposée</b><p class="quote">'+E(d.proposal)+'</p><small>Vérifie le sens, les noms et les chiffres. Rien n’a été publié.</small></div>'+
    row(btn('fb-item-apply','Appliquer la correction','check','primary')+btn('fb-item-keep','Garder mon texte','','bare text'))+'</div>';
   const help=!allow('publish')?'Ton profil ne permet pas de publier depuis StopFlow.':
    !reading.replies?'Lecture seule. Tu peux demander les droits dans Intégrations sans rien publier.':
    d.item.replyState==='unverified'?'Tu peux préparer et copier ton texte. Vérifie la discussion avant de répondre sur Facebook.':
    d.review?'Facebook ne fournit pas de fil accessible pour cet avis. Copie le texte avant d’ouvrir Facebook.':
    'Facebook n’a pas confirmé le droit de répondre à ce commentaire. Tu peux copier ton texte.';
   const allowGrant=!reading.replies&&reading.offersReplies&&allow('publish');
   const revision=d.generated||d.corrected?row('<span class="grow">'+(d.corrected?'Texte corrigé · à relire':d.house?'Proposition maison · à relire':'Brouillon IA · à relire')+'</span>'+
    (d.house&&d.alternatives?.length?btn('fb-item-local','Variante sans frais','refresh-cw','bare'):'')+
    (d.history?.length?btn('fb-item-undo','Rétablir mon texte','rotate-ccw','bare'):'') ,'revision'):'';
   const ai=d.item.ref?btn(has?'fb-item-proof':'fb-item-ai',has?'Corriger mon texte':'Générer une réponse','sparkles','ai'):'';
   const actions=can?btn('fb-item-review','Relire avant publication','','btn primary','',!has):
    btn('fb-item-copy','Copier la réponse','copy','lite')+fbPublicPage(id,d.review);
   return `<div class="write fb-editor">
    <div class="topwrite"><label for="fbText">Ta réponse</label>${ai}</div>
    ${warning}${field}${revision}${fbAssistant(d)}${d.item.ref&&d.item.canDraft!==false?rewriteTools('fb-item-polish'):''}
    ${can?'':tip(help)+(allowGrant?btn('fb-enable','Gérer les droits Facebook','settings-2','lite'):'')}
    ${row(actions+btn('fb-item-back','Fermer','','bare text'),'buttons')}
    <small>${can?'Réponse publique au nom de '+E(as)+'. ':''}Brouillon temporaire. Copie-le avant de quitter la réception ou de recharger la page.${can?btn('fb-item-copy','Copier','copy','bare'):''}</small>
   </div>`;
  }
  function updateDraftTools(){
   const has=!!reading.edit.body.trim(),ai=one('button.ai');
   const review=one('[data-act="fb-item-review"]'),other=one('.another');
   if(review)review.disabled=!has;
   if(other)other.hidden=!has;
   if(!ai||ai.dataset.act===(has?'fb-item-proof':'fb-item-ai'))return;
   const label=has?'Corriger mon texte':'Générer une réponse';
   ai.dataset.act=has?'fb-item-proof':'fb-item-ai';
   ai.setAttribute('aria-label',label);
   ai.innerHTML=ico('sparkles')+label;
  }
  // One short, in-memory history per editor. No review or draft in storage.
  function rememberDraft(d){
   if(!d.body.trim())return;
   const {body,generated,house,alternatives,draftStyle,original,corrected}=d;
   d.history=[...(d.history||[]),{body,generated,house,alternatives,draftStyle,original,corrected,style:draftStyle||d.style}].slice(-4);
  }
  async function fbDraft(d,live,proofread=false,intent='normal'){
   if(d.ticket||d.proposal||!d.item.ref||d.item.canDraft===false||!live())return;
   const style=one('[name="fbStyle"]')?.value||'direction';
   const text=d.body.trim();
   if(proofread){
    if(!text)return feedback('Écris ta réponse avant de la corriger.',true);
    const copied=[d.item.body,d.item.post].some(t=>t&&t.trim().length>12&&text.toLowerCase().includes(t.trim().toLowerCase()));
    if(copied||/[<>@]|(?:https?|ftp):|www\.|(?:\d[\s()+./-]*){7}/iu.test(text))return feedback('Retire les coordonnées, les liens ou les extraits du client avant la correction.',true);
   }
   const wording=proofread?'Envoyer ton brouillon à OpenAI pour corriger les fautes, en gardant ton style ? Vérifie qu’il ne contient aucune donnée personnelle. Tu pourras comparer les deux versions.':d.body.trim()?'Générer une nouvelle réponse et remplacer ton texte si elle réussit ?':'Générer un brouillon avec OpenAI ?';
   if(!confirm(wording+' Une réserve de 0,01 $ sera décomptée du plafond mensuel. Rien ne sera publié.'))return;
   const variant=d.lastStyle===style?((d.variant||0)+1)%3:0;
   d.style=style;
   const {data:sessionInfo}=await supabaseClient.auth.getSession();
   const session=sessionInfo?.session;
   if(!live()||reading?.edit!==d)return;
   if(!session?.access_token||session.user?.id!==user)throw Error('SESSION');
   feedback(proofread?'Correction du texte…':'Rédaction du brouillon…');
   let answer;
   const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),46000);
   const abort=()=>ctrl.abort();signal.addEventListener('abort',abort,{once:true});
   try{
    const r=await fetch('/api/facebook-draft',{method:'POST',redirect:'error',cache:'no-store',signal:ctrl.signal,
     headers:{'content-type':'application/json',authorization:'Bearer '+session.access_token},
     body:JSON.stringify({ref:d.item.ref,...(proofread?{operation:'proofread',text}:{style,variant,writing:writingOptions(d.item,intent)}),requestId:crypto.randomUUID(),consent:true})});
    if(r.status===401||r.status===403)answer={error:'denied'};
    else if(r.ok)answer=await r.json();
    else if(proofread&&r.status===400)answer={error:'correction_unsafe'};
   }catch{/* Une génération interrompue ne doit jamais être relancée automatiquement. */}
   finally{clearTimeout(timeout);signal.removeEventListener('abort',abort)}
   if(!live()||reading?.edit!==d)return;
   await current(user);
   if(!live()||reading?.edit!==d)return;
   if(typeof answer?.draft!=='string'||!answer.draft.trim()||answer.draft.length>1200){
    d.warning=fbError[answer?.error]||fbError.ai_unavailable;return fbRedraw();
   }
   if(d.body.trim()!==text){d.warning='Ton brouillon a changé. La suggestion a été écartée.';return fbRedraw()}
   if(proofread){
    if(answer.source!=='correction'){d.warning=fbError.correction_unsafe;return fbRedraw()}
    d.warning=answer.warning?'Le seuil d’alerte du budget IA est atteint.':'';
    if(answer.draft.trim()===text){message='Aucune correction proposée. Ton texte est conservé.';return fbRedraw()}
    d.proposal=answer.draft.trim();return fbRedraw();
   }
   rememberDraft(d);
   d.corrected=false;d.body=answer.draft.trim();d.original=d.body;d.draftStyle=style;d.generated=true;
   d.alternatives=answer.source==='maison'&&Array.isArray(answer.alternatives)?
    [...new Set(answer.alternatives.slice(0,2).filter(t=>typeof t==='string'&&t.trim()&&t.length<=1200&&t!==d.body))]:[];
   d.house=answer.source==='maison';d.lastStyle=style;d.variant=variant;
   d.warning=answer.warning?'Le seuil d’alerte du budget IA est atteint. Consulte Coûts et alertes.':'';
   fbRedraw();
  }
  function fbRedraw(){
   const position=one('#workspace')?.scrollTop||0;
   draw();one('#workspace').scrollTop=position;
   const editor=one('.fb-editor');
   if(editor&&!document.hidden)requestAnimationFrame(()=>{
    if(!editor.isConnected||document.hidden)return;
    const field=one('#fbText:not([readonly])');
    if(field)field.focus({preventScroll:true});
    editor.scrollIntoView({block:'nearest'});
   });
  }
  const beforeSendError=error=>['already_answered','thread_unverified','stale','changed','engagement','permissions','expired','slow','denied','provider','invalid','no_thread'].includes(error);
  function showReplyResult(d,result){
   d.ticket='';delete d.sending;
   if(beforeSendError(result.error)){
    if(['no_thread','already_answered','thread_unverified'].includes(result.error))d.item.canReply=false;
    if(['already_answered','thread_unverified'].includes(result.error)){
     d.item.replyState='unverified';d.item.thread={status:result.error};
     reading.mode='uncertain';
    }
    d.warning=fbError[result.error];return fbRedraw();
   }
   if(result.state==='refused'){
    d.item.replyState='refused';d.warning='Facebook a refusé la réponse. Vérifie les droits de la Page avant de réessayer.';return fbRedraw();
   }
   const state=['published','manual','handled','sending'].includes(result.state)?result.state:'unknown';
   d.item.replyState=state;delete reading.edit;
   // Confirmer le classement sur le retour lui-même, sans réactiver l’envoi.
   reading.mode=fbBucket(d.item);reading.detail=true;
   fbRedraw();
   if(state==='published')feedback('Facebook a confirmé la publication de la réponse. Ce retour est dans « Traités ».');
   else if(state==='manual'||state==='handled')feedback('Le classement de ce retour a changé. Vérifie le fil avant de répondre.',true);
   else feedback('Envoi non confirmé. Ne renvoie rien. Vérifie le fil sur Facebook puis consulte « À vérifier ».',true);
  }
  async function fbItem(act,v){
   if(!fbWorkspace()||!reading?.preview||reading.notice||document.hidden)return;
   const source=reading,validView=()=>valid()&&!document.hidden&&source===reading&&fbWorkspace();
   const d=reading.edit;
   if(!d){
    const [key,index]=v.split('-'),review=key==='r';
    const item=source.preview[review?'reviews':'comments']?.[Number(index)];
    if(v!==source.selectedKey||!item||!['r','c'].includes(key))return;
    if(act==='write'&&item.canDraft!==false&&fbCanWork(item)){
     source.detail=true;source.edit={item,review,body:'',ticket:'',warning:''};return fbRedraw();
    }
    const op=({ignore:'reply_done',manual:'reply_manual',reopen:'reply_reopen'})[act];
    if(!op||!item.ref||(act==='reopen'?!['handled','manual'].includes(item.replyState):!fbCanWork(item)))return;
    const answer=await facebook(op,{ref:item.ref});
    if(!validView())return;
    if(!['manual','handled','open','unverified'].includes(answer.state)){
     feedback(fbError[answer.error]||'Classement non confirmé. Actualise Facebook.',true);return;
    }
    item.replyState=answer.state;source.detail=false;source.selectedKey=null;
    const scroll=one('#workspace').scrollTop;
    message=({handled:'Ignoré dans StopFlow. Rien n’a été masqué sur Facebook.',manual:'Marqué comme traité dans StopFlow.',open:'Remis à traiter.',unverified:'Remis dans « À vérifier ».'})[answer.state];
    draw();one('#workspace').scrollTop=scroll;return;
   }
   if(d.proposal&&act!=='back'){
    if(act==='apply'){
     rememberDraft(d);
     d.body=d.original=d.proposal;d.corrected=true;d.house=d.generated=false;d.alternatives=[];d.draftStyle=d.style;
    }else if(act!=='keep')return;
    delete d.proposal;return fbRedraw();
   }
   if(act==='polish'&&Object.hasOwn(rewrites,v))return fbDraft(d,validView,false,v);
   if(act==='ai'||act==='proof')return fbDraft(d,validView,act==='proof');
   if(act==='local'&&!d.ticket&&d.house&&d.alternatives?.length){
    if(d.body!==d.original&&!confirm('Remplacer tes modifications par une variante maison du même style ? Tu pourras rétablir ton texte.'))return;
    rememberDraft(d);
    const [next,...rest]=d.alternatives;
    d.alternatives=rest;d.body=next;d.original=next;d.style=d.draftStyle;
    return fbRedraw();
   }
   if(act==='undo'&&!d.ticket&&d.history?.length){
    if(d.body!==d.original&&!confirm('Revenir au texte précédent et annuler tes modifications ?'))return;
    Object.assign(d,d.history.pop());d.warning='';return fbRedraw();
   }
   if(act==='back'){if(discard()){delete source.edit;draw()}return}
   if(act==='edit'){d.ticket='';d.warning='';return fbRedraw()}
   if(act==='copy'){
    if(!d.body.trim())return feedback('Écris ta réponse avant de la copier.',true);
    try{await navigator.clipboard.writeText(d.body);if(validView())feedback('Réponse copiée. Aucun envoi.')}
    catch{if(validView())feedback('Sélectionne le texte pour le copier.',true)}
    return;
   }
   if(!fbCanSend(d)||!['review','publish'].includes(act))return;
   const post=act==='publish';
   if(post?(!d.ticket||!one('[name="fbApprove"]')?.checked):!!d.ticket)return;
   if(!post)d.body=d.body.trim();
   if(!d.body||d.body.length>1200)return feedback('Écris une réponse de 1 à 1 200 caractères.',true);
   feedback(post?'Envoi en cours…':'Vérification de la réponse…');
   const request=facebook(post?'reply_publish':'reply_review',post?
    {message:d.body,ticket:d.ticket,confirm:true}:{message:d.body,ref:d.item.ref});
   if(post)d.sending=request;
   const r=await request;
   if(!validView()||source.edit!==d)return;
   if(post){
    if(['offline','busy_reply'].includes(r.error)){
     // Lost receipt or concurrent action. Only read the internal status, once.
     const check=await facebook('resume_view',{ref:d.item.ref});
     if(!validView()||source.edit!==d)return;
     if(check.stage==='resumed')return showReplyResult(d,{state:check.state});
    }
    return showReplyResult(d,r);
   }
   if(r.stage==='review'&&r.ticket){d.ticket=r.ticket;d.warning='';return fbRedraw()}
   if(['thread_unverified','already_answered'].includes(r.error))return showReplyResult(d,r);
   if(r.error==='no_thread'){
    d.item.canReply=false;d.warning=fbError.no_thread;return fbRedraw();
   }
   d.warning=fbError[r.error]||'Vérification interrompue. Actualise Facebook avant de réessayer.';fbRedraw();
  }
  async function fetchFacebook(visible,history){
   const request=()=>facebook('preview',history?{history}:{});
   // Le serveur vérifie la Page et les droits dans preview, même si les compteurs tardent.
   // Sans association utilisable il renvoie son état avant tout accès à Meta.
   const result=await request();
   if(!visible())return;
   if(result.error!=='slow'||!lastRead||Date.now()-lastRead>=5000)return result;
   // Une réouverture trop rapide peut rencontrer le délai de cinq secondes du serveur.
   reading.pending='Nouvelle lecture dans quelques secondes…';draw();
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,lastRead+5100-Date.now())));
   if(visible())return request();
  }
  function readFacebook(history=0){
   const switching=(reading?.preview?.history||0)!==history;
   const mode=switching?'open':reading?.mode||'open',type=switching?'all':reading?.type||'all';
   if(!fbWorkspace()||document.hidden||reading?.pending)return;
   cancelSummary();
   const version=++readVersion;
   const visible=()=>valid()&&!document.hidden&&version===readVersion&&fbWorkspace();
   // A hidden in-flight request is discarded. Only settled previews can resume.
   const restore=(kind,hint)=>{
    const {saved}=reading;
    if(saved&&Date.now()-lastRead<600000&&['offline','slow','history','provider','permissions'].includes(kind)){
     reading={...saved,notice:'Actualisation impossible. La dernière lecture reste visible. '+(saved.preview.history?'Reviens à la réception pour réessayer.':'Actualise Facebook pour reprendre le traitement.')};
    }else reading={mode,type,error:hint};
   };
   reading={type,mode,saved:reading?.preview&&!reading.edit?reading:null,pending:'Lecture de la Page Facebook…'};draw();
   // La navigation reste disponible pendant la lecture. Chaque sortie invalide sa réponse.
   void fetchFacebook(visible,history).then(result=>{
    if(!visible()||!result)return;
    if(!result.error&&result.stage==='connected'&&result.preview){
     lastRead=Date.now();
     rememberSummary({stage:'connected',overview:result.overview,page:result.page,replies:result.replies});
     reading={type,mode,page:result.page,id:result.id,preview:result.preview,replies:result.replies===true,offersReplies:result.offersReplies===true};
     const counts=fbTotals(fbRows(result.preview).filter(r=>type==='all'||r.lane===type));
     if(!counts[mode]&&mode==='open')reading.mode=counts.uncertain?'uncertain':counts.done?'done':counts.handled?'handled':mode;
     if(switching)one('#workspace').scrollTop=0;
    }else{
     if(!result.error&&result.stage!=='connected')rememberSummary({stage:result.stage});
     const hint=result.error?fbError[result.error]||fbError.offline:
      result.stage==='ready'?'Connecte la Page Facebook dans Intégrations.':
      fbPending(result)?'Termine l’association de la Page dans Intégrations.':
      result.stage==='setup'?fbError.setup:'Lecture indisponible. Vérifie la connexion.';
     restore(result.error,hint);
    }
    draw();
   }).catch(e=>{
    if(signal.aborted)return;
    if(!valid()||e.message==='SESSION'||e.message==='RC_DENIED')return stop();
    if(visible()){restore('offline',fbError.offline);draw()}
   });
  }
  function connectedCard({network,title,subtitle,refresh,options,updated,rights,receive,action,after=''}) {
   const stat=(icon,caption,value,cls='')=>`<span class="tile ${cls}">${ico(icon,21)}</span><div><span>${caption}</span><strong>${E(value)}</strong></div>`;
   return `<section class="surface service ${network==='google'?'g-panel':''}" aria-label="${E(title)}">
    <div class="account">
     <div class="network">${brand(network,54)}<div><div class="name"><h2>${E(title)}</h2><span class="status">Connecté</span></div><p>${E(subtitle)}</p></div></div>
     <div class="accountBtns">${refresh}${options}</div>
    </div>
    <div class="serviceDetails">
     <div class="stat">${stat('clock','Dernière actualisation',updated)}</div>
     <div class="stat">${stat('shield','Autorisations',rights,'allow')}</div>
     ${action?`<button type="button" class="stat ongoing" data-act="${action}" data-v="desk">${stat('inbox','Réception',receive)}${ico('chevron-right',17)}</button>`:''}
    </div>${after}
   </section>`;
  }
  function fbPanel(){
   if(!admin()||!allow('connections'))return '';
   const x=data||{}, stage=x.stage, connected=stage==='connected';
   const verify=fbButton('status','Vérifier la connexion','lite','refresh-cw');
   const cancel=fbButton('cancel',x.upgrade?'Reporter l’activation':'Annuler la demande');
   const disconnect=fbButton('disconnect','Déconnecter de StopFlow');
   const setup='<details class="fb-setup"><summary>Configurer la connexion</summary>'+
     '<p>Dans Meta, ouvre Facebook Login for Business → Paramètres. Ajoute cette adresse aux URI de redirection OAuth valides.</p>'+
     '<code>'+returnUrl+'</code>'+fbButton('copy','Copier l’adresse de retour','lite')+
     '<p>Dans les secrets des fonctions du projet Supabase de développement, enregistre la clé secrète de l’application sous le nom <code>STOPFLOW_FACEBOOK_APP_SECRET</code>. Ne la colle jamais ici.</p></details>';
   const until=fbPending(x)&&Number.isFinite(Date.parse(x.expiresAt))?
    ' À terminer avant '+new Date(x.expiresAt).toLocaleTimeString('fr-BE',{timeZone:'Europe/Brussels',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'})+' (Bruxelles).':'';
   let controls='',label='Non connecté';
   if(stage==='setup'){
    label='À configurer';
    controls=tip('La clé de l’application doit être enregistrée sur le serveur avant la connexion.')+setup+row(verify+(x.linked?disconnect:''));
   }else if(stage==='ready'){
    controls=row(fbButton('start','Connecter Facebook','primary','arrow-right'))+setup;
   }else if(['waiting','returned','checking'].includes(stage)){
    label=stage==='returned'?'Retour reçu':stage==='checking'?'Vérification en cours':'En attente';
    const hint=stage==='waiting'?(x.url?'Clique sur « Continuer sur Facebook ». Dans le nouvel onglet, autorise uniquement la Page du restaurant. Quand StopFlow te dit de fermer cet onglet, reviens ici.':'Termine dans l’onglet Facebook déjà ouvert. Si tu l’as fermé avant la fin, annule la demande et recommence.'):
      stage==='checking'?'Vérification en cours. Patiente un instant puis vérifie le retour.':'Facebook a répondu. Clique sur « Vérifier le retour » pour vérifier la Page.';
    controls=tip(hint+until)+
     row((x.url?'<a class="fb-open" rel="noopener noreferrer" target="_blank" referrerpolicy="no-referrer" href="'+E(x.url)+'">Continuer sur Facebook '+ico('external-link')+'</a>':'')+
       fbButton('finish','Vérifier le retour',x.url?'lite':'primary','refresh-cw')+cancel);
   }else if(stage==='denied'){
    label='Annulé';
    controls=x.upgrade?tip('Accès aux réponses refusé ou annulé. La lecture est conservée.')+row(cancel):tip('Autorisation refusée ou annulée. Aucune Page associée.')+row(fbButton('start','Recommencer','primary')+cancel);
   }else if(stage==='confirm'){
    label='À confirmer';
    const note=x.upgrade?'Vérifie la Page avant d’autoriser les réponses publiques. Chaque texte sera validé séparément.':'Vérifie le nom et le numéro de la Page ci-dessus, puis clique sur « Associer cette Page ».';
    controls=tip(note+until)+
     row(fbButton('confirm',x.upgrade?'Activer les réponses':'Associer cette Page','primary')+cancel);
   }else{
    label='À vérifier';
    controls=row(verify+(x.error==='origin'?'<a href="https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app/">Ouvrir le pilote</a>':''));
   }
   if(x.upgrade&&fbReadable(x)){
    label='Connecté · Autorisation en cours';
    if(fbAllowed())controls=row(btn('fb-sync','Actualiser Facebook','refresh-cw','lite'))+controls;
   }
   const check=x.error==='moderate'&&Object.hasOwn(fbChecks,x.check)?x.check:null;
   const pagesLink=check&&check!=='task_lookup'?row('<a class="fb-open" href="https://business.facebook.com/settings/pages/" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Vérifier mes accès à la Page '+ico('external-link')+'</a>'):'';
   if(connected){
    const overview=fbSummary?.overview;
    const updated=overview?.checked_at?fbDate(overview.checked_at):'Aucune lecture';
    const available=x.replies&&allow('publish');
    const rights=x.offersReplies&&allow('publish')?fbButton('enable_replies',x.replies?'Renouveler le droit de répondre':'Demander le droit de répondre','menurow','lock-keyhole'):'';
    const options=menu('Options Facebook',fbButton('status','Vérifier la connexion','menurow','shield')+rights+
     fbButton('disconnect','Déconnecter Facebook','menurow danger','unlink'));
    const alert=x.error?tip(check?fbChecks[check]:fbError[x.error]||fbError.offline,'orange')+pagesLink:'';
    const receive=overview?overview.open+' à traiter'+(overview.uncertain?' · '+overview.uncertain+' à vérifier':''):'Ouvrir';
    return connectedCard({network:'facebook',title:'Facebook',subtitle:x.page||'Page Facebook',
     refresh:fbAllowed()?btn('fb-sync','Actualiser','refresh-cw','btn primary'):'',options,updated,
     rights:available?'Lecture et réponses':'Lecture seule',receive,action:fbAllowed()?'page':'',
     after:alert+(!available&&rights?'<div class="offline">Pour répondre depuis StopFlow, demande le droit de répondre dans le menu « … ».</div>':'')});
   }
   return box(row(platform('facebook')+title('Facebook',x.page?x.page+(x.id?' · Page '+x.id:''):'Avis et commentaires de la Page')+
     badge(label,fbReadable(x)?'green':'grey'))+
     '<p>'+(x.upgrade?(fbReadable(x)?'La lecture reste active. Cette demande permet de répondre plus tard. Rien ne sera publié.':'Association à vérifier avant de répondre.'):
       x.replies?'La direction peut répondre aux avis et commentaires autorisés par Facebook après relecture et confirmation.':
       'Lecture seule · L’autorisation s’effectue une fois pour la Page. Aucune réponse ne part pendant cette étape.')+'</p>'+
     (x.error?tip(check?fbChecks[check]:fbError[x.error]||fbError.offline,'orange'):'')+pagesLink+
     (x.early?tip('StopFlow n’a pas encore reçu le retour de Facebook. Termine l’autorisation dans l’autre onglet.','orange'):'')+controls,'fb-panel');
  }
  async function fbAction(key){
   if(screen!=='settings'||section!=='connections'||!admin()||!allow('connections'))return;
   if(key==='copy'){await navigator.clipboard.writeText(returnUrl);feedback('Adresse de retour copiée.');return}
   if(key==='disconnect'&&!confirm('Retirer ton accès Facebook de StopFlow ? Aucun contenu Facebook ne sera modifié. Tu peux aussi retirer l’autorisation chez Meta.'))return;
   if(!['status','start','finish','confirm','cancel','disconnect','enable_replies'].includes(key))return;
   if(key==='enable_replies'&&!confirm('Demander à Facebook le droit de répondre au nom de la Page ? La lecture reste active et aucun texte ne sera publié.'))return;
   feedback('Vérification en cours…');
   let answer=await facebook(key);
   if(answer.error && key!=='status' && !['offline','denied','origin'].includes(answer.error)){
    const state=await facebook('status');answer={...state,error:answer.error,check:answer.check};
   }
   if(!valid())return;
   if(key==='finish'||key==='status')reconcileFacebook(answer,data);
   if(key==='finish'&&answer.stage==='waiting')answer.early=true;
   if(key==='confirm'&&answer.stage==='connected'&&!answer.error)message=answer.replies?'Réponses publiques autorisées. Ouvre Réception pour répondre.':'Page associée. Actualise Facebook pour consulter les retours.';
   if(key==='disconnect'&&answer.stage==='ready'){rememberSummary(null);message='Accès retiré de StopFlow.'}
   if(['confirm','status','finish','cancel'].includes(key)&&!answer.error)summaryAt=0;
   if(key==='confirm'&&answer.stage==='connected'&&fbAllowed())await loadFbSummary();
   if(key==='status'&&answer.stage==='connected'&&!answer.error)message='Connexion Facebook vérifiée.';
   data=answer;draw();
  }
  function settings(){
   const nav=row(Object.entries({cost:'Coûts et alertes',team:'Droits',instructions:'Consignes IA',journal:'Journal'}).map(([k,t])=>btn('settings',t,'',section===k?'lite':'',k)).join(''));
   if(section==='connections'){
    const services=['google','instagram','whatsapp','messenger','tripadvisor','outlook','x'].filter(k=>k!=='google'||!google);
    const planned=services.map(k=>`<details class="other"><summary>${brand(k)}<span><b>${E(channels[k]||'X (Twitter)')}</b></span>${ico('down')}</summary>
     <p>${E(limits[k]||'Les mentions publiques pourront rejoindre les messages. Aucune collecte active.')}</p>
     ${k==='x'?'':row(visibleLink(k)+btn('channel','Voir les prérequis','settings-2','lite',k))}</details>`).join('');
    const intro=fbAllowed()?'Retrouve les avis, recommandations et commentaires dans '+btn('page','Réception','','inline','desk')+'.':'Gère les connexions de ton établissement.';
    return `<div class="rc-heading"><div><h1>Intégrations</h1><p>${intro}</p></div>${connDiagram()}</div>
     ${fbPanel()}${google?.panel()||''}
     <details class="surface future">
      <summary class="catalogHead"><span><strong>Intégrations à venir</strong><small>${services.length} services</small></span>
       <span class="groupBrands">${services.map(k=>brand(k,23)).join('')}</span>${ico('down',21)}</summary>${planned}
     </details>
     <p class="rc-note">${ico('info',16)}La mise à jour est manuelle. Aucune réponse ne part sans ta confirmation.</p>`;
   }
   if(section==='cost')return nav+`<div class="pair">${box(title('Budget IA mensuel',google?'Réponses Google et Facebook · mois en cours à Bruxelles':'Réponses Facebook · mois en cours à Bruxelles')+'<h1>'+(data.reserved==null?'—':(data.reserved/100).toFixed(2).replace('.',',')+' $')+' / '+(data.cap_cents/100).toFixed(2).replace('.',',')+' $</h1><progress value="'+(data.reserved||0)+'" max="'+Math.max(1,data.cap_cents)+'"></progress>'+tip('Chaque génération ou correction demandée réserve 0,01 $ US, même si la réponse du service se perd. Ce compteur est une estimation prudente. Zéro désactive la génération.'))}
    ${box(form('config',title('Seuils de dépenses')+input('cap','Plafond mensuel en $ US',data.cap_cents/100,'number','min="0" max="5" step="0.01" required')+input('warn','Alerte à partir de (%)',data.warn,'number','min="1" max="100" required')+tip('Aucun achat ni activation à l’enregistrement. Le plafond mensuel ne peut pas dépasser 5 $.')+save()))}</div>`;
   if(section==='instructions')return nav+voiceSettings();
   if(section==='journal')return nav+box(title('Journal des interventions','300 dernières actions · Heure de Bruxelles')+data.map(l=>row(title(labels[l.action]||l.action,[l.seq?'RC-'+String(l.seq).padStart(3,'0'):'',l.affected,l.rev?'v'+l.rev:''].filter(Boolean).join(' · '))+`<span>${E(l.author)}</span><small>${date(l.at)}</small>`,'block')).join(''));
   const fixed=choice.role==='admin',enabled=choice.rights.includes('access'),rcap=choice.cap.filter(k=>k!=='access'),all=rcap.every(k=>choice.rights.includes(k));
   const editor=select('person','Collaborateur',Object.fromEntries(data.map(x=>[x.id,x.name+' · '+({admin:'Administrateur',responsable:'Responsable',employe:'Employé'})[x.role]])),choice.id)+
    form('grant',checkBox('access',rights.access,enabled,fixed)+checkBox('all','Tout le module',all,fixed||!enabled)+rcap.map(k=>checkBox(k,rights[k],choice.rights.includes(k),fixed||!enabled)).join('')+(fixed?tip('Accès de direction assuré par le rôle administrateur.'):save('Enregistrer les accès')));
   return nav+`<div class="pair">${box(title('Accès par collaborateur')+editor)}${box(title('Limites du profil','Les droits sont contrôlés par la base à chaque opération.')+Object.entries(rights).filter(([k])=>k!=='access').map(([k,t])=>row('<span class="grow">'+E(t)+'</span>'+badge(choice.cap.includes(k)?fixed?'Inclus':'Réglable':'Verrouillé',choice.cap.includes(k)?'blue':'grey'),'block')).join('')+tip('Tout le module sélectionne les droits permis sans changer le rôle.'))}</div>`;
  }

  function popupBody(k){
   const c=selected;
   if(k==='filters')return filterForm();
   if(k==='create'){
    const allowed=Object.fromEntries(Object.entries(kinds).filter(([key])=>allow(({booking:'booking',complaint:'complaints',question:'reply'})[key]||'reviews')));
    return form('create',row(select('kind','Type de dossier',allowed)+select('channel','Origine',channels))+
     input('customer','Nom ou pseudonyme disponible','','text','maxlength="100" required')+
     input('subject','Objet','','text','maxlength="140" required')+
     area('body','Résumé rédigé par l’équipe','',3,4000,'required')+tip('Saisir les informations utiles au suivi. Ne pas recopier l’avis d’une plateforme ni des données confidentielles.')+
     select('theme','Thème',themes,'other')+row(select('opinion','Appréciation',opinions,'','Non qualifiée')+select('rating','Note directe',{1:'1 / 5',2:'2 / 5',3:'3 / 5',4:'4 / 5',5:'5 / 5'},'','Sans note'))+
     row(checkBox('priority','Prioritaire')+(allow('complaints')?checkBox('sensitive','Réclamation confidentielle'):''))+
     input('due','Échéance à Bruxelles','','datetime-local')+tip('Un retour négatif ou une note de 1 ou 2 ouvre un suivi confidentiel.')+save('Créer le dossier','plus'),`data-key="${crypto.randomUUID()}"`);
   }
   if(k==='channel')return row(platform(choice)+title(channels[choice])+badge('Non connecté','grey'))+tip(limits[choice])+
    '<p>La connexion nécessitera un accès officiel de l’établissement. Aucun identifiant à saisir ici. Le lien ci-dessous ouvre le service d’origine sans le relier à StopFlow.</p>'+visibleLink(choice);
   if(k==='help')return title('Aide à la rédaction','Modèles locaux sans frais')+tip('L’agent IA et la dictée seront configurés séparément. Ces textes sont des modèles à adapter. Aucune note interne n’est reprise.')+Object.entries(templates).map(([v,obj])=>box(title(obj[0])+'<p>'+E(obj[1])+'</p>'+btn('template','Utiliser ce modèle','file-pen-line','lite',v))).join('');
   if(k==='preview'){
    const ready=c.stage==='approved';
    return row(platform(c.channel)+title((c.public?'Réponse publique · ':'Réponse privée · ')+channels[c.channel],c.customer+' · '+number(c)))+
     `<p class="memo copy">${E(c.draft)}</p>`+tip('Seul le texte ci-dessus est destiné au client. Les notes et le suivi restent privés.')+
     (ready?tip('Validation enregistrée. Rien n’a été envoyé par StopFlow. Si tu as envoyé ce texte toi-même, tu peux le consigner.')+
      row(btn('copy','Copier','copy','lite')+visibleLink(c.channel))+(c.canRecord?btn('record','J’ai envoyé ce texte moi-même','check','primary'):tip('La personne qui a validé le texte peut consigner son envoi.')):
      btn('approve','Valider sans envoyer','check','primary'));
   }
   if(k==='match')return form(k,tip('Vérifier le nom complet et le téléphone avec le client. Recherche exacte dans les fiches autorisées.')+
    input('name','Nom complet','','text','minlength="3" maxlength="100" required')+input('phone','Téléphone avec indicatif international','','tel','maxlength="40" required')+save('Rechercher','search'))+'<div id="matches"></div>';
   if(k==='client'){
    const x=c.client;
    return title(x.name,[x.phone,x.email].filter(Boolean).join(' · '))+title('Réservations','Les 50 plus récentes du carnet accessible')+
     (x.visits.map(v=>row(title(date(v.starts_at),v.covers+' couverts · '+(v.label?'Table '+v.label:'Sans placement'))+badge(v.status==='cancelled'?'Annulée':v.presence_state==='arrived'?'Arrivée':v.presence_state==='departed'?'Terminée':v.status==='confirmed'?'Confirmée':'À vérifier',v.status==='cancelled'?'red':'grey'),'block')).join('')||'<small>Aucune réservation identifiée</small>')+
     title('Dossiers et gestes associés')+x.previous.map(p=>row(title(number(p)+' · '+p.subject,date(p.created_at)+(p.gift?' · Gestes '+(p.gift/100).toFixed(2)+' €':''))+btn('item','Ouvrir','chevron-right','bare',p.id),'block')).join('')+
     tip('Tickets Restomax et présence de l’équipe indisponibles sans liaison vérifiée.')+(c.status==='closed'?'':btn('unlink','Retirer le lien','unlink'));
   }
   if(k==='request'){
    const r=c.request||{};
    return form(k,row(input('day','Date',r.day,'date','required min="'+day(Date.now())+'"')+select('time','Arrivée',Object.fromEntries(window.stopflowServiceModel.arrivals.map(h=>[h,h])),r.time,'Choisir',true))+
     input('covers','Couverts',r.covers,'number','min="1" max="300" required')+
     input('name','Nom confirmé',r.name||c.client?.name,'text','maxlength="100"')+input('phone','Téléphone',r.phone||c.client?.phone,'tel','maxlength="40"')+area('note','Souhaits à transmettre au carnet',r.note,3,700)+tip('Enregistrer ici prépare une demande. La disponibilité et la confirmation se vérifient ensuite dans Réservations.')+save('Enregistrer la demande'));
   }
   if(k==='assign'||k==='task')return form(k,(k==='task'?input('body','Mesure à prendre','','text','maxlength="240" required'):select('theme','Thème',themes,c.theme)+checkBox('priority','Prioritaire',c.priority))+
    select('responsible','Responsable',ownerMap(),c.responsible||user)+input('due','Échéance à Bruxelles',stamp(c.due),'datetime-local',k==='task'?'required':'')+save());
   if(k==='wait')return form(k,input('due','Relancer à partir du',stamp(c.due),'datetime-local','required')+tip('La relance apparaîtra dans le tableau de bord. Aucun message automatique.')+save('En attente du client'));
   if(['note','praise','gift','in','done'].includes(k))return form(k,(k==='gift'?input('amount','Montant déjà accordé (€)','','number','min="0.01" max="1000" step="0.01" required'):'')+
    area('body',({note:'Observation interne',praise:'À valoriser en réunion',gift:'Motif du geste',in:'Résumé du retour du client',done:'Mesure prise et résultat'})[k],'',4,k==='done'?600:4000,'required')+
    tip(k==='in'?'Une nouvelle information rouvre le suivi et impose de relire toute réponse en cours. Les résumés des demandes de réservation sont visibles par les personnes autorisées.':'Information réservée au suivi interne. Aucune opération de caisse.','orange')+save());
   return '';
  }
  const templates={reservation:['Demande de table','Bonjour, merci pour votre demande. Pourriez-vous nous préciser la date, l’heure, le nombre de personnes et un numéro de téléphone ? Nous vérifierons les disponibilités avant de vous confirmer la réservation.'],
   delay:['Attente prolongée','Bonjour, nous sommes désolés pour cette attente. Merci de nous l’avoir signalée. Nous ferons le point avec l’équipe sur le déroulement du service.'],
   thanks:['Compliment','Bonjour, merci d’avoir pris le temps de nous écrire ! Nous transmettrons vos compliments à l’équipe. Au plaisir de vous revoir à L’Union.']};
  let savedDirty=false;
  function show(k){
   popup=k;savedDirty=dirty;dirty=false;
   const panel=one('#overlay'),wrap=one('#workspace');
   wrap.inert=true;wrap.hidden=true;
   const captions={filters:'Filtrer les dossiers',create:'Nouveau dossier',match:'Vérifier une identité',client:'Fiche client',channel:'Connexion à préparer',request:'Demande de table',assign:'Responsable et échéance',task:'Nouvelle tâche',done:'Terminer la tâche',preview:'Vérification finale',help:'Rédiger',gift:'Geste commercial',in:'Nouveau retour',wait:'Programmer la relance'};
   panel.innerHTML=box(row(title(captions[k]||labels[k])+btn('back','Retour','arrow-left'))+popupBody(k));
   panel.hidden=false;panel.scrollTop=0;feedback('');
  }
  function closePopup(){
   dirty=savedDirty;popup='';one('#overlay').replaceChildren();one('#overlay').hidden=true;
   one('#workspace').hidden=false;one('#workspace').inert=false;feedback('');
  }
  function fbStats(){
   const s=fbAllowed()&&fbSummary?.overview;
   if(!s)return '';
   const cells=[['À traiter',s.open],['Traités',s.done],['Ignorés',s.ignored],['À vérifier',s.uncertain]];
   return box(title('Facebook · dernière lecture',fbDate(s.checked_at)+(s.incomplete?' · Retours reçus uniquement':'')+
    ' · '+(s.reviews??'—')+' avis et recommandations · '+(s.comments??'—')+' commentaires')+
    '<div class="figures">'+cells.map(([k,n])=>'<div><small>'+k+'</small><h2>'+E(n??'—')+'</h2></div>').join('')+'</div>');
  }
  function suivi(){
   const keys={messages:'Tous les dossiers',reviews:'Avis et commentaires',cases:'Réclamations et tâches',summary:'Vue d’ensemble'};
   const tabs=Object.entries(keys).filter(([k])=>Object.hasOwn(pages(),k)).map(([k,t])=>
    btn('cases-view',t,'',screen===k?'lite':'',k)).join('');
   return row(tabs,'case-tabs')+(screen==='summary'?home():inbox());
  }
  function draw(){
   if(!valid())return;
   if(reading?.preview&&!reading.preview.history&&fbSummary?.overview&&!reading.notice){
    const t=fbTotals(fbRows(reading.preview));
    Object.assign(fbSummary.overview,{open:t.open,ignored:t.handled,done:t.done,uncertain:t.uncertain});
   }
   const listTop=one('.fb-list')?.scrollTop||0;
   scheduleFacebook();
   popup='';dirty=!!reading?.edit?.body;
   const opts=pages(),folders=['summary','messages','reviews','cases'].includes(screen);
   const inboxActive=screen==='desk'&&fbAllowed();
   const integrations=screen==='settings'&&section==='connections';
   const preferences=screen==='settings'&&!integrations;
   const current=folders?'messages':preferences?'':screen;
   const count=deskActive()?(hub.when?hub.rows.filter(r=>r.open&&!r.queued).length:0):google?.active()?google.count('open'):fbAllowed()&&(reading?.preview&&!reading.preview.history?fbTotals(fbRows(reading.preview)).open:fbSummary?.overview?.open);
   const iconsNav={desk:fbAllowed()?'inbox':'layout-dashboard',messages:'clipboard-list',stats:'chart',settings:'integrate'};
   const short={desk:fbAllowed()?'Réception':'Vue',messages:'Suivi',stats:'Stats',settings:'Intégrations'};
   const nav=Object.keys(iconsNav).filter(k=>opts[k]&&(k!=='settings'||allow('connections'))).map(k=>
    `<button type="button" data-act="page" data-v="${k}" ${k===current?'aria-current="page"':''}>${ico(iconsNav[k],19)}<span class="long">${opts[k]}</span><span class="short">${short[k]}</span>${k==='desk'&&count?'<b class="number">'+E(count)+'</b>':''}</button>`).join('');
   const heading=preferences?'Réglages':folders?'Suivi de l’équipe':opts[screen];
   const content=screen==='desk'?(inboxActive?reception():home()):screen==='settings'?settings():screen==='stats'?fbStats()+'<div id="report" class="stack">'+stats()+'</div>':suivi();
   const actions=folders||screen==='desk'&&!inboxActive;
   const subhead=inboxActive||integrations?'':`<div class="heading">${selected?btn('list','Liste','arrow-left','back'):''}<h1>${E(heading)}</h1><span class="spacer"></span>${actions||screen==='stats'?btn('refresh','Actualiser les dossiers','refresh-cw','refresh'):''}${actions&&canCreate()?btn('popup','Nouveau dossier','plus','primary','create'):''}</div>`;
   const gear=admin()?`<button type="button" data-act="preferences" class="square ${preferences?'lite':'bare'}" aria-label="Réglages" title="Réglages">${ico('settings',21)}</button>`:'';
   base.innerHTML=`<div class="shell"><div role="status" id="flash" hidden></div><div id="workspace">
    <header><div class="navwrap">
     <div class="identity"><button type="button" data-act="exit" class="logo bare" aria-label="Accueil" title="Retour à l’accueil">${logo}StopFlow</button><span class="place">L’Union · Nivelles</span></div>
     <nav class="inside" aria-label="Relation client">${nav}</nav><div class="tools">${gear}<slot name="feedback"></slot></div>
    </div></header>
    <main class="${inboxActive?'wide':integrations?'int':'inside'}">${subhead}${allLoaded||inboxActive||screen==='settings'?'':tip('Affichage limité aux 10 000 dossiers les plus récents. Statistiques partielles.') }${content}</main></div>
    <div id="overlay" hidden></div></div>`;
   if(one('.fb-list'))one('.fb-list').scrollTop=listTop;
   if(section==='team'&&screen==='settings'){
    const all=one('[name="all"]');if(all)all.indeterminate=choice.rights.some(k=>k!=='access')&&!all.checked;
   }
   if(message){feedback(message);message=''}
   if(one('.thread'))one('.thread').scrollTop=one('.thread').scrollHeight;
  }
  async function loadSettings(){
   if(section==='cost'&&fbAllowed()){
    const [settings,usage]=await Promise.all([rpc('settings'),facebook('draft_budget')]);
    data={...settings,reserved:Number.isInteger(usage?.cents)?usage.cents:null};
   }else if(section==='connections'){
    // Local checks only. Opening Relation client never calls Google.
    const [fb]=await Promise.all([facebook(),google?.status()]);
    data=reconcileFacebook(fb,data);
   }else data=await rpc(['cost','instructions'].includes(section)?'settings':section);
   if(section==='team')choice=data.find(p=>p.id===choice?.id)||data.find(p=>p.role!=='admin')||data[0];
  }
  async function go(k,f={}){
   dropHub();deskMode='home';
   if(google?.active()){google.leave();draw()}
   if(reading){forgetFacebook();draw()}
   if(!Object.hasOwn(pages(),k))k='desk';
   const inbox=k==='desk'&&fbAllowed();
   if(k==='settings'){
    await loadSettings();
    if(section==='connections'){
     if(fbReadable(data)){
      if(data.stage==='connected'&&data.replies!==fbSummary?.replies)summaryAt=0;
      await loadFbSummary();
     }else if(!data.error)rememberSummary(null);
    }
   }else{
    data=null;
    // Réception et Réglages n'exploitent aucun dossier. Les autres vues
    // partagent le premier lot complet jusqu'à une modification ou actualisation.
    if(!inbox){
     const folders=foldersReady?null:load();
     if(k==='stats')await Promise.all([folders,loadFbSummary()]);
     else await folders;
    }
   }
   screen=k;selected=null;tab='conversation';filters=f;
   if(inbox)return openInbox();
   draw();
  }
  async function selectCase(id){
   forgetFacebook();await detail(id);tab='conversation';
   if(!['messages','reviews','cases'].includes(screen)||!filtered().some(c=>c.id===id)){screen='messages';filters={}}
   draw();
  }
  async function mutate(k,p={}){
   const data=await rpc(k,{id:selected?.id,rev:selected?.rev,...p});
   message=({create:'Dossier ajouté.',approve:'Texte validé. Rien n’a été envoyé.',record:'Envoi effectué ailleurs, consigné dans le suivi.',request:'Demande enregistrée. Aucune table bloquée.',draft:'Brouillon enregistré.',close:'Dossier clôturé.'})[k]||'Modification enregistrée.';
   dirty=false;
   await load();await selectCase(data.id);
  }
  function report(){
   const text=['L’Union · Relation client',date(Date.now()),one('#report').innerText].join('\n');
   const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');
   a.href=url;a.download='StopFlow-bilan-'+day(Date.now())+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
  }
  async function googleAction(key,v){
   if(!google||!fbAllowed()||!valid()||document.hidden)return;
   const settings=screen==='settings'&&section==='connections';
   if(!settings&&screen!=='desk')return;
   if(key==='more'||key==='pause'){
    if(google.active()){
     if(key==='pause')google.pause();
     else void google.more().catch(()=>stop());
    }
    return;
   }
   if(['mode','select','list','page','reset','toggle'].includes(key)){
    if(!google.active())return;
    google.select(key,v);draw();
    if(['mode','page','reset'].includes(key)&&one('.fb-list'))one('.fb-list').scrollTop=0;
    const focus={page:'.line',list:'.line.active',select:'.fb-back button',toggle:'.g-toggle',mode:'.tab[aria-pressed=true]',reset:'.g-reset'}[key];
    // The workspace is inert until the current action finishes.
    requestAnimationFrame(()=>one('.g-inbox '+focus)?.focus());
    return;
   }
   if(key==='facebook')return go('desk');
   if(key!=='open'&&key!=='read'){
    if(!settings)return;
    const enter=await google.manage(key,v);
    if(!enter)return draw();
   }
   cancelSummary();forgetFacebook();
   screen='desk';selected=null;data=null;filters={};
   dropHub();deskMode='detail';await google.enter(key==='read');
   draw();
  }
  async function action(act,v){
   if(act==='rc-sample')return exampleVoice();
   if(act==='rc-generate'||act==='rc-variant'){void hubTask(act.slice(3),v||'');return}
   if(act.startsWith('rc-'))return hubTask(act.slice(3),v||'');
   if(act==='page'&&v==='desk'&&(deskActive()&&hub.page==='feed'||!google&&fbWorkspace()))return;
   if(act==='page'&&v==='desk'&&deskActive())return hubTask('feed','');
   if(act==='fb-select'&&reading?.detail&&reading?.selectedKey===v)return;
   if(act==='fb-mode'&&(reading?.mode||'open')===v)return;
   if(act.startsWith('g-reply-')){
    if(google?.active()&&fbAllowed()&&allow('publish')&&screen==='desk'&&valid()&&!document.hidden)
     return google.edit(act.slice(8),v);
    return;
   }
   if(act.startsWith('fb-item-'))return fbItem(act.slice(8),v);
   if(act==='back'){if(discard())closePopup();return}
   if(act==='exit'){if(discard())stop();return}
   if(act==='help')return show('help');
   if(act==='template'){
    const field=one('textarea[name="body"]');
    if(field.value&&!confirm('Remplacer le texte en cours par ce modèle ?'))return;
    field.value=templates[v][1]+'\n\nL’équipe de L’Union';closePopup();dirty=true;return;
   }
   if(act==='copy'){await navigator.clipboard.writeText(selected.draft);feedback('Texte copié. Aucun envoi.');return}
   if(act==='link'){
    const x=matches[Number(v)];
    if(x&&confirm('As-tu vérifié le nom complet et le téléphone avec le client ?'))await mutate('link',{client:x.id,name:x.name,phone:x.phone,confirmed:true});return;
   }
   if(act==='export')return report();
   if(dirty&&['submit','preview','approve','record'].includes(act)){feedback('Enregistre le brouillon modifié avant de le valider.',true);return}
   if(act==='tab'){
    tab=v;
    one('.dialogue')?.classList.toggle('hideNarrow',v==='details');
    one('.side')?.classList.toggle('hideNarrow',v!=='details');
    one('#workspace').scrollTop=0;return;
   }
   if(act==='fb-enable'&&dirty){
    const d=reading?.edit;
    if(!d||!confirm('Copier ton brouillon dans le presse-papiers et ouvrir les réglages ? Tu pourras le coller à ton retour. Aucun envoi.'))return;
    try{await navigator.clipboard.writeText(d.body)}
    catch{if(valid())feedback('Copie impossible. Ton texte est conservé ici. Copie-le manuellement avant d’ouvrir les réglages.',true);return}
    if(!valid()||document.hidden||reading?.edit!==d)return;
    message='Brouillon copié. Colle-le dans ta réponse après avoir vérifié tes droits.';
   }else if(!discard())return;
   if(act.startsWith('g-'))return googleAction(act.slice(2),v);
   switch(act){
    case 'fb-mode':
     if(Object.hasOwn(fbModes,v))changeView({mode:v});
     return;
    case 'fb-select':
     if(reading?.preview)changeView({selectedKey:v,detail:true});
     return;
    case 'fb-list':return changeView({selectedKey:reading?.selectedKey});
    case 'fb-history':
     if(reading?.preview&&/^[0-4]$/.test(v))return readFacebook(Number(v));
     return;
    case 'fb-sync':return syncFbSummary();
    case 'fb-enable':
     if(!fbWorkspace()||!allow('publish')||!reading?.offersReplies)return;
     section='connections';await go('settings');
     // L’éditeur ne demande jamais de permissions et ne lance pas Facebook.
     return;
    case 'folders':return go('messages');
    case 'cases-view':case 'page':
     if(v==='settings')section='connections';
     return go(v);
    case 'list':selected=null;return draw();
    case 'period':range=v;return draw();
    case 'refresh':{
     if(reading)return;
     profile=await rpc('access');if(!fbAllowed())rememberSummary(null);
     foldersReady=false;
     if(screen==='stats')summaryAt=0;
     if(selected){await load();return selectCase(selected.id)}
     return go(screen,filters);
    }
    case 'clear':return go(screen);
    case 'filter':return go(v==='new'?'reviews':'messages',{state:v});
    case 'item':return selectCase(v);
    case 'popup':{
     if(v==='create'&&!canCreate())return;
     if(reading)return;
     return show(v);
    }
    case 'taskDone':choice=v;return show('done');
    case 'channel':choice=v;return show('channel');
    case 'facebook':return fbAction(v);
    case 'preferences':if(admin()){section='cost';return go('settings')}return;
    case 'settings':if(admin()&&['team','cost','instructions','journal'].includes(v)){section=v;return go('settings')}return;
    case 'preview':return show('preview');
    case 'submit':return mutate('submit');
    case 'approve':return mutate('approve',{body:selected.draft});
    case 'record':if(confirm('Confirmer que tu as déjà transmis cette réponse au client en dehors de StopFlow ?'))await mutate('record',{confirmed:true});return;
    case 'unlink':if(confirm('Retirer le lien sans modifier la fiche du carnet ?'))await mutate(act);return;
    case 'flag':if(confirm('Passer ce dossier en réclamation prioritaire et en limiter l’accès ?'))await mutate(act);return;
    case 'reopen':return mutate('reopen');
    case 'close':if(confirm('Les mesures et la réponse ont-elles été vérifiées ?'))await mutate('close');return;
    case 'booking':{
     const r=selected.request,ctx=window.stopflowReservations?.bookingContext?.();
     if(!r||!allow('booking')||!window.stopflowServiceModel.arrivals.includes(r.time)||!ctx?.establishmentId||ctx.actor!==user||r.day<day(Date.now())){feedback('Vérifie la date et tes droits dans le carnet.',true);return}
     if(!confirm('Préremplir une nouvelle réservation dans le carnet ? Vérifie les doublons et les disponibilités avant de la confirmer.'))return;
     await current(user);stop();
     await window.stopflowService.openFromHome({actor:user,est:ctx.establishmentId,day:r.day,period:r.time>='16:30'?'soir':'midi',target:'new',relation:r});return;
    }
   }
  }
  let matches=[];
  async function submit(f){
   const k=f.dataset.form,p=Object.fromEntries(new FormData(f).entries());
   if(k==='writer'){
    const voice=voiceInput(f);if(!voice||!admin())return;
    const instructions='LUNION/2\n'+JSON.stringify({...voice,internal:p.internal});
    if(instructions.length>4000)return feedback('Raccourcis les consignes ou les notes internes. La limite est de 4 000 caractères au total.',true);
    await rpc('config',{...data,instructions});
    message='Consignes enregistrées pour Google et Facebook.';return go('settings');
   }
   if(k==='filters')return go(screen,p);
   if(k==='grant'||k==='config'){
    if(k==='grant'){
     const selectedRights=Object.keys(rights).filter(key=>p[key]==='on');
     await rpc(k,{actor:choice.id,role:choice.role,rev:choice.rev,rights:selectedRights});
    }else await rpc(k,{...data,...(section==='cost'?{cap_cents:Math.round(Number(p.cap)*100),warn:Number(p.warn)}:{instructions:p.instructions})});
    message='Paramètres enregistrés.';return go('settings');
   }
   if(k==='create'){
    if(!allow('complaints')&&(p.opinion==='negative'||p.rating&&Number(p.rating)<=2)){
     feedback('Les retours négatifs sont confidentiels. Confie ce dossier à une personne autorisée.',true);return;
    }
    p.id=f.dataset.key;p.rating=p.channel==='direct'&&p.rating?Number(p.rating):null;
    p.priority=!!p.priority;p.sensitive=!!p.sensitive;p.opinion=p.opinion||null;
   }
   if(k==='request'&&!window.stopflowServiceModel.arrivals.includes(p.time))throw Error('RC_INVALID');
   if(k==='assign')p.priority=!!p.priority;
   if('due' in p)p.due=brussels(p.due);
   if(k==='done')p.task=choice;
   if(k==='gift')p.amount=Math.round(100*Number(p.amount));
   if(k==='match'){
    matches=await rpc('match',{id:selected.id,rev:selected.rev,...p});
    one('#matches').innerHTML=matches.length===1?box(title(matches[0].name,matches[0].phone)+btn('link','Confirmer le lien','user-round-check','primary','0')):tip(matches.length?'Plusieurs fiches possibles. Aucun lien créé.':'Aucune fiche exacte accessible. Vérifie le nom, l’indicatif et tes droits.');
    return;
   }
   return mutate(k,k==='request'?{request:p}:p);
  }
  // Keep the search field mounted, including focus and caret on a phone.
  function googleFilter(el){
   if(busy||!valid()||document.hidden||!google?.active()||!fbAllowed())return;
   const box=one('.g-results');
   if(!box||!el.closest('.g-filters'))return;
   google.select(el.name,el.value);
   box.innerHTML=google.results();
   const counter=one('.g-toggle span'),n=google.filterCount();
   if(counter)counter.textContent=n?'('+n+')':'';
  }
  root.addEventListener('input',e=>{
   if(e.target.name==='rcText')return hubInput(e.target,true);
   if(e.target.name==='gBody'&&e.target.closest('.g-editor'))return google?.input(e.target);
   if(e.target.name==='query'&&e.target.closest('.g-filters'))return googleFilter(e.target);
   if(e.target.name==='fbText'&&reading?.edit&&!reading.edit.ticket&&!reading.edit.proposal){
    reading.edit.body=e.target.value;dirty=!!e.target.value;updateDraftTools();return;
   }
   const f=e.target.closest('form');if(!f)return;
   dirty=true;if(f.dataset.form==='match'){matches=[];one('#matches').replaceChildren()}
  });
  root.addEventListener('change',e=>{
   const el=e.target,f=el.form;
   if(el.name?.startsWith('rc'))return hubInput(el,false);
   if(el.closest('.g-editor'))return google?.input(el);
   if(el.closest('.g-filters')){if(el.name!=='query')googleFilter(el);return}
   if(el.name==='fbStyle'&&reading?.edit){reading.edit.style=el.value;return}
   if(el.name==='fbApprove'&&reading?.edit?.ticket){
    one('[data-act="fb-item-publish"]').disabled=!el.checked;return;
   }
   if(el.name==='fbType'&&reading?.preview){
    if(discard()&&Object.hasOwn(fbTypes,el.value))changeView({type:el.value});
    else el.value=reading.type||'all';
    return;
   }
   if(el.name==='person'&&section==='team'){
    if(!discard()){el.value=choice.id;return}
    choice=data.find(x=>x.id===el.value);draw();return;
   }
   if(f?.dataset.form==='create'&&el.name==='channel'){
    const field=f.elements.rating;field.disabled=el.value!=='direct';if(field.disabled)field.value='';
   }
   if(f?.dataset.form!=='grant')return;
   const r=f.elements,fields=[...f.querySelectorAll('input')].filter(x=>!['access','all'].includes(x.name));
   if(el.name==='access'){
    fields.forEach(x=>{x.disabled=!el.checked;if(!el.checked)x.checked=false});
    r.all.disabled=!el.checked;if(el.checked&&r.booking)r.booking.checked=true;
   }
   if(el.name==='all')fields.forEach(x=>x.checked=el.checked);
   if(choice.role==='employe'&&r.reply&&r.booking){if(el.name==='reply'&&el.checked)r.booking.checked=true;if(!r.booking.checked)r.reply.checked=false}
   r.all.checked=fields.every(x=>x.checked);r.all.indeterminate=!r.all.checked&&fields.some(x=>x.checked);
  });
  root.addEventListener('submit',e=>{e.preventDefault();void work(()=>submit(e.target))});
  root.addEventListener('click',e=>{
   for(const menu of many('.menuwrap[open]'))if(!menu.querySelector('summary').contains(e.target))menu.open=false;
   const b=e.target.closest('button[data-act]');if(!b||b.disabled)return;e.preventDefault();void work(()=>action(b.dataset.act,b.dataset.v))});
  await work(async()=>{
   subscription=supabaseClient.auth.onAuthStateChange?.((evt,s)=>{if(evt==='SIGNED_OUT'||s?.user?.id&&s.user.id!==user)stop()})?.data?.subscription;
   profile=await rpc('access');
   if(fbAllowed()&&typeof window.stopflowGoogle==='function'){
    google=window.stopflowGoogle({E,brand,btn,badge,tip,empty,date,time,signal,valid,draw,ico,menu,fbDate,connectedCard,
     publish:allow('publish'),find:one,writeHints:writingOptions,refreshTools:rewriteTools,
     async assist(task,abort){
      const {data}=await supabaseClient.auth.getSession(),session=data?.session;
      if(!valid()||session?.user?.id!==user||!session?.access_token)throw Error('SESSION');
      if(abort.aborted||document.hidden||!google?.active()||!allow('publish'))return;
      const response=await fetch('/api/facebook-draft',{method:'POST',redirect:'error',cache:'no-store',signal:abort,
       headers:{'content-type':'application/json',authorization:'Bearer '+session.access_token},body:JSON.stringify(task)});
      if([401,403].includes(response.status))return {error:'denied'};
      if(response.status===400&&task.operation==='proofread')return {error:'correction_unsafe'};
      if(response.ok)return response.json();
     },
     progress:label=>{const el=one('.g-progress');if(el)el.textContent=label},current:()=>current(user),
     invoke:(body,signal)=>supabaseClient.functions.invoke('stopflow-google',{body,signal})});
   }
   await go(initial);
  });
  opening.remove();
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!active)check(true)});
 window.stopflowRelation=Object.freeze({open,summary,decorate});
})();
