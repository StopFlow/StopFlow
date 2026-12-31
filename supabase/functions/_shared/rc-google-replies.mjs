// Public replies are limited to the exact review and revision selected by a manager.
// Short-lived references use the same session-bound envelope as history cursors.
import { fail, GoogleIssue, safeReview, readOne, sendReply } from "./rc-google.mjs";

const encoder = new TextEncoder();
const refShape = s => typeof s === "string" && /^[A-Za-z0-9+/]{40,2000}={0,2}$/.test(s);
const allowed = x => !x.incomplete && (x.state === "none" || x.state === "published" ||
  (x.state === "rejected" && !!x.answer && !!x.replied));
const validText = s => typeof s === "string" && !!s && s === s.trim() && encoder.encode(s).length <= 4096 &&
  !/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(s);
export const replyAction = action => ["prepare_reply","publish_reply","draft_claim"].includes(action);
export function validTask(task) {
  const keys = Object.keys(task).sort().join(",");
  if (task.action === "draft_claim") {
    return keys === "action,attempt,consent,ref,requestId" && refShape(task.ref) && task.consent === true &&
      typeof task.requestId === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(task.requestId);
  }
  if (!validText(task.text)) return false;
  return task.action === "prepare_reply" ? keys === "action,attempt,ref,text" && refShape(task.ref)
    : task.action === "publish_reply" && keys === "action,attempt,confirmed,text,ticket" &&
      refShape(task.ticket) && task.confirmed === true;
}

// The model receives only a few cues from a closed vocabulary. Never include a
// reviewer, pasted instructions, customer wording, signature or location ID.
export function googleBrief(item) {
  const s = item.body.split(/\(\s*Translated by Google\s*\)/i)[0].toLowerCase().normalize("NFD")
    .replace(/\p{M}/gu,"").replace(/[^a-z0-9]+/g," ").trim();
  const topics = [
    ["attente",/\b(attent[e]s?|attend\w*|lent\w*|wait\w*|wacht\w*)\b/],
    ["service en salle",/\b(service|serveur\w*|personnel|equipe|bediening|staff)\b/],
    ["tarte al djote",/\bdjot\w*/], ["accueil",/accueil|aimable|welcome|onthaal/],
    ["lunch",/lunch|plat du jour/], ["prix",/\b(prix|cher|prijs|prices?)\b/],
    ["portion",/portion|quantite/], ["propreté",/proprete|hygiene|cleanliness/],
    ["réservation",/reserv|booking/], ["cadre",/ambiance|terrasse|cadre|sfeer/],
    ["cuisson",/cuisson|trop cuit/],["boissons",/boisson|biere|drinks/],
    ["repas",/\b(repas|plats?|cuisine|food|eten)\b/],
  ];
  const tags = topics.filter(([,test])=>test.test(s)).slice(0,4).map(([k])=>k);
  const bad = [], good = [];
  if (/attente (?:\w+ ){0,2}(?:demesuree|trop longue|interminable|excessive)|longue attente|attendu (?:trop |tres )?longtemps|\b(?:[4-9]\d|1\d\d) min\w* d attente|long wait/.test(s)) bad.push("longue attente à table");
  if (/decu\w* (?:du|par le) service|service (?:etait |est )?(?:decevant|lent|catastrophique|mediocre)|mauvais service|poor service/.test(s)) bad.push("service décevant");
  if (/trop cher|prix (?:trop )?eleve/.test(s)) bad.push("prix jugé élevé");
  if (/plats? (?:servis? |etai\w* )?(?:froids?|tiedes?)/.test(s)) bad.push("plat pas assez chaud");
  const praise = s.replace(/\b(?:pas|jamais|plus) (?:tres |aussi |si )?(?:excellent|bon|delicieu|parfait)\w*/g,"");
  if (/djot\w* (?:sont |est |toujours |vraiment |un |une |tres )*(?:excellent|delicieu|regal|parfait)|(?:excellent\w*|delicieu\w*) (?:tartes? al )?djot/.test(praise)) good.push("tarte al djote appréciée");
  if (/accueil (?:tres )?chaleureux|excellent accueil|tres bon accueil/.test(praise)) good.push("accueil chaleureux");
  if (/bon lunch|lunch (?:excellent|delicieu|parfait)/.test(praise)) good.push("lunch apprécié");
  const negative = item.rating <= 2 || bad.length || /\b(decu\w*|catastrophique|honteux|mauvais|decevant|deception|disappointed|teleurgesteld)\b/.test(s);
  const tone = negative ? (good.length ? "mitigé" : "déçu") : item.rating >= 4 ? "satisfait" : "neutre";
  return { tone, tags, points:[...bad.slice(0,3),...good].slice(0,4) };
}

