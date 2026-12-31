import { offerReply, reply, replyAction, validTask } from "./rc-google-replies.mjs";
import { project, origin, redirect, GoogleIssue, fail, consent, exchange, renew, listAccounts, findPlace, readReviews } from "./rc-google.mjs";

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const nonce = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const utf = new TextEncoder();
const digest = value => crypto.subtle.digest("SHA-256", utf.encode(value));
const base64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const pkce = async value => base64(await digest(value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const id = x => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
const uuid = x => typeof x === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);

// Standard WebCrypto. Never store plaintext credentials or re-use the Facebook key.
async function key(secret, attempt) {
  const material = await crypto.subtle.importKey("raw", utf.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({
    name: "HKDF", hash: "SHA-256", salt: utf.encode(project + "/google-reviews/v1"), info: utf.encode(attempt),
  }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const binding = (row, stage) => utf.encode([row.actor, row.session, row.attempt, stage].join("/"));
async function seal(secret, row, stage, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const result = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: binding(row, stage) },
    await key(secret, row.attempt), utf.encode(JSON.stringify(value)));
  return base64([...iv, ...new Uint8Array(result)]);
}
async function open(secret, row) {
  const bytes = Uint8Array.from(atob(row.sealed), c => c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt({
    name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: binding(row, row.stage),
  }, await key(secret, row.attempt), bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(plain));
}

export function configured(d) {
  return d.enabled === true && d.project === project && d.secret?.length >= 16 &&
    /^1023816634048-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(d.client) &&
    (!d.pinned || /^\d{1,32}$/.test(d.pinned));
}

const common = {
  "cache-control": "private, no-store", "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
};
const headers = {
  ...common, "access-control-allow-origin": origin, "vary": "Origin",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
};
const json = (v, status = 200) => Response.json(v, { status, headers });

async function identify(request, d) {
  const authorization = request.headers.get("authorization") || "";
  if (!d.apiKey || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization) || authorization.length > 10000) return;
  // PostgREST validates the JWT before interpreting claims. Verify the live session separately.
  const response = await d.fetcher(project + "/rest/v1/rpc/pilot_relation", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(6000),
    headers: { authorization, apikey: d.apiKey, "content-type": "application/json" },
    body: JSON.stringify({ p_action: "access", p_data: {} }),
  });
  if (!response.ok) return;
  const p = await response.json();
  if (p?.admin !== true || !uuid(p.actor) || !Array.isArray(p.rights) ||
      !p.rights.includes("connections") || !p.rights.includes("reviews")) return;
  const claims = JSON.parse(atob(authorization.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  if (claims.role !== "authenticated" || claims.is_anonymous === true ||
      claims.sub !== p.actor || !uuid(claims.session_id)) return;
  return { actor: p.actor, session: claims.session_id, canPublish: p.rights.includes("publish") };
}

async function begin(d, db, who, renewable) {
  const attempt = nonce(), state = nonce(), verifier = nonce(), until = Date.now() + 600000;
  const row = { ...who, attempt };
  const enc = await seal(d.secret, row, "waiting", { verifier, renewable });
  if (!await db.create(who, attempt, hex(await digest(state)), enc, until)) fail("denied");
  return { stage: "waiting", attempt, until, url: consent(d.client, state, await pkce(verifier), renewable) };
}

// No user data, token exchange or Google calls on this unauthenticated route.
// The first callback consumes the state atomically. Only the original session can finish.
export async function callback(req, d) {
  const reply = (s, status) => new Response(s, { status, headers: { ...common, "content-type": "text/plain; charset=utf-8" } });
  const invalid = () => reply("Demande expirée ou déjà utilisée. Retourne dans StopFlow.", 400);
  if (req.method !== "GET") return reply("", 405);
  const u = new URL(req.url);
  if (u.search === "?termine") return reply("Ferme cet onglet et reprends dans StopFlow. Aucun avis n’a été lu.", 200);
  const q = u.searchParams, state = q.get("state"), code = q.get("code"), denied = q.has("error");
  if (!configured(d) || !id(state) || q.getAll("state").length !== 1 || q.has("access_token") ||
      (q.has("iss") && (q.getAll("iss").length !== 1 || q.get("iss") !== "https://accounts.google.com")) ||
      (denied ? q.has("code") : q.getAll("code").length !== 1 || !/^[!-~]{1,4096}$/.test(code))) return invalid();
  try {
    const db = d.db(), row = await db.pending(hex(await digest(state)));
    if (!row || row.until <= Date.now()) return invalid();
    const stage = denied ? "denied" : "returned";
    const enc = denied ? "" : await seal(d.secret, row, stage, { ...await open(d.secret, row), code });
    if (!await db.replace(row, stage, enc)) return invalid();
    return new Response(null, { status: 303, headers: { ...common, location: redirect + "?termine" } });
  } catch {
    return reply("Retour indisponible. Reprends dans StopFlow.", 503);
  }
}

function describe(row, payload) {
  const { stage, attempt, until } = row;
  const result = { stage, attempt, until };
  if (stage === "choose") result.choices = payload.choices.map(x => x.title);
  if (stage === "confirm" || stage === "connected") {
    result.title = payload.place.title;
    result.address = payload.place.address;
  }
  return result;
}

// Page tokens never reach the interface. An opaque cursor is bound to the confirmed
// session and attempt. It cannot change the path, location, account or page size.
async function history(d, row, payload, cursor) {
  let after = "";
  if (cursor) {
    try {
      const data = await open(d.secret, { ...row, stage: "history-page", sealed: cursor });
      if (typeof data.after !== "string" || !data.after || data.after.length > 4096) fail("invalid");
      after = data.after;
    } catch { fail("invalid"); }
  }
  const { ids, next, ...page } = await readReviews(d.fetcher, payload.token, payload.place, { after });
  // Unlinkable across attempts. Identical reviews on overlapping pages count only once.
  await Promise.all(page.items.map(async (item, i) => {
    await offerReply(d,row,payload.place,ids[i],item,seal);
    if (ids[i]) item.key = hex(await digest(row.attempt + "/review/" + ids[i]));
  }));
  page.cursor = next ? await seal(d.secret, row, "history-page", { after: next }) : null;
  return page;
}

// A confirmed grant must survive a StopFlow session change. Keep the encrypted
// grant distinct from pending sessions and from session-bound history cursors.
const bound = row => ({ ...row, session: "direction", stage: "linked" });
const linked = (row, value) => ({
  ...describe({ stage: "connected", attempt: row.attempt, until: value.refreshUntil }, value),
  renewable: true,
});

function checkGrant(d, value) {
  if (!value.refresh || (value.refreshUntil !== null && value.refreshUntil <= Date.now())) fail("expired");
  if (d.pinned && value.place.location !== "locations/" + d.pinned) fail("location");
}

async function useLink(d, db, who, task, row) {
  const { action, attempt } = task;
  if (!["status","link","start"].includes(action) && row.attempt !== attempt) fail("expired");
  if (action === "unlink") {
    if (!await db.disconnect(who, attempt)) fail("expired");
    return { stage: "ready" };
  }
  if (!replyAction(action) && !["status","start","link","history","read"].includes(action)) fail("busy");
  let value = await open(d.secret, bound(row));
  async function rotate(rejected) {
    const saved = await db.rotate(who, row.attempt, async current => {
      row = current;
      value = await open(d.secret, bound(row));
      checkGrant(d, value);
      // A different request might already have replaced this access token.
      if (value.until > Date.now() && value.token !== rejected) return row.sealed;
      const fresh = await renew(d.fetcher, d, value);
      value = { ...fresh, place: value.place };
      return seal(d.secret, bound(row), "linked", value);
    });
    if (!saved) fail("expired");
    row = await db.link(who);
    if (row?.attempt !== attempt) fail("expired");
    value = await open(d.secret, bound(row));
    checkGrant(d, value);
  }
  const read = () => replyAction(action)
    ? reply(d,db,{...who,attempt},task,value,open,seal)
    : action === "history" ? history(d, { ...who, attempt }, value, task.cursor)
    : readReviews(d.fetcher, value.token, value.place);
  try {
    checkGrant(d, value);
    // Opening the module/status never triggers an OAuth renewal or a review read.
    if (["status","link","start"].includes(action)) return linked(row, value);
    const stale = value.until <= Date.now();
    if (stale) await rotate();
    let preview;
    try {
      preview = await read();
    } catch (e) {
      // Retry a premature 401 exactly once, never a quota or network error.
      if (stale || !(e instanceof GoogleIssue) || e.message !== "expired") throw e;
      await rotate(value.token);
      preview = await read();
    }
    const check = await db.link(who);
    if (check?.attempt !== attempt) fail("expired");
    checkGrant(d, value);
    if (action === "draft_claim") return preview;
    if (replyAction(action)) return { ...linked(row,value), ...preview };
    return { ...linked(row, value), preview };
  } catch (e) {
    if (e instanceof GoogleIssue && (!replyAction(action) || e.message === "expired") && ["expired","location","denied"].includes(e.message) &&
        row && (row.attempt === attempt || ["status","link","start"].includes(action))) {
      // A stale request must never delete a newer successful rotation.
      await db.disconnect(who, row.attempt, row.sealed);
    }
    throw e;
  }
}

async function run(d, db, who, task) {
  const { action, attempt } = task;
  const grant = await db.link(who);
  if (grant) return useLink(d, db, who, task, grant);
  if (replyAction(action)) fail("expired");
  if (action === "link" || action === "start") return begin(d, db, who, action === "link");
  if (action === "unlink") fail("expired");
  const row = await db.load(who);
  if (!row || row.until <= Date.now()) {
    if (action === "status") return { stage: "ready" };
    fail("expired");
  }
  if (action !== "status" && row.attempt !== attempt) fail("expired");
  if (action === "cancel" || row.stage === "denied") {
    await db.remove(row);
    return { stage: "ready", ...(action === "cancel" ? {} : { error: "denied" }) };
  }
  if (action === "status" && !["choose","confirm","connected"].includes(row.stage)) return describe(row);
  if (row.stage === "exchanging") fail("busy");
  const payload = await open(d.secret, row);
  if (action === "status") return describe(row, payload);
  if (action === "finish" || action === "choose") {
    if (row.stage === "waiting") return describe(row);
    const selecting = action === "choose";
    if (selecting && (row.stage !== "choose" || !payload.choices[task.choice])) fail("invalid");
    if ((!selecting && row.stage !== "returned") || !await db.replace(row, "exchanging", "")) fail("busy");
    try {
      const { token, until, refresh, refreshUntil } = selecting ? payload :
        await exchange(d.fetcher, d, payload.code, payload.verifier, payload.renewable === true);
      if (until <= Date.now()) fail("expired");
      const choices = selecting ? payload.choices : await listAccounts(d.fetcher, token);
      const stage = !selecting && choices.length > 1 ? "choose" : "confirm";
      const next = { token, until, ...(refresh ? { refresh, refreshUntil } : {}) };
      if (stage === "choose") next.choices = choices;
      else next.place = await findPlace(d.fetcher, token, choices[task.choice ?? 0].account, d.pinned);
      const enc = await seal(d.secret, row, stage, next);
      const limit = Math.min(row.until, until);
      if (!await db.replace({ ...row, stage: "exchanging" }, stage, enc, limit)) fail("expired");
      return describe({ ...row, stage, until: limit }, next);
    } catch (e) {
      await db.remove(row);
      throw e;
    }
  }
  if (action === "confirm") {
    if (row.stage !== "confirm" || payload.until <= Date.now()) fail("expired");
    if (payload.refresh) {
      checkGrant(d, payload);
      const sealed = await seal(d.secret, bound(row), "linked", payload);
      if (!await db.promote(row, sealed)) fail("expired");
      return linked(row, payload);
    }
    const enc = await seal(d.secret, row, "connected", payload);
    if (!await db.replace(row, "connected", enc, payload.until)) fail("expired");
    return describe({ ...row, stage: "connected", until: payload.until }, payload);
  }
  if (!["read","history"].includes(action) || row.stage !== "connected" || payload.until <= Date.now()) fail("expired");
  let preview;
  try {
    if (d.pinned && payload.place.location !== "locations/" + d.pinned) fail("location");
    preview = action === "history" ? await history(d, { ...row, canPublish:false }, payload, task.cursor)
      : await readReviews(d.fetcher, payload.token, payload.place);
  } catch (e) {
    if (e instanceof GoogleIssue && ["expired","denied","location"].includes(e.message)) await db.remove(row);
    throw e;
  }
  // Rights, identity, association and expiry must still be valid after the remote call.
  const check = await db.load(who);
  if (check?.stage !== "connected" || check.attempt !== attempt || check.until <= Date.now()) fail("expired");
  return { ...describe(row, payload), preview };
}

export async function handle(request, d) {
  if (request.headers.get("origin") !== origin) return json({ error: "origin" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { headers, status: 204 });
  if (request.method !== "POST") return json({ error: "invalid" }, 405);
  if (d.project !== project) return json({ error: "configuration" }, 403);
  let input;
  try {
    if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") || "")) throw Error();
    const raw = await request.text();
    if (raw.length > 12000) throw Error();
    input = JSON.parse(raw);
    if (replyAction(input.action)) {
      if (!id(input.attempt) || !validTask(input)) throw Error();
      if (input.action === "draft_claim") input.serverProof=request.headers.get("x-stopflow-ledger");
    } else {
      if (raw.length > 8400) throw Error();
      const paging = input.action === "history" && Object.hasOwn(input, "cursor");
      if (paging && (typeof input.cursor !== "string" || !/^[A-Za-z0-9+/]{40,8192}={0,2}$/.test(input.cursor))) throw Error();
      if (!paging && raw.length > 256) throw Error();
      const plain = ["status","start","link"].includes(input.action);
      const selecting = input.action === "choose";
      if (selecting && (!Number.isInteger(input.choice) || input.choice < 0 || input.choice >= 20)) throw Error();
      if ((!plain && !(["finish","choose","confirm","cancel","unlink","read","history"].includes(input.action) && id(input.attempt))) ||
          Object.keys(input).length !== (plain ? 1 : (selecting || paging) ? 3 : 2)) throw Error();
    }
  } catch { return json({ error: "invalid" }, 400); }
  try {
    const who = await identify(request, d);
    if (!who || (replyAction(input.action) && !who.canPublish)) return json({ error: "denied" }, 403);
    if (!configured(d)) return json({ stage: "disabled", error: "configuration" });
    const db = d.db();
    if (!await db.active(who)) return json({ error: "denied" }, 403);
    const result = await run(d, db, who, input);
    return json(result);
  } catch (error) {
    return json({ error: error instanceof GoogleIssue ? error.message : "offline" });
  }
}

// Server-only helpers for the separately authenticated outbox.
export { identify, open, seal, useLink };
