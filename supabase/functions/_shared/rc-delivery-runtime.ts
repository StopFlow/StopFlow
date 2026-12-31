import {runtime as google} from './rc-google-runtime.ts';
import {database,hash,seal,unseal,type DB,type Identity} from './rc-fb-store.ts';
import {replyAction,configOk} from './rc-fb-replies.ts';
import {deliveries} from './rc-delivery.mjs';
import {outbox} from './rc-outbox-store.mjs';
let pool: DB|undefined;
export function channelServices(who?: Identity) {
  const sql=pool??=database();
  const fb={
    secret:Deno.env.get('STOPFLOW_FACEBOOK_APP_SECRET')?.trim()||'',
    enabled:Deno.env.get('STOPFLOW_FACEBOOK_PUBLIC_REPLIES')!=='disabled'&&
      (!Deno.env.get('STOPFLOW_FACEBOOK_REPLY_CONFIG_ID')?.trim()||configOk(Deno.env.get('STOPFLOW_FACEBOOK_REPLY_CONFIG_ID')?.trim())||Deno.env.get('STOPFLOW_FACEBOOK_REPLY_CONFIG_ID')==='current'),
    hash,seal,unseal,fetcher:fetch,reply:replyAction,
    async link(w:Identity){
      const [r]=await sql`select l.link_id,l.page_id from private.rc_fb_links l join private.rc_fb_config c
        on l.page_id=c.pinned_page where c.singleton and l.actor=${w.actor}::uuid and l.replies`;
      if(!r)throw Error('denied');
      return [w.actor,w.session,r.link_id,r.page_id].join(':');
    },
  };
  return {...outbox(sql,who),...deliveries({sql,google,fb})};
}