async function hash(value) {
  const bytes = await crypto.subtle.digest("SHA-256",encoder.encode(JSON.stringify(value)));
  return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,"0")).join("");
}
const version = (location,id,x) => hash([location,id,x.at,x.updated,x.rating,x.body,x.state,x.replied,x.answer,x.incomplete]);
export async function offerReply(d, row, place, id, item, seal) {
  if (!row.canPublish || !safeReview(id) || !allowed(item)) return;
  item.ref = await seal(d.secret,row,"google-review",{
    id, rev:await version(place.location,id,item), until:Date.now()+600000,
  });
}

export async function reply(d,db,row,task,value,open,seal) {
  const send = task.action === "publish_reply";
  const stage = send ? "google-publication" : "google-review";
  if (!row.canPublish) fail("denied");
  let proof;
  try {
    proof = await open(d.secret,{...row,stage,sealed:send ? task.ticket : task.ref});
  } catch { fail("stale"); }
  if (!safeReview(proof?.id) || !(proof.until>Date.now()) ||
      (send && proof.body !== await hash(task.text))) fail("stale");
  const {id,rev,until}=proof;
  if (task.action==="draft_claim" && !/^[\w-]{64}$/.test(task.serverProof || "")) fail("denied");
  const read = () => readOne(d.fetcher,value.token,value.place,id);
  const before = await read();
  const output = async (result,item) => {
    await offerReply(d,row,value.place,id,item,seal);
    return {result,item};
  };
  if (!allowed(before) || rev !== await version(value.place.location,id,before)) {
    if (task.action==="draft_claim") fail("stale");
    return output("changed",before);
  }
  if (task.action === "draft_claim") {
    const budget = await db.reserveDraft(row,row.attempt,task.requestId,task.serverProof,until);
    if (budget.stage !== "reserved") fail(budget.error || "ai_disabled");
    return {...budget,context:googleBrief(before),rating:before.rating,noComment:!before.body};
  }
  if (before.answer === task.text) fail("unchanged");
  if (Date.now()>=until) fail("stale");
  if (!send) {
    const expires = Math.min(until, Date.now()+120000);
    if(task.forQueue && before.state!=="none")fail("stale");
    return { result:"prepared", ...(task.forQueue?{important:before.rating<=2}:{}), expires, ticket:await seal(d.secret,row,"google-publication",
      {id,rev,until:expires,body:await hash(task.text)}) };
  }
  // Serialize across manager profiles. Never retry anything past this boundary.
  if (!await db.claimReply(row,row.attempt,rev,until)) fail("duplicate");
  try {
    const state = await sendReply(d.fetcher,value.token,value.place,id,task.text);
    const after = await read();
    if (after.answer !== task.text || after.incomplete ||
        (state && state !== "APPROVED" && after.state === "published")) fail("uncertain");
    const outcome=await output(after.state==="published" ? "published" :
      after.state==="pending" ? "pending" : after.state==="rejected" ? "rejected" : "unknown",after);
    if(!task.scheduled&&db.history)await db.history(row.actor,outcome.result).catch(()=>{});
    return outcome;
  } catch (e) {
    if(!task.scheduled&&db.history)await db.history(row.actor,"uncertain").catch(()=>{});
    if (e instanceof GoogleIssue && ["reply_denied","reply_quota","reply_refused"].includes(e.message)) throw e;
    fail("uncertain");
  }
}
