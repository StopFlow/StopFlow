import {
  authorized,
  codeLabel,
  type Config,
  type DB,
  hash,
  type Identity,
  nonce,
  origin,
  pageLabel,
  project,
  seal,
  unseal,
} from "../_shared/rc-fb-store.ts";
import { FbError, loginUrl, preview, resolvePage } from "../_shared/rc-fb-graph.ts";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const allowed = new Set(["status", "start", "finish", "confirm", "cancel", "preview", "disconnect"]);
type Dependencies = { db: () => DB; apiKey: string; secret: string; fetcher: typeof fetch };
const headers = {
  "access-control-allow-origin": origin,
  "vary": "Origin",
  "cache-control": "private, no-store",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
  "x-content-type-options": "nosniff",
};
function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers });
}

async function identity(req: Request, { fetcher, apiKey }: Dependencies): Promise<Identity | null> {
  const authorization = req.headers.get("authorization") || "";
  if (
    !apiKey || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization) || authorization.length > 10000
  ) return null;
  // PostgREST validates the bearer JWT. Actor and rights come from the existing server policy.
  const response = await fetcher(project + "/rest/v1/rpc/pilot_relation", {
    method: "POST",
    headers: { authorization, apikey: apiKey, "content-type": "application/json" },
    body: JSON.stringify({ p_action: "access", p_data: {} }),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) return null;
  const profile = await response.json();
  if (
    profile?.admin !== true || !Array.isArray(profile.rights) || !profile.rights.includes("connections")
  ) return null;
  const payload = authorization.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const claims = JSON.parse(atob(payload));
  if (
    !uuid.test(claims.session_id) || !uuid.test(profile.actor) || profile.actor !== claims.sub ||
    claims.role !== "authenticated" || claims.is_anonymous === true
  ) return null;
  return { actor: profile.actor, session: claims.session_id };
}
// Only the pending confirmation needs a snapshot of the name returned by Meta.
// The newline distinguishes the new envelope from an older printable-ASCII token.
async function confirmation(secret: string, actor: string, id: string, sealed: string, cfg: Config) {
  const raw = await unseal(secret, pageLabel(actor, id), sealed);
  if (!raw.startsWith("v2\n")) return { name: cfg.expected_name, token: raw };
  const { name, token } = JSON.parse(raw.slice(3));
  if (typeof name !== "string" || typeof token !== "string") throw new FbError("conflict");
  return { name, token };
}
// Use the original database deadline even when the browser reloads or its clock differs.
function deadline(expiresAt: Date) {
  return { expiresAt, remainingMs: Math.max(0, expiresAt.getTime() - Date.now()) };
}
async function status(sql: DB, cfg: Config, who: Identity, secret: string) {
  const { actor, session } = who;
  const [link] = await sql`select page_id, linked_at from private.rc_fb_links where actor=${actor}`;
  if (!secret) return { stage: "setup", linked: !!link };
  const [pending] =
    await sql`select stage,page_id,expires_at,case when stage='confirm' then sealed end as sealed
    from private.rc_fb_pending
    where actor=${actor} and session_id=${session} and expires_at>now()`;
  if (pending) {
    const page = pending.stage === "confirm"
      ? (await confirmation(secret, actor, pending.page_id, pending.sealed, cfg)).name
      : cfg.expected_name;
    return { stage: pending.stage, page, id: pending.page_id, ...deadline(pending.expires_at) };
  }
  if (link) {
    return { stage: "connected", page: cfg.expected_name, id: link.page_id, since: link.linked_at };
  }
  return { stage: "ready", page: cfg.expected_name, id: cfg.pinned_page };
}
async function execute(action: string, id: string, sql: DB, who: Identity, dep: Dependencies) {
  const { actor, session } = who, { secret, fetcher } = dep;
  const [cfg] = await sql<
    Config[]
  >`select app_id,config_id,expected_name,pinned_page from private.rc_fb_config where singleton`;
  if (!cfg) throw new FbError("setup");
  await sql`delete from private.rc_fb_pending where expires_at<=now()`;
  if (action === "disconnect" || action === "cancel") {
    await sql.begin(async (t) => {
      await t`delete from private.rc_fb_pending where actor=${actor} and (session_id=${session} or ${action}='disconnect')`;
      if (action === "disconnect") await t`delete from private.rc_fb_links where actor=${actor}`;
    });
  }
  if (!secret || ["disconnect", "cancel", "status"].includes(action)) {
    return await status(sql, cfg, who, secret);
  }
  if (action === "start") {
    const state = nonce(), challenge = await hash(state);
    const created = await sql`insert into private.rc_fb_pending(actor,session_id,challenge,stage)
      select ${actor}::uuid,${session}::uuid,${challenge},'waiting'
      where not exists(select from private.rc_fb_links where actor=${actor})
      on conflict (actor) do update set challenge=excluded.challenge,session_id=excluded.session_id,
      expires_at=excluded.expires_at,stage='waiting',sealed=null,page_id=null
      returning expires_at`;
    if (!created.length) throw new FbError("conflict");
    return {
      stage: "waiting",
      page: cfg.expected_name,
      url: loginUrl(cfg, state),
      ...deadline(created[0].expires_at),
    };
  }
  if (action === "finish") {
    // Claim exactly once, including across simultaneous requests and multiple tabs.
    const [job] = await sql`update private.rc_fb_pending set stage='checking', sealed=null
      from (select sealed as ciphertext,challenge as challenge_key from private.rc_fb_pending
        where actor=${actor} and session_id=${session} and stage='returned') old
      where challenge=old.challenge_key and stage='returned' and expires_at>now()
      returning old.ciphertext,challenge`;
    if (!job) return await status(sql, cfg, who, secret);
    try {
      const code = await unseal(secret, codeLabel(job.challenge), job.ciphertext);
      const page = await resolvePage(fetcher, cfg, secret, code);
      if (!await authorized(sql, who)) throw new FbError("denied");
      const snapshot = "v2\n" + JSON.stringify({ name: page.name, token: page.token });
      const sealed = await seal(secret, pageLabel(actor, page.id), snapshot);
      const saved =
        await sql`update private.rc_fb_pending set stage='confirm', sealed=${sealed}, page_id=${page.id}
        where challenge=${job.challenge} and stage='checking' and expires_at>now() returning expires_at`;
      if (!saved.length) throw new FbError("conflict");
      return { stage: "confirm", page: page.name, id: page.id, ...deadline(saved[0].expires_at) };
    } catch (err) {
      await sql`delete from private.rc_fb_pending where challenge=${job.challenge} and stage='checking'`;
      throw err;
    }
  }
  if (action === "confirm") {
    if (!/^[0-9]{4,24}$/.test(id)) throw new FbError("page");
    const confirmedName = await sql.begin(async (t) => {
      const [row] =
        await t`delete from private.rc_fb_pending where actor=${actor} and session_id=${session}
        and page_id=${id} and stage='confirm' and expires_at>now() returning sealed`;
      if (!row) throw new FbError("conflict");
      const { name, token } = await confirmation(secret, actor, id, row.sealed, cfg);
      const [pin] = await t`update private.rc_fb_config set pinned_page=${id},expected_name=${name}
        where singleton and (pinned_page is null or pinned_page=${id}) returning 1`;
      if (!pin) throw new FbError("page");
      const sealed = await seal(secret, pageLabel(actor, id), token);
      await t`insert into private.rc_fb_links(actor,page_id,sealed) values(${actor},${id},${sealed})`;
      return name;
    });
    return await status(sql, { ...cfg, expected_name: confirmedName, pinned_page: id }, who, secret);
  }
  if (action !== "preview") throw new FbError("denied");
  const [link] = await sql`update private.rc_fb_links set last_attempt=now()
    where actor=${actor} and page_id=${cfg.pinned_page}
    and (last_attempt is null or last_attempt < now()-interval '5 seconds')
    returning page_id,sealed,link_id,linked_at`;
  if (!link) {
    const current = await status(sql, cfg, who, secret);
    if (current.stage !== "connected") return current;
    throw new FbError("slow");
  }
  let token: string;
  try {
    token = await unseal(secret, pageLabel(actor, link.page_id), link.sealed);
  } catch {
    throw new FbError("expired");
  }
  const result = await preview(fetcher, secret, token, link.page_id);
  const stillLinked =
    await sql`select 1 from private.rc_fb_links where actor=${actor} and link_id=${link.link_id}`;
  if (!stillLinked.length || !await authorized(sql, who)) throw new FbError("denied");
  return {
    stage: "connected",
    page: cfg.expected_name,
    id: link.page_id,
    since: link.linked_at,
    preview: result,
  };
}

