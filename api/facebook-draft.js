'use strict';
// A draft can never publish. Only the authenticated pilot grants a metered
// generation. Meta credentials, private notes and raw reviews stay out of this API.
const TARGET = 'https://mmrdpyhoawwoplbzqwag.supabase.co';
const BRANCH = 'pilot/stopflow-v1-20261117';
const ORIGIN = 'https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app';
const styles = new Map([
 ['naturel','Simple et chaleureux, 2 ou 3 phrases, comme un restaurateur qui répond en personne.'],
 ['court','Très bref et humain, 1 ou 2 phrases, au plus 35 mots.'],
 ['posé','Calme et professionnel, sans jargon, au plus 4 phrases.'],
]);
const tags = new Set(['accueil','chocolat chaud','vin chaud','température des boissons','attente','service en salle',
 'portion','prix','lunch','tarte al djote','cuisson','température des plats','viande','réservation','horaires',
 'régime ou allergie','cadre','propreté','boissons','repas']);
const tones = new Map([
 ['déçu','Client déçu. Présente des excuses précises, sans justifier la situation. Invite à échanger en privé si pertinent.'],
 ['mitigé','Avis mitigé. Remercie puis reconnais le désagrément sans attribuer au client un compliment précis.'],
 ['satisfait','Client satisfait. Remercie avec simplicité et fais référence au sujet du retour.'],
 ['question','Demande de renseignement. Invite à nous contacter en privé, sans inventer la réponse ou confirmer une réservation.'],
 ['neutre','Retour sans sentiment clair. Remercie pour le message, sans présumer la satisfaction.'],
]);
const fail = (error,http=200) => ({http,data:{error}});
function modelRequest(info,style) {
 const t=info?.context?.tags, tone=info?.context?.tone;
 if(!tones.has(tone)||!Array.isArray(t)||t.length>4||!t.every(x=>tags.has(x))||!styles.has(style))throw Error('brief');
 return {model:'gpt-5.4-mini',store:false,reasoning:{effort:'none'},max_output_tokens:260,
  instructions:[
   'Rédige seulement une réponse publique en français belge pour une brasserie de Nivelles. Écris au nom de l’équipe avec « nous ». Aucun titre, guillemet, signature, emoji ou mot à compléter.',
   info.formal===false?'Tutoie la personne.':'Vouvoie la personne.',
   'Les thèmes sont des indices. Reprends un ou deux sujets précis avec naturel. Ne suppose pas de fait, d’action passée ou d’intention. Ne cite aucun nom et ne mets personne en cause.',
   'Ne promets aucun geste, remboursement ou résultat. Aucune coordonnée, aucun prix, aucun horaire ni garantie alimentaire. Pas de demande de données personnelles en public.',
   styles.get(style),
  ].join(' '),
  input:tones.get(tone)+(t.length?' Sujets évoqués dans le retour : '+t.join(', ')+'.':'')
 };
}
function readDraft(response,sign){
 if(response?.status!=='completed'||!Array.isArray(response.output))return null;
 const messages=response.output.filter(x=>x.type==='message'&&x.role==='assistant');
 if(messages.length!==1||!Array.isArray(messages[0].content)||messages[0].content.length!==1)return null;
 const bit=messages[0].content[0];
 if(bit.type!=='output_text'||typeof bit.text!=='string')return null;
 const s=bit.text.trim().replace(/\s*\n*L[’']équipe de L[’']Union[.!]?\s*$/i,'').trim();
 if(s.length<8||s.length>950||/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069<>@€\[\]]|https?:|www\.|\d{3}|rembours|geste commercial|offrons|gratuit|garantiss|offrirons/iu.test(s))return null;
 return s+(sign?'\n\nL’équipe de L’Union':'');
}
async function bounded(r,limit) {
 if(!r.ok||!r.body)throw Error('upstream');
 let size=0;const chunks=[];
 for await(const b of r.body){size+=b.length;if(size>limit)throw Error('size');chunks.push(Buffer.from(b));}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function run(input,auth,origin,env,fetcher=fetch){
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==BRANCH||env.STOPFLOW_SUPABASE_URL!==TARGET||origin!==ORIGIN||
    !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth||'')||auth.length>10000)return fail('denied',403);
 if(!input||Object.keys(input).sort().join(',')!=='consent,ref,requestId,style'||input.consent!==true||
    typeof input.ref!=='string'||!/^[A-Za-z0-9+/=]{40,1600}$/.test(input.ref)||!styles.has(input.style)||
    typeof input.requestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.requestId))return fail('invalid',400);
 if(!env.OPENAI_API_KEY||!env.STOPFLOW_AI_LEDGER_TOKEN||!env.STOPFLOW_SUPABASE_PUBLIC_KEY||env.STOPFLOW_FACEBOOK_AI==='disabled')return fail('ai_disabled');
 try{
  const permission=await fetcher(TARGET+'/functions/v1/stopflow-facebook',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
   headers:{authorization:auth,apikey:env.STOPFLOW_SUPABASE_PUBLIC_KEY,'content-type':'application/json',origin:ORIGIN,'x-stopflow-ledger':env.STOPFLOW_AI_LEDGER_TOKEN},
   body:JSON.stringify({action:'draft_claim',ref:input.ref,requestId:input.requestId,consent:true}),
  });
  if([401,403].includes(permission.status))return fail('denied',403);
  const grant=await bounded(permission,4096);
  if(grant.stage!=='reserved')return fail(['ai_limit','ai_used','stale','denied','engagement'].includes(grant.error)?grant.error:'ai_disabled');
  const body=modelRequest(grant,input.style);
  const r=await fetcher('https://api.openai.com/v1/responses',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(28000),
    headers:{authorization:'Bearer '+env.OPENAI_API_KEY,'content-type':'application/json'},
    body:JSON.stringify(body),
  });
  const draft=readDraft(await bounded(r,50000),grant.sign===true);
  if(!draft)return fail('ai_unavailable');
  return {http:200,data:{draft,warning:grant.warning===true}};
 }catch{return fail('ai_unavailable')}
}
async function handler(req,res) {
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST'||!/^application\/json(?:$|;)/i.test(req.headers['content-type']||''))return res.status(405).json({error:'invalid'});
 const r=await run(req.body,req.headers.authorization,req.headers.origin,process.env);
 return res.status(r.http).json(r.data);
}
module.exports=handler;
module.exports.run=run;
