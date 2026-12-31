// An approval is specific to one text and one review. Never infer consent from selection.
const requireOK=(condition,message='invalid')=>{if(!condition)throw Error(message)};
export const normalize=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\d]+/gu,' ').trim();
export function similar(a,b){
  const words=s=>normalize(s).split(' ').filter(Boolean);
  const x=words(a),y=words(b);
  if(x.join(' ')===y.join(' '))return true;
  if(Math.min(x.length,y.length)<6)return false;
  const pairs=x=>new Set(x.slice(1).map((w,i)=>x[i]+' '+w));
  const l=pairs(x),r=pairs(y);
  return 2*[...l].filter(k=>r.has(k)).length/(l.size+r.size)>=0.8;
}
export async function schedule(task,prepare,save) {
  const {items,spacing}=task;
  requireOK(task.confirmed===true && [5,10,15,30,60].includes(spacing)&&Array.isArray(items)&&items.length>0&&items.length<=10);
  for(const [i,x] of items.entries()){
    requireOK(x&&['google','facebook'].includes(x.channel)&&x.approved===true&&typeof x.text==='string'&&
      x.text.trim()===x.text&&x.text.length>0&&x.text.length<=1200&&!!normalize(x.text)&&
      !/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(x.text)&&
      new TextEncoder().encode(x.text).length<=4096&&typeof x.ref==='string'&&x.ref.length<=2000&&x.ref.length>=40);
    requireOK(!items.slice(0,i).some(y=>similar(x.text,y.text)),'similar');
    requireOK(!items.slice(0,i).some(y=>x.ref===y.ref),'duplicate');
  }
  const jobs=[];
  for(const x of items){
    const job=await prepare(x);
    requireOK(!job.important||x.care===true,'sensitive');
    requireOK(!jobs.some(y=>y.target===job.target),'duplicate');
    jobs.push(job);
  }
  return save(jobs,spacing);
}
// No retry once claimed. A crash leaves a sending row for the watchdog.
export async function dispatch({take,deliver,finish},token){
  requireOK(/^[\w-]{64}$/.test(token),'denied');
  const job=await take(token);
  if(!job)return;
  let result='uncertain';
  try{
    if(new Date(job.expires).getTime()<=Date.now())result='expired';
    else {
      const state=await deliver(job);
      if(['published','pending','rejected','changed','denied','quota','uncertain'].includes(state))result=state;
    }
  }catch(e){
    const reason=e?.code||e?.message;
    if(['stale','already_answered','changed','busy_reply','duplicate','thread_unverified'].includes(reason))result='changed';
    if(['denied','expired','engagement','reply_denied','access','permissions'].includes(reason))result='denied';
    if(['slow','quota','reply_quota'].includes(reason))result='quota';
    if(['reply_refused','refused'].includes(reason))result='rejected';
  }
  await finish(job,result,!['published','pending'].includes(result));
}
export function timelines(rows,earliest,now=Date.now()){
  let next=Math.max(new Date(earliest).getTime(),now);
  return rows.map(({id,channel,state,due,spacing,finished,expires,approved_at})=>{
    if(state==='waiting'){
      next=Math.max(next,new Date(due).getTime());due=new Date(next).toISOString();
      next+=spacing*60000;
    }
    return {id,channel,state,due,spacing,finished,expires,approved_at};
  });
}
