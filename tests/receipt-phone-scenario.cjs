'use strict';
const a=require('node:assert/strict'),crypto=require('node:crypto'),sharp=require('sharp'),fs=require('node:fs'),path=require('node:path');
module.exports=async({page,http,idle,shot,checks,actor,aiCount,engine})=>{
 await page.locator('.sf110-lobby').waitFor();await page.waitForFunction(()=>Boolean(stopflowReceipts.state.context?.suppliers)&&!stopflowReceipts.state.busy);
 const uid=()=>crypto.randomUUID(),id=uid(),fid=uid(),supplier=http.suppliers[0].id;
 const image=await sharp({create:{width:1200,height:1600,channels:3,background:'white'}}).png().toBuffer(),file={id:fid,document_id:id,path:id+'/'+fid,purpose:'original',sha256:crypto.createHash('sha256').update(image).digest('hex'),bytes:image.length,mime:'image/png',name:'BON-29-PRODUITS-FICTIF.png'};
 const reading={kind:'delivery',number:'TEST-SMARTPHONE-29',date:'2026-12-07',received_at:'2026-12-07T11:08:00Z',supplier_id:supplier,workflow_version:'guided1',pages:[{file_id:fid,sha256:file.sha256,rotation:0,reading_state:'success',recognized_count:29}],lines:Array.from({length:29},(_,i)=>({source_line_id:uid(),source_file_id:fid,source_sha256:file.sha256,source_page:1,type:'product',department:'cuisine',supplier_reference:'MET-FICTIF-'+String(i+1).padStart(3,'0'),description:i===0?'Yaourt nature brassé — marchandise fictive':i===28?'Dernier produit fictif — fromage à pâte pressée affiné, conditionnement familial':'Produit frais fictif '+(i+1),quantity:i===1?'3,5':'2',unit:'kg',unit_price:'4,50',currency:'EUR',basis:'HT',price_printed:true,temperature:'',temperature_category:'cold',temperature_relevant:true,packaging_intact:'',observations:'',quantity_diff:false,conformity:'',uncertain_fields:[]})),containers:[],missing_lines:[]};
 const doc={id,revision:1,kind:'delivery',departments:['cuisine'],author_id:actor,created_at:'2026-12-07T11:08:00Z',phase:'draft',receipt_state:'draft',document_number:reading.number,document_date:reading.date,supplier_id:supplier,reading,receipt_draft:structuredClone(reading),payload:{}};
 // Saved-record substitute for METRO 047/188; no live document is changed.
 http.suppliers[0].name='METRO — fournisseur fictif';reading.number='047/188';doc.document_number=reading.number;
 Object.assign(reading.lines[0],{supplier_reference:'3119930',description:'Orangettes — produit fictif',quantity:'1',unit:'',pack_unit:'',pack_quantity:'',unit_price:'4,150',currency:'EUR',basis:'',uncertain_fields:['unit']});
 Object.assign(reading.lines[1],{description:'Produit fictif sans catégorie confirmée',temperature_category:'unknown',temperature_relevant:false,unit_price:'',line_total:'4,50'});doc.receipt_draft=structuredClone(reading);
 // The old mobile draft includes an offer with a previous packaging tap.
 reading.lines[2].unit='5';
 reading.lines.splice(9,0,{...reading.lines[1],source_line_id:uid(),description:'Offre Achetez Plus Payez Moins',supplier_reference:'',quantity:'',unit:'',packaging_intact:'yes'});
 doc.receipt_draft=structuredClone(reading);
 http.docs.set(id,doc);http.files.set(fid,file);http.objects.set(file.path,image);
 await page.evaluate(async id=>{await stopflowReceiptReading.resume(id)},id);await idle();
 const rect=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right}};
 const diag=()=>page.evaluate(()=>{const box=s=>{const n=document.querySelector(s),r=n?.getBoundingClientRect();return n?{x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom,scroll:n.scrollHeight,client:n.clientHeight,overflow:getComputedStyle(n).overflowY}:null};return {width:innerWidth,height:innerHeight,documentScroll:document.scrollingElement.scrollHeight,filters:box('.sf110-sheet-top'),sheet:box('.sf110-sheet'),first:box('[data-guide-line="0"]'),last:box('[data-guide-line="28"]'),footer:box('.sf110-footer'),products:box('.sf110-products'),scrollers:[...document.querySelectorAll('#sf102Receipts *')].filter(n=>n.getClientRects().length&&/^(auto|scroll)$/.test(getComputedStyle(n).overflowY)&&n.scrollHeight>n.clientHeight+1).map(n=>n.className)}});
 if(process.env.STOPFLOW_PHONE_DIAG==='1'){for(const w of [375,390,1024]){await page.setViewportSize(w===1024?{width:w,height:768}:{width:w,height:w===375?812:844});await idle();console.log(JSON.stringify({before:await diag()}));await shot('PHONE-AVANT-'+w)}return;}
 const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const show=async i=>{await page.locator('[data-guide-line="'+i+'"]').evaluate(n=>{const box=n.closest('.sf110-sheet');box.scrollTop+=n.getBoundingClientRect().top-box.getBoundingClientRect().top-9;});await settle();};
 const linePosition=i=>page.locator('[data-guide-line="'+i+'"]').evaluate(n=>n.getBoundingClientRect().top);
 const stable=async(i,y)=>{await settle();a(Math.abs(await linePosition(i)-y)<3,'POSITION_ARTICLE_'+i+'_'+JSON.stringify(await page.locator('[data-guide-line="'+i+'"]').evaluate(n=>{const b=n.closest('.sf110-sheet');return {y:n.getBoundingClientRect().top,scroll:b.scrollTop,max:b.scrollHeight-b.clientHeight,observation:!!n.querySelector('.sf117-observation')}}))+'_expected_'+y);};
 await page.evaluate(()=>{window.__phoneEvents=[];window.addEventListener('click',e=>{const b=e.target.closest?.('[data-receipt]');if(b)window.__phoneEvents.push({action:b.dataset.receipt,key:b.dataset.key||'',trusted:e.isTrusted});},true);});
 const sizes=[];
 for(const width of [375,390]){
  await page.setViewportSize({width,height:width===375?812:844});await settle();
  await page.locator('.sf110-sheet').evaluate(n=>n.scrollTop=0);await settle();
  a.equal(await page.locator('.sf110-product-row').count(),29);
  a.equal(await page.evaluate(()=>stopflowReceipts.state.data.excluded_lines.filter(l=>l.description==='Offre Achetez Plus Payez Moins').length),1);
  a.equal((await page.locator('[data-guide-line="2"] .sf124-quantity').innerText()).trim(),'· Qté 2');
  const topButtons=page.locator('.sf110-context>[data-receipt]');
  a.deepEqual(await topButtons.allInnerTexts(),['‹','Fournisseur','Bon']);
  const header=await page.locator('.sf110-context').evaluate(n=>{const b=[...n.querySelectorAll(':scope>[data-receipt]')].map(e=>e.getBoundingClientRect()),h=n.querySelector('h2').getBoundingClientRect(),p=n.querySelector('.sf124-receipt-heading p'),r=p.getBoundingClientRect();return {title:{h:h.height,y:h.y,margin:getComputedStyle(n.querySelector('h2')).margin},paragraph:{h:r.height,y:r.y,margin:getComputedStyle(p).margin},buttons:b.map(x=>({x:x.x,y:x.y,w:x.width,h:x.height})),sameRow:b.every(x=>Math.abs(x.y-b[0].y)<1&&x.width>=44&&x.height>=44),titleBelow:h.top>=b[0].bottom,infoBelow:r.top>=h.bottom,infoSingleLine:r.height<=18,info:p.innerText,height:n.getBoundingClientRect().height}});
  a(header.sameRow&&header.titleBelow&&header.infoBelow&&header.infoSingleLine&&header.height<=112,'EN_TETE_SMARTPHONE_COMPACT_'+JSON.stringify(header));a(header.info.includes('047/188')&&header.info.includes('07/12/2026'));
  const first=page.locator('[data-guide-line="0"]');
  const facts=(await first.locator('.sf116-secondary [data-field=supplier_reference],.sf124-quantity,.sf116-secondary [data-field=unit_price]').allInnerTexts()).join(' ').replace(/\s+/g,' ').trim();
  a.equal(facts,'Réf. 3119930 · Qté 1 · 4,15 €');
  a((await page.locator('[data-guide-line="1"] [data-field=unit_price]').innerText()).includes('Prix à vérifier'));
  a.equal(await page.evaluate(()=>stopflowReceipts.state.data.lines[0].unit_price),'4,150');a.equal(await page.evaluate(()=>stopflowReceipts.state.data.lines[0].unit),'');
  if(width===375){
   const revision=doc.revision;await page.locator('.sf110-context>[data-receipt=guide-home]').tap();await page.locator('.sf110-lobby').waitFor();a.equal(doc.revision,revision);
   await page.evaluate(async id=>{await stopflowReceiptReading.resume(id)},id);await idle();await settle();
   await page.locator('.sf110-context>[data-receipt=original]').tap();await page.locator('[data-original-viewer]').waitFor();await page.locator('[data-original-close]').tap();await settle();
   a.equal(await page.evaluate(()=>stopflowReceipts.state.data.lines[0].unit_price),'4,150');
   const options=page.locator('.sf119-options');await options.locator('summary').tap();a(await options.locator('[data-receipt=ai-scan]').isVisible());await options.locator('summary').tap();await settle();
  }
  checks.push(engine.toUpperCase()+'_'+width+'_EN_TETE_TROIS_COMMANDES_PRIX_LU_SANS_UNITE_REPRISE_ORIGINAL_OPTIONS');
  const required=first.locator('.sf116-measure>[data-receipt=sheet-temperature]'),optional=page.locator('[data-guide-line="1"] .sf116-measure>[data-receipt=sheet-temperature]');
  a.equal(await required.getAttribute('data-temperature-pending'),width===375?'true':'false');
  a.equal(await optional.getAttribute('data-temperature-pending'),'false');
  if(width===375){a((await required.innerText()).includes('Température à saisir'));a.equal(await required.evaluate(n=>getComputedStyle(n).borderTopColor),'rgb(23, 92, 206)');}
  a.notEqual(await optional.evaluate(n=>getComputedStyle(n).borderTopColor),'rgb(23, 92, 206)');


  const layout=await diag();sizes.push(layout);a(layout.filters.bottom<=layout.first.y,'COMPTEURS_PREMIER_PRODUIT');a(layout.first.bottom<=layout.sheet.bottom,'PREMIER_PRODUIT_COMPLET');a(layout.documentScroll<=layout.height+1,'PAS_DE_DEFILEMENT_PAGE');a(layout.footer.h<=60,'BARRE_COURTE');
  a.equal(await page.locator('[data-receipt=guide-save]').innerText(),'Brouillon');a.equal(await page.locator('[data-receipt=control-finish]').innerText(),'Terminer la réception');
  const horizontal=await page.locator('.sf118-control-actions .btn').evaluateAll(nodes=>nodes.every(n=>{const r=n.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(n);const rects=[],walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const t=walker.currentNode;if(!t.textContent.trim()||!t.parentElement.getClientRects().length)continue;const textRange=document.createRange();textRange.selectNodeContents(t);rects.push(...[...textRange.getClientRects()].filter(x=>x.width&&x.height));}return r.height>=44&&rects.every(x=>x.left>=r.left-1&&x.right<=r.right+1&&x.top>=r.top-1&&x.bottom<=r.bottom+1)&&Math.max(...rects.map(x=>x.top))-Math.min(...rects.map(x=>x.top))<2}));a(horizontal,'TEXTES_BOUTONS_HORIZONTAUX');
  const overflow=await page.evaluate(()=>[...document.querySelectorAll('#sf102Receipts .sf119-wide-control,#sf102Receipts .sf110-footer')].some(n=>n.getBoundingClientRect().right>innerWidth+.5||n.scrollWidth>n.clientWidth+1));a(!overflow,'PAS_DE_DEBORDEMENT_HORIZONTAL');
  if(width===390&&engine==='chromium'){
   const cdp=await page.context().newCDPSession(page);
   const rules=await page.evaluateHandle(()=>{
    const list=[];
    for(const sheet of document.styleSheets){
     if(sheet.href&&new URL(sheet.href).origin!==location.origin)continue;
     for(const rule of sheet.cssRules){
      if(!(rule instanceof CSSMediaRule))continue;
      const before=rule.media.mediaText,after=before.replace(/\(display-mode:\s*standalone\)/g,'(min-width: 0px)');
      if(before!==after){list.push([rule,before]);rule.media.mediaText=after;}
     }
    }
    return list;
   });
   try{
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:47,bottom:34}});await settle();await settle();
    const inset=await page.evaluate(()=>{
     const box=s=>document.querySelector(s).getBoundingClientRect();
     const bar=box('#sfPilotToolbar'),nav=box('.sf110-context>[data-receipt=guide-home]');
     return {top:bar.top,bar:bar.bottom,nav:nav.top,tools:box('#sfPilotToolbar [data-pilot-tools]').top};
    });
    a(Math.abs(inset.top)<=1&&inset.tools>=47&&inset.nav>=inset.bar-1,'EN_TETE_INSTALLE_'+JSON.stringify(inset));
    checks.push('TELEPHONE_INSTALLE_SANS_DOUBLE_MARGE_NI_CHEVAUCHEMENT');
   }finally{
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}});
    await rules.evaluate(list=>{for(const [rule,before] of list)rule.media.mediaText=before;});await rules.dispose();await cdp.detach();await settle();await settle();
   }
  }
  await shot('PHONE-'+width+'-PREMIER-PRODUIT');
  // The same primary button changes action when the first missing field is shown.
  const layoutWithIssue=await page.locator('[data-control-primary]').evaluate(b=>{
   const footer=b.closest('.sf118-control-footer'),status=footer.querySelector('[data-control-status]'),draft=footer.querySelector('[data-receipt=guide-save]');
   const old=[b.dataset.receipt,b.textContent,status.hidden,status.textContent];
   b.dataset.receipt='guide-required';b.textContent='Renseigner';status.hidden=false;status.textContent='Produit de test — quantité du bon à vérifier';
   const result={label:draft.innerText,height:footer.getBoundingClientRect().height,overflow:footer.scrollWidth>footer.clientWidth+1};
   [b.dataset.receipt,b.textContent,status.hidden,status.textContent]=old;return result;
  });
  a.equal(layoutWithIssue.label,'Brouillon');a(layoutWithIssue.height<125&&!layoutWithIssue.overflow,'PIED_MOBILE_RENSEIGNER_'+JSON.stringify(layoutWithIssue));checks.push(engine.toUpperCase()+'_'+width+'_BROUILLON_RENSEIGNER');
  // Visit every product and all its controls in the sole working scroll.
  for(let i=0;i<29;i++){
   await show(i);const row=page.locator('[data-guide-line="'+i+'"]');
   const geometry=await row.evaluate(n=>{const box=n.closest('.sf110-sheet').getBoundingClientRect(),r=n.getBoundingClientRect(),footer=document.querySelector('.sf110-footer').getBoundingClientRect();const controls=[...n.querySelectorAll('.sf116-measure>.btn,.sf116-packaging label')].map(e=>{const b=e.getBoundingClientRect();return b.width>=44&&b.height>=44&&b.top>=box.top&&b.bottom<=footer.top});const name=n.querySelector('.sf110-product strong');return {visible:r.top>=box.top&&r.bottom<=footer.top,controls:controls.every(Boolean),count:controls.length,fullName:name.scrollHeight<=name.clientHeight+1}});
   a(geometry.visible&&geometry.controls&&geometry.count===3&&geometry.fullName,'CONTROLES_ACCESSIBLES_'+i+'_'+width);
  }
  await shot('PHONE-'+width+'-DERNIER-PRODUIT');
  // Use real browser taps and the existing keypad at the start, middle and end.
  for(const [i,value] of [[0,'3,5'],[14,'-18'],[28,'0']]){
   await show(i);const row=page.locator('[data-guide-line="'+i+'"]'),y=await linePosition(i);
   await row.locator('[data-receipt=sheet-temperature]').tap();await page.locator('[data-key=Effacer]').tap();
   for(const k of value.replace('-','−'))await page.locator('[data-receipt=temperature-key][data-key="'+k+'"]').tap();
   await page.locator('[data-receipt=temperature-ok]').tap();await stable(i,y);a.equal(await page.locator('.sf111-keypad').count(),0,'PAVE_FERME_SANS_REOUVERTURE_PAR_CLIC_RETARDE');
   a.equal(await page.evaluate(i=>String(stopflowReceipts.state.data.lines[i].temperature),i),value);
   await row.locator('.sf116-packaging label:has(input[value=yes])').tap();await stable(i,y);
   a.equal(await row.locator('.sf116-measure>[data-receipt=sheet-temperature]').getAttribute('data-temperature-pending'),'false');
   a((await row.locator('.sf110-status').innerText()).includes('✓ Contrôlé'));
   a.equal(await row.locator('.sf110-product strong').evaluate(n=>getComputedStyle(n).color),'rgb(23, 100, 60)');

   await row.locator('.sf116-packaging label:has(input[value=no])').tap();await stable(i,y);
   a(await row.locator('.sf125-damaged').isVisible());a.equal(await row.locator('.sf125-damaged').innerText(),'✕ Emballage non conforme');if(!await page.evaluate(i=>stopflowReceipts.state.data.lines[i].observations,i))a(!(await row.locator('.sf110-status').innerText()).startsWith('✓ Contrôlé'));
   const note=row.locator('.sf117-observation input');await note.fill('Emballage de test à vérifier');await stable(i,y);await note.blur();
   a.equal(await page.evaluate(i=>stopflowReceipts.state.data.lines[i].observations,i),'Emballage de test à vérifier');
   a((await row.locator('.sf110-status').innerText()).includes('✓ Contrôlé'));a(await row.locator('.sf125-damaged').isVisible());
  }
  // A genuinely empty temperature has not become 0 while another row accepted 0.
  a.equal(await page.evaluate(()=>stopflowReceipts.state.data.lines[1].temperature),'');
  a.equal(await page.evaluate(()=>String(stopflowReceipts.state.data.lines[28].temperature)),'0');
  a.equal(await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)<=innerWidth+1),true);
  await show(28);await shot('PHONE-'+width+'-CONTROLES-SAISIS');checks.push(engine.toUpperCase()+'_'+width+'_29_PRODUITS_UN_SCROLL_COMPTEURS_BARRE_HORIZONTALE_POSITION_TEMPERATURE_OUI_NON_REMARQUE');
 }
 await page.locator('[data-receipt=guide-save]').tap();await page.locator('.sf110-lobby').waitFor();await page.locator('[data-receipt=open-document][data-id="'+id+'"]').tap();await idle();await settle();a.equal(doc.reading.lines.length,29);a.equal(doc.reading.lines[0].temperature,'3,5');a.equal(doc.reading.lines[14].temperature,'-18');a.equal(String(doc.reading.lines[28].temperature),'0');a.equal(doc.reading.lines[28].packaging_intact,'no');a.equal(aiCount(),0);checks.push('BROUILLON_29_LIGNES_REOUVERT_MESURES_EMBALLAGE_REMARQUES_PHOTO_CONSERVES_SANS_SCAN');
 checks.push('REQUIS_BLEU_FACULTATIF_NEUTRE_NOM_VERT_EMBALLAGE_NON_CONFORME_POSITION_ET_REPRISE');
 await page.setViewportSize({width:1024,height:768});await settle();await page.locator('.sf110-sheet').evaluate(n=>n.scrollTop=0);await settle();
 const tablet=await page.locator('.sf110-line-summary').first().evaluate(n=>({columns:getComputedStyle(n).gridTemplateColumns.split(' ').length,name:getComputedStyle(n.querySelector('strong')).fontSize,display:getComputedStyle(n.querySelector('.sf123-catalogue-label')).display}));a.equal(tablet.columns,3);a.equal(tablet.name,'14px');a.notEqual(tablet.display,'none');a.equal(await page.locator('[data-receipt=guide-save]').innerText(),'Garder en brouillon');await shot('PHONE-TABLETTE-PRESERVEE');checks.push('TABLETTE_1024_768_GRILLE_ET_COMMANDES_CONSERVEES');
 for(const viewport of [{width:834,height:1112},{width:1440,height:900}]){
  await page.setViewportSize(viewport);await settle();
  a.deepEqual(await page.locator('.sf110-context>[data-receipt]').allInnerTexts(),['‹ Réception marchandises','Voir le fournisseur','▧ Voir le bon']);
  a.equal(await page.locator('.sf110-context').evaluate(n=>getComputedStyle(n).display),'flex');
  a.equal(await page.locator('[data-guide-line="0"] [data-field=unit_price]').innerText(),'À vérifier');
  a.equal(await page.locator('[data-guide-line="0"] [data-field=supplier_reference]').innerText(),'3119930');
 }
 checks.push('TABLETTE_834_PORTRAIT_ORDINATEUR_1440_EN_TETE_ET_PRIX_LEGACY_INCHANGES');
 await page.setViewportSize({width:375,height:812});await settle();await show(0);
 const unitRow=page.locator('[data-guide-line="0"]'),unitAction=unitRow.locator('[data-receipt=guide-unit]');
 a.equal(await unitAction.innerText(),'Unité ?');
 a.equal(await unitRow.locator('.sf124-quantity [data-receipt]').count(),0);
 await unitAction.tap();await settle();
 await unitRow.locator('.sf108-edit [data-line=unit]').waitFor({state:'visible'});
 a.equal(await page.evaluate(()=>stopflowReceipts.state.data.lines[0].unit),'');
 a.equal(await page.evaluate(()=>stopflowReceipts.state.data.lines[0].unit_price),'4,150');
 checks.push('UNITE_A_VERIFIER_DISTINCTE_DE_LA_QUANTITE_SANS_INVENTER_DE_VALEUR');
 // Completed controls have different labels: never force them into the draft's short bar.
 doc.receipt_state='complete';doc.phase='received';await page.setViewportSize({width:375,height:812});await page.evaluate(async id=>{stopflowReceiptReading.enter();await stopflowReceiptReading.resume(id)},id);await idle();await settle();
 a.equal(await page.locator('.sf118-control-actions [data-receipt=control-finish]').count(),0);a.equal(await page.locator('.sf118-control-actions [data-receipt=control-correct]').count(),1);
 a(await page.locator('.sf118-control-actions .btn').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1&&n.getBoundingClientRect().right<=innerWidth+1)),'HISTORIQUE_COMMANDES_NON_TRONQUEES');checks.push('HISTORIQUE_TERMINE_COMMANDES_CONSERVEES_SANS_FORCER_BARRE_BROUILLON');
 fs.writeFileSync(path.join(process.env.STOPFLOW_CONTROL_BROWSER_OUTPUT,'mesures-phone.json'),JSON.stringify({resultat:'PASS',engine,dimensions:[375,390],produits:29,sizes,tablet,serveur:'HTTP_SIMULE',openai_reel:false,appareil_physique:false},null,2));
};
