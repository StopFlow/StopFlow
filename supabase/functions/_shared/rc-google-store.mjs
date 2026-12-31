// postgres.js runs entirely in the Edge Function with the pilot DB role.
// Bind every transition to the active Direction session AND attempt.
export function store(sql) {
  function allowed() {
    return sql`exists (select 1 from auth.sessions s where s.id=t.session_id and s.user_id=t.actor
      and (s.not_after is null or s.not_after>now())
      and array['connections','reviews']::text[] <@ private.rc_rights(t.actor))`;
  }
  // The permanent row belongs to an actor. A fresh, authorized session is required on every use.
  function authorized({ actor, session }) {
    return sql`t.actor=${actor}::uuid and exists (select 1 from auth.sessions s
      where s.id=${session}::uuid and s.user_id=t.actor and (s.not_after is null or s.not_after>clock_timestamp())
      and array['connections','reviews']::text[] <@ private.rc_rights(t.actor))`;
  }
  return {
    async link(who) {
      const [row] = await sql`select actor,attempt,sealed from private.rc_google_connection t where ${authorized(who)}`;
      return row;
    },
    async promote(row, sealed) {
      return sql.begin(async tx => {
        const used = await tx`delete from private.rc_google_trial t
          where t.actor=${row.actor}::uuid and t.session_id=${row.session}::uuid and t.attempt=${row.attempt}
          and t.stage='confirm' and t.expires_at>now() and ${allowed()} returning 1`;
        if (!used.length) return false;
        const added = await tx`insert into private.rc_google_connection(actor,attempt,sealed)
          values (${row.actor}::uuid,${row.attempt},${sealed}) on conflict(actor) do nothing returning 1`;
        if (added.length) await tx`delete from private.rc_google_trial where actor=${row.actor}::uuid`;
        return added.length === 1;
      });
    },
    async disconnect(who, attempt, expected) {
      return (await sql`delete from private.rc_google_connection t where ${authorized(who)}
        and t.attempt=${attempt} ${expected ? sql`and t.sealed=${expected}` : sql``} returning 1`).length === 1;
    },
    // The slot belongs to a revision across all direction accounts and devices.
    // Commit before talking to Google. A dropped response must never undo a claim.
    async history(actor,state) {
      await sql`insert into private.rc_outbox(actor,channel,state,finished)
        values(${actor}::uuid,'google',${['published','pending','rejected'].includes(state)?state:'uncertain'},clock_timestamp())`;
    },
    async claimReply(who, attempt, fingerprint, until) {
      return sql.begin(async t => {
        await t`delete from private.rc_google_reply_guard where expires_at <= clock_timestamp()`;
        const rows = await t`insert into private.rc_google_reply_guard(fingerprint,expires_at)
          select ${fingerprint}, clock_timestamp() + interval '11 minutes'
          from private.rc_google_connection t
          where ${authorized(who)} and t.attempt=${attempt}
            and 'publish'=any(private.rc_rights(t.actor))
            and clock_timestamp() < to_timestamp(${until}::double precision/1000)
          on conflict do nothing returning 1`;
        return rows.length === 1;
      });
    },
    // Same ledger, row lock, time zone and unit as Facebook. Never store text.
    async reserveDraft(who, attempt, requestId, proof, until) {
      return sql.begin(async t => {
        const [checked] = await t`select 1 from private.pilot_ai_budget
          where id and server_token_hash=sha256(convert_to(${proof}::text,'UTF8'))`;
        if (!checked) return { error: "denied" };
        const [cfg] = await t`select cap_cents,warn,instructions,
          date_trunc('month',now() at time zone 'Europe/Brussels')::date::text as period
          from private.rc_config where singleton for update`;
        if (!cfg?.cap_cents) return { error: "ai_limit" };
        const [used] = await t`select count(*)::int as n from private.rc_fb_ai_slots where period=${cfg.period}::date`;
        if (used.n >= cfg.cap_cents) return { error: "ai_limit" };
        const inserted = await t`insert into private.rc_fb_ai_slots(request_id,actor,period)
          select ${requestId}::uuid,t.actor,${cfg.period}::date from private.rc_google_connection t
          where ${authorized(who)} and t.attempt=${attempt} and 'publish'=any(private.rc_rights(t.actor))
            and clock_timestamp() < to_timestamp(${until}::double precision/1000)
          on conflict do nothing returning 1`;
        if (!inserted.length) return { error: "ai_used" };
        const rules = String(cfg.instructions).toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/[^a-z]+/g," ");
        return {
          stage: "reserved", warning: (used.n + 1) * 100 >= cfg.warn * cfg.cap_cents,
          writing: String(cfg.instructions).startsWith("LUNION/2\n") ? JSON.stringify(JSON.parse(String(cfg.instructions).slice(9)),["version","identity","person","address","tone","words","lang","emoji","sign","avoid","favor","prompt"]) : undefined,
          formal: !/\b(tutoyer|tutoiement)\b/.test(rules) || /\b(vouvoyer|vouvoiement|ne pas tutoyer)\b/.test(rules),
          sign: !/\b(sans signature|ne pas signer)\b/.test(rules),
        };
      });
    },
    async rotate(who, attempt, transform) {
      // Serialize rotation, including refresh token replacement, across Edge workers.
      // Never reinsert a grant after a concurrent disconnect.
      return sql.begin(async tx => {
        const [row] = await tx`select actor,attempt,sealed from private.rc_google_connection t
          where ${authorized(who)} and t.attempt=${attempt} for update`;
        if (!row) return false;
        const sealed = await transform(row);
        if (sealed === row.sealed) return true;
        return (await tx`update private.rc_google_connection t set sealed=${sealed}
          where ${authorized(who)} and t.attempt=${attempt} returning 1`).length === 1;
      });
    },
    async active({ actor, session }) {
      return (await sql`select 1 from auth.sessions s where s.id=${session}::uuid and s.user_id=${actor}::uuid
        and (s.not_after is null or s.not_after>now())
        and array['connections','reviews']::text[] <@ private.rc_rights(s.user_id)`).length === 1;
    },
    async create({ actor, session }, attempt, challenge, sealed, until) {
      await sql`delete from private.rc_google_trial where expires_at<=now()`;
      return (await sql`insert into private.rc_google_trial(session_id,actor,attempt,challenge,stage,sealed,expires_at)
        select ${session}::uuid,${actor}::uuid,${attempt},${challenge},'waiting',${sealed},${new Date(until)}
        from auth.sessions s where s.id=${session}::uuid and s.user_id=${actor}::uuid
        and (s.not_after is null or s.not_after>now())
        and array['connections','reviews']::text[] <@ private.rc_rights(s.user_id)
        on conflict(session_id) do update set attempt=excluded.attempt,challenge=excluded.challenge,
          actor=excluded.actor,stage='waiting',sealed=excluded.sealed,expires_at=excluded.expires_at returning 1`).length === 1;
    },
    async pending(challenge) {
      const [row] = await sql`select actor,session_id as session,attempt,sealed,stage,
        floor(extract(epoch from expires_at)*1000)::float8 as until from private.rc_google_trial t
        where t.challenge=${challenge} and t.stage='waiting' and t.expires_at>now() and ${allowed()}`;
      return row;
    },
    async load({ actor, session }) {
      const [row] = await sql`with expired as (
        delete from private.rc_google_trial where session_id=${session}::uuid and actor=${actor}::uuid and expires_at<=now()
      )
        select actor,session_id as session,attempt,sealed,stage,
        floor(extract(epoch from expires_at)*1000)::float8 as until from private.rc_google_trial t
        where t.session_id=${session}::uuid and t.actor=${actor}::uuid and t.expires_at>now() and ${allowed()}`;
      return row;
    },
    async replace(row, stage, sealed, until = row.until) {
      return (await sql`update private.rc_google_trial t set stage=${stage},sealed=${sealed},expires_at=${new Date(until)}
        where t.session_id=${row.session}::uuid and t.actor=${row.actor}::uuid and t.attempt=${row.attempt}
        and t.stage=${row.stage} and t.expires_at>now() and ${allowed()} returning 1`).length === 1;
    },
    async remove({ actor, session, attempt }) {
      await sql`delete from private.rc_google_trial where session_id=${session}::uuid and actor=${actor}::uuid and attempt=${attempt}`;
    },
  };
}
