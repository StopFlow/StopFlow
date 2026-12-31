// Scheduling is a separate, revocable authorization. Only this service can seal it.
// Browser references and interactive tickets still expire at their original deadlines.
import {open,seal,useLink,configured} from './rc-google-session.mjs';
import {outbox} from './rc-outbox-store.mjs';
const label=j=>['outbox-v1',j.id,j.actor,j.channel,j.target].join(':');
export function deliveries({sql,google,fb}){
  const requireFB=()=>{if(!fb.enabled||!fb.secret)throw Error('denied')};
  async function googleLink(who,task){
    if(!configured(google))throw Error('denied');
    const db=google.db(),row=await db.link(who);
    if(!row||row.attempt!==task.attempt)throw Error('stale');
    return useLink(google,db,who,task,row);
  }
  async function prepare(who,x){
    const {channel,text,ref}=x;
    const job={id:crypto.randomUUID(),actor:who.actor,channel};
    let auth,secret,important;
    if(channel==='google'){
      const attempt=x.attempt;
      if(!/^[a-f0-9]{64}$/.test(attempt))throw Error('invalid');
      const p=await googleLink(who,{action:'prepare_reply',ref,text,attempt,forQueue:true});
      if(p.result!=='prepared')throw Error('changed');
      const proof=await open(google.secret,{...who,attempt,stage:'google-publication',sealed:p.ticket});
      important=p.important;secret=google.secret;
      job.target=await fb.hash('google:'+proof.rev);
      auth={attempt,proof};
    }else{
      requireFB();
      const p=await fb.reply(sql,who,fb.secret,fb.fetcher,{action:'reply_review',message:text,ref});
      if(p.stage!=='review')throw Error('changed');
      const link=await fb.link(who);
      const proof=JSON.parse(await fb.unseal(fb.secret,'approve:'+link,p.ticket));
      if(!proof.can||proof.check!=='clear'||proof.important===undefined)throw Error('stale');
      important=proof.important;secret=fb.secret;
      // Do not store even the closed AI brief in the delivery envelope.
      delete proof.brief;
      job.target=await fb.hash('facebook:'+proof.target);
      auth={link,proof};
    }
    const payload=await fb.seal(secret,label(job),JSON.stringify({auth,text,session:who.session,limit:Date.now()+43200000}));
    return {...job,payload,important,until:auth.proof.until};
  }
  async function deliver(job){
    const isGoogle=job.channel==='google';
    if(!isGoogle)requireFB();
    const secret=isGoogle?google.secret:fb.secret;
    const {auth,text,session,limit}=JSON.parse(await fb.unseal(secret,label(job),job.payload));
    const who={actor:job.actor,session,canPublish:true};
    await outbox(sql,who).active();
    // A short internal capability is derived only after the row has been claimed.
    // The provider code re-reads the exact thread/version and takes its usual write lock.
    const until=Math.min(+new Date(job.expires),limit,Date.now()+75000);
    if(!(until>Date.now()))throw Error('expired');
    const proof={...auth.proof,until};
    if(isGoogle){
      const {attempt}=auth;
      const ticket=await seal(secret,{...who,attempt},'google-publication',proof);
      const r=await googleLink(who,{action:'publish_reply',ticket,text,confirmed:true,attempt,scheduled:true});
      return r.result;
    }
    if(await fb.link(who)!==auth.link)throw Error('denied');
    const ticket=await fb.seal(secret,'approve:'+auth.link,JSON.stringify(proof));
    const result=await fb.reply(sql,who,secret,fb.fetcher,{action:'reply_publish',ticket,message:text,confirm:true,scheduled:true});
    return result.state==='refused'?'rejected':result.state;
  }
  return {prepare,deliver};
}
