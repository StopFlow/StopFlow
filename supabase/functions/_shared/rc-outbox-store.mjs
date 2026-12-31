import {timelines} from './rc-outbox.mjs';
export function outbox(sql, who) {
  async function active(t){
    const [session]=await t`select 1 from auth.sessions s where s.id=${who.session}::uuid and s.user_id=${who.actor}::uuid
      and (s.not_after is null or s.not_after>clock_timestamp()) and array['access','connections','publish','reviews']::text[] <@ private.rc_rights(s.user_id)`;
    if(!session)throw Error('denied');
  }
  async function lock(t){
    const [g]=await t`select paused,next_at,seen>now()-interval '7 hours' as ready from private.rc_outbox_gate where singleton for update`;
    if(!g)throw Error('unavailable');
    return g;
  }
  async function server(token){
    const [yes]=await sql`select 1 from private.pilot_ai_budget where id and server_token_hash=sha256(convert_to(${token}::text,'UTF8'))`;
    if(!yes)throw Error('denied');
  }
  async function clean(t){
    const stopped=await t`update private.rc_outbox set state='uncertain',payload=null,target=null,finished=clock_timestamp()
      where state='sending' and due<now()-interval '3 minutes' returning 1`;
    if(stopped.length)await t`update private.rc_outbox_gate set paused=true where singleton`;
    await t`update private.rc_outbox set state='expired',payload=null,target=null,finished=clock_timestamp()
      where state='waiting' and expires<=now()`;
    await t`delete from private.rc_outbox where finished<now()-interval '90 days'`;
    return !!stopped.length;
  }
  return {
    server,
    async next(probe){
      return sql.begin(async t=>{
        await lock(t);await clean(t);
        const [g]=await t`update private.rc_outbox_gate set seen=clock_timestamp() where singleton returning paused,next_at`;
        if(g.paused||probe)return null;
        const [row]=await t`select min(due) as due,bool_or(state='sending') as sending from private.rc_outbox where payload is not null`;
        if(!row.due)return null;
        if(row.sending)return 190;
        return Math.max(10,Math.ceil((Math.max(+new Date(g.next_at),+new Date(row.due))-Date.now())/1000)+1);
      });
    },
    active:()=>active(sql),
    async save(jobs,spacing){
      return sql.begin(async t=>{
        await active(t);
        const gate=await lock(t);
        if(await clean(t))gate.paused=true;
        if(!gate.ready)throw Error('unavailable');
        if(gate.paused)throw Error('paused');
        const [{n,ending}]=await t`select count(*)::int as n,max(due+spacing*interval '1 minute') as ending
          from private.rc_outbox where payload is not null`;
        if(n+jobs.length>20)throw Error('full');
        const now=Date.now();
        let due=Math.max(now+100000,+new Date(gate.next_at),+new Date(ending));
        const ids=[];
        for(const j of jobs){
          if(due>=now+11*3600000)throw Error('full');
          if(j.until<=Date.now())throw Error('stale');
          const [row]=await t`insert into private.rc_outbox(id,actor,channel,target,payload,state,due,spacing,expires)
            values(${j.id}::uuid,${who.actor}::uuid,${j.channel},${j.target},${j.payload},'waiting',
              ${new Date(due).toISOString()}::timestamptz,${spacing},now()+interval '12 hours')
            on conflict do nothing returning id`;
          if(!row)throw Error('duplicate');
          ids.push(row.id);due+=spacing*60000;
        }
        return {stage:'queued',ids};
      });
    },
    async manage(action,id){
      return sql.begin(async t=>{
        await active(t);
        const gate=await lock(t);
        if(await clean(t))gate.paused=true;
        if(action==='pause'||action==='resume'){
          gate.paused=action==='pause';
          await t`update private.rc_outbox_gate set paused=${gate.paused} where singleton`;
        }
        if(action==='cancel'){
          if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('invalid');
          const [row]=await t`update private.rc_outbox set state='cancelled',finished=clock_timestamp(),payload=null,target=null
            where id=${id}::uuid and state='waiting' returning id`;
          if(!row)throw Error('changed');
        }
        const rows=await t`select id,channel,state,due,spacing,finished,expires,approved_at
          from private.rc_outbox where finished is null or finished>now()-interval '30 days'
          order by (finished is null) desc,case when finished is null then due end asc,finished desc limit 120`;
        const stats=await t`select channel,state,count(*)::int as n from private.rc_outbox
          where finished>now()-interval '30 days' group by channel,state`;
        return {stage:'queue',ready:!!gate.ready,paused:gate.paused,rows:timelines(rows,gate.next_at),stats};
      });
    },
    async take(token){
      return sql.begin(async t=>{
        const gate=await lock(t);
        if(await clean(t)||gate.paused||+new Date(gate.next_at)>Date.now())return null;
        const [job]=await t`update private.rc_outbox set state='sending',due=clock_timestamp() where id=(
          select id from private.rc_outbox where state='waiting' and due<=clock_timestamp()
            and expires>clock_timestamp() and not exists(select from private.rc_outbox where state='sending')
            order by due,id limit 1 for update skip locked)
          returning id,actor,channel,payload,spacing,target,expires`;
        if(job)await t`update private.rc_outbox_gate set next_at=clock_timestamp()+ ${job.spacing}::int*interval '1 minute' where singleton`;
        return job;
      });
    },
    async finish(job,result,pause){
      await sql.begin(async t=>{
        await lock(t);
        const [row]=await t`update private.rc_outbox set state=${result},payload=null,target=null,finished=clock_timestamp()
          where id=${job.id}::uuid and state='sending' returning 1`;
        if(row)await t`update private.rc_outbox_gate set paused=paused or ${pause},
          next_at=greatest(next_at,clock_timestamp()+${job.spacing}::int*interval '1 minute') where singleton`;
      });
    },
    async sample(key,id){
      return sql.begin(async t=>{
        await active(t);
        const [auth]=await t`select 1 from private.pilot_ai_budget where id and server_token_hash=sha256(convert_to(${key}::text,'UTF8'))`;
        if(!auth)throw Error('denied');
        const [cfg]=await t`select cap_cents,warn,date_trunc('month',now() at time zone 'Europe/Brussels')::date::text as period from private.rc_config where singleton for update`;
        const [{n}]=await t`select count(*)::int as n from private.rc_fb_ai_slots where period=${cfg.period}::date`;
        if(!cfg.cap_cents||n>=cfg.cap_cents)throw Error('ai_limit');
        const [row]=await t`insert into private.rc_fb_ai_slots(request_id,actor,period) values(${id}::uuid,${who.actor}::uuid,${cfg.period}::date) on conflict do nothing returning 1`;
        if(!row)throw Error('ai_used');
        return {stage:'reserved',warning:(n+1)*100>=cfg.cap_cents*cfg.warn};
      });
    }
  };
}