export async function handle(request: Request, dep: Dependencies) {
  if (request.headers.get("origin") !== origin) return json({ error: "denied" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return json({ error: "invalid" }, 405);
  if (
    !/^application\/json\b/i.test(request.headers.get("content-type") || "") ||
    Number(request.headers.get("content-length")) > 1024
  ) return json({ error: "invalid" }, 400);
  try {
    const body = await request.text();
    if (body.length > 1024) return json({ error: "invalid" }, 400);
    const input = JSON.parse(body);
    if (
      !allowed.has(input?.action) || Object.keys(input).some((k) => k !== "action" && k !== "id") ||
      ("id" in input && (input.action !== "confirm" || typeof input.id !== "string"))
    ) return json({ error: "invalid" }, 400);
    const who = await identity(request, dep);
    if (!who) return json({ error: "denied" }, 403);
    const sql = dep.db();
    if (!await authorized(sql, who)) return json({ error: "denied" }, 403);
    const result = await execute(input.action, input.id, sql, who, dep);
    return json(result);
  } catch (e) {
    if (e instanceof SyntaxError) return json({ error: "invalid" }, 400);
    if (e instanceof FbError) return json({ error: e.message }, e.message === "denied" ? 403 : 200);
    return json({ error: "unavailable" }, 503);
  }
}
