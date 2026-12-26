// The runner grants network access to the disposable loopback database only.
import postgres from "npm:postgres@3.4.7";
import { handle } from "../supabase/functions/stopflow-facebook/handler.ts";
import {
  hash,
  origin,
  project,
  receive,
  redirect,
} from "../supabase/functions/_shared/rc-fb-store.ts";
import assert from "node:assert/strict";
const [db, raw] = Deno.args;
if (
  !/^rc_[0-9a-f]{32}$/.test(db) ||
  Deno.env.get("STOPFLOW_RC_LOCAL_TEST") !== "1"
) {
  throw Error("local only");
}
const { actors, sessions, owner, manager } = JSON.parse(raw);
const sql = postgres({
  host: "127.0.0.1",
  port: Number(Deno.env.get("PGPORT")),
  user: Deno.env.get("PGUSER"),
  database: db,
  prepare: false,
  max: 1,
});
const secret = "synthetic-stub-not-a-credential",
  pageId = "111222333",
  code = "synthetic-only-code";
const jwt = (actor = 0, s = actor) =>
  "Bearer fake." +
  btoa(
    JSON.stringify({
      role: "authenticated",
      sub: actors[actor],
      session_id: sessions[s],
    }),
  ).replace(
    /=/g,
    "",
  ) + ".sig";
let writes = 0, commentNo = 666666;
let mode = "ok", calls = 0, directCalls = 0, listCalls = 0;
const fetcher: typeof fetch = async (input, opts) => {
  const u = new URL(String(input)), h = new Headers(opts?.headers);
  if (u.origin === project) {
    assert.equal(u.pathname, "/rest/v1/rpc/pilot_relation");
    assert.deepEqual(JSON.parse(String(opts?.body)), {
      p_action: "access",
      p_data: {},
    });
    if (h.get("authorization") === jwt(1)) return Response.json(manager);
    if (h.get("authorization") === "Bearer bad.payload.sig") {
      return Response.json({}, { status: 401 });
    }
    return Response.json(owner);
  }
  calls++;
  assert.equal(u.origin, "https://graph.facebook.com");
  assert.equal(opts?.redirect, "error");
  assert(!/synthetic|client_secret|access_token=/.test(u.search));
  if (u.pathname === "/v26.0/oauth/access_token") {
    assert.equal(opts?.method, "POST");
    const args = new URLSearchParams(String(opts.body));
    assert.equal(args.get("client_secret"), secret);
    assert.equal(args.get("client_id"), "123456");
    if (args.get("code")) {
      assert.equal(args.get("code"), code);
      assert.equal(args.get("redirect_uri"), redirect);
      return Response.json({ access_token: "synthetic-short" });
    }
    assert.equal(args.get("fb_exchange_token"), "synthetic-short");
    return Response.json({ access_token: "synthetic-user" });
  }
  if (u.pathname.endsWith("/comments")) {
    writes++;
    assert.equal(opts?.method, "POST");
    assert.equal(u.pathname, "/v26.0/555555_" + commentNo + "/comments");
    assert.equal(u.search, "");
    assert.equal(h.get("authorization"), "Bearer synthetic-page");
    const sent = new URLSearchParams(String(opts.body));
    assert.deepEqual([...sent.keys()].sort(), ["appsecret_proof", "message"]);
    assert.match(sent.get("appsecret_proof") || "", /^[a-f0-9]{64}$/);
    assert.equal(sent.get("message"), "Merci pour votre visite à L’Union !");
    if (mode === "timeout") throw Error("connection interrupted");
    if (mode === "no_id") return Response.json({ success: true });
    if (mode === "denied_write") {
      return Response.json({ error: { code: 200 } }, { status: 403 });
    }
    return Response.json({ id: "555555_999888" });
  }
  assert.equal(opts?.method, "GET");
  assert.match(u.searchParams.get("appsecret_proof") || "", /^[a-f0-9]{64}$/);
  assert.equal(
    h.get("authorization"),
    "Bearer synthetic-" +
      (/\/(ratings|posts)$/.test(u.pathname) ? "page" : "user"),
  );
  if (u.pathname.endsWith("/me/permissions")) {
    return Response.json({
      data: [
        "pages_show_list",
        "pages_read_engagement",
        "pages_read_user_content",
        ...(["no_task", "grant"].includes(mode)
          ? ["pages_manage_engagement"]
          : []),
      ].map((
        permission,
        i,
      ) => ({
        permission,
        status: mode === "refused" && i === 2 ? "declined" : "granted",
      })),
    });
  }
  const fail = (code: number) =>
    Response.json(
      { error: { code, message: "synthetic-private-diagnostic" } },
      { status: 400 },
    );
  if (u.pathname === "/v26.0/" + pageId) {
    directCalls++;
    assert.equal(
      u.searchParams.get("fields"),
      ["no_task", "grant"].includes(mode)
        ? "id,name,access_token,tasks"
        : "id,name,access_token",
    );
    assert(!u.searchParams.has("limit"));
    if (mode === "expired") return fail(190);
    if (mode === "slow") return fail(4);
    if (["fallback", "noaccess", "empty"].includes(mode)) return fail(100);
    return Response.json({
      tasks: mode === "grant" ? ["MODERATE"] : [],
      name: mode === "renamed" ? "Bistro Démo du Marché" : "Bistro Démo",
      id: mode === "different" ? "222222222" : pageId,
      access_token: mode === "missing" ? undefined : "synthetic-page",
    });
  }
  if (u.pathname.endsWith("/me/accounts")) {
    listCalls++;
    if (["empty", "renamed"].includes(mode)) return Response.json({ data: [] });
    const page = {
      name: mode === "wrong" ? "Autre" : "Bistro Démo",
      id: mode === "noaccess" ? "222222222" : pageId,
      access_token: mode === "missing" ? undefined : "synthetic-page",
    };
    return Response.json({
      data: mode === "ambiguous" ? [page, { ...page, id: "444444" }] : [page],
    });
  }
  if (mode === "expired") return fail(190);
  if (mode === "broken") throw Error("synthetic-offline");
  if (u.pathname === "/v26.0/" + pageId + "/ratings") {
    if (mode === "partial") return fail(200);
    return Response.json({
      data: [{
        review_text: "Bien",
        recommendation_type: "positive",
        created_time: "2026-01-03T11:00Z",
        reviewer: { name: "synthetic-person" },
      }],
      paging: { next: "synthetic-url" },
    });
  }
  assert.equal(u.pathname, "/v26.0/" + pageId + "/posts");
  if (mode === "revoke_at_claim") {
    await sql.unsafe(
      "update auth.sessions set not_after=now()-interval '3 seconds'",
    );
  }
  if (
    mode === "downgrade" &&
    String(u.searchParams.get("fields")).includes("can_comment")
  ) return fail(100);
  if (mode === "listen") await sql.unsafe("delete from private.rc_fb_links");
  return Response.json({
    data: [{
      id: (mode === "outside" ? "444444" : pageId) + "_555555",
      message: "Menu",
      comments: {
        data: [{
          id: "555555_" + (mode === "absent" ? 123456 : commentNo),
          can_comment: mode !== "closed",
          is_hidden: mode === "hidden",
          message: mode === "edit" ? "Bonsoir" : "Bonjour",
          from: { name: "synthetic-person" },
          created_time: "2026-01-04T10:00Z",
        }],
      },
    }],
  });
};
const dep = {
  replyConfig: "",
  fetcher,
  secret,
  apiKey: "synthetic-key",
  db: () => sql,
};
const request = (action: string, id?: string, auth = jwt(), host = origin) =>
  new Request(project + "/functions/v1/stopflow-facebook", {
    method: "POST",
    headers: {
      origin: host,
      authorization: auth,
      "content-type": "application/json",
    },
    body: JSON.stringify({ action, id }),
  });
async function run(action: string, id?: string, auth = jwt(), status = 200) {
  const response = await handle(request(action, id, auth), dep);
  const result = await response.json();
  assert.equal(response.status, status, action + ": " + JSON.stringify(result));
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert(
    !/synthetic|access_token|reviewer|paging/.test(JSON.stringify(result)),
  );
  return result;
}
const callback = (state: string, tail = "code=" + code) =>
  receive(new Request(redirect + "?state=" + state + "&" + tail), sql, secret);
async function start() {
  const result = await run("start");
  const u = new URL(result.url);
  assert.equal(u.origin, "https://www.facebook.com");
  assert.equal(u.searchParams.get("config_id"), "654321");
  assert.equal(u.searchParams.get("redirect_uri"), redirect);
  const state = u.searchParams.get("state")!;
  const [saved] = await sql.unsafe("select * from private.rc_fb_pending");
  assert.equal(saved.challenge, await hash(state));
  assert.equal(result.expiresAt, saved.expires_at.toISOString());
  assert(result.remainingMs > 590000 && result.remainingMs <= 600000);
  return state;
}
const resetDelay = () =>
  sql.unsafe("update private.rc_fb_links set last_attempt=null");
async function associate() {
  const state = await start();
  assert.equal(await callback(state), "ok");
  assert.equal(await callback(state), "invalid");
  assert.equal((await run("finish", undefined, jwt(0, 4))).stage, "ready");
  assert(
    !(await sql.unsafe("select sealed from private.rc_fb_pending"))[0].sealed
      .includes(code),
  );
  return await run("finish");
}
try {
  assert.equal(
    (await handle(
      request("status", undefined, jwt(), "https://example.invalid"),
      dep,
    )).status,
    403,
  );
  assert.equal(
    (await handle(request("status"), { ...dep, secret: "" })).status,
    200,
  );
  assert.equal(
    (await (await handle(request("start"), { ...dep, secret: "" })).json())
      .stage,
    "setup",
  );
  await run("publish", undefined, jwt(), 400);
  await run("status", undefined, "Bearer bad.payload.sig", 403);
  await run("status", undefined, jwt(1), 403);
  await run("start", undefined, jwt(0, 1), 403);
  await sql.unsafe(
    "update auth.sessions set not_after=now()-interval '10 seconds' where id=$1",
    [
      sessions[0],
    ],
  );
  await run("start", undefined, jwt(), 403);
  await sql.unsafe("update auth.sessions set not_after=null");
  const a = await start();
  assert.equal(await callback(a, "code=one&code=two"), "invalid");
  assert.equal(await callback(a, "error=access_denied"), "denied");
  assert.equal((await run("finish")).stage, "denied");
  const b = await start();
  await run("cancel");
  assert.equal(await callback(b), "invalid");
  const expired = await start();
  await sql.unsafe(
    "update private.rc_fb_pending set expires_at=now()+interval '20 seconds'",
  );
  const waiting = await run("status");
  assert.equal(waiting.stage, "waiting");
  assert(waiting.remainingMs > 0 && waiting.remainingMs <= 20000);
  const early = await run("finish");
  assert.equal(early.stage, "waiting");
  assert.equal(early.expiresAt, waiting.expiresAt);
  assert(!early.url && !waiting.url);
  await sql.unsafe(
    "update private.rc_fb_pending set expires_at=now()-interval '1 minute'",
  );
  assert.equal(await callback(expired), "invalid");
  const after = await run("status");
  assert.equal(after.stage, "ready");
  assert(!after.expiresAt && !after.remainingMs);
  assert.equal(calls, 0);
  for (
    const [condition, error] of Object.entries({
      refused: "permissions",
      wrong: "page_name",
      ambiguous: "page_ambiguous",
      empty: "pages_empty",
      missing: "page_token",
    })
  ) {
    mode = condition;
    assert.equal((await associate()).error, error);
    assert.equal((await run("status")).stage, "ready");
  }
  assert.equal(directCalls, 0);
  mode = "ok";
  const response = await associate();
  assert.equal(response.stage, "confirm");
  assert.equal(response.id, pageId);
  assert.equal((await run("confirm", "777777")).error, "conflict");
  assert.equal((await run("confirm", pageId, jwt(0, 4))).error, "conflict");
  assert.equal((await run("confirm", pageId)).stage, "connected");
  assert.equal((await run("confirm", pageId)).error, "conflict");
  assert.equal((await run("start")).error, "conflict");
  const [saved] = await sql.unsafe("select * from private.rc_fb_links");
  assert(!JSON.stringify(saved).includes("synthetic"));
  const full = await run("preview");
  assert.equal(full.preview.reviews[0].body, "Bien");
  assert.equal(full.preview.comments[0].body, "Bonjour");
  assert.equal((await run("preview")).error, "slow");
  mode = "partial";
  await resetDelay();
  const partial = await run("preview");
  assert.equal(partial.preview.problems[0], "permissions");
  assert.equal(partial.preview.comments.length, 1);
  for (const error of ["expired", "broken"]) {
    await resetDelay();
    mode = error;
    assert.equal(
      (await run("preview")).error,
      error === "expired" ? "expired" : "provider",
    );
  }
  assert.equal((await run("disconnect")).stage, "ready");
  assert.equal((await run("preview")).stage, "ready");
  assert.equal((await run("status")).id, pageId);
  await run("finish", "999999999", jwt(), 400);
  for (
    const [condition, error] of Object.entries({
      different: "page",
      noaccess: "page_access",
      empty: "pages_empty",
      missing: "page_token",
      expired: "expired",
      slow: "slow",
      refused: "permissions",
    })
  ) {
    mode = condition;
    const lists: number = listCalls, direct: number = directCalls;
    assert.equal((await associate()).error, error);
    assert.equal((await run("status")).stage, "ready");
    assert.equal(directCalls - direct, mode === "refused" ? 0 : 1);
    assert.equal(
      listCalls - lists,
      ["noaccess", "empty", "missing"].includes(mode) ? 1 : 0,
    );
  }
  mode = "fallback";
  assert.equal((await associate()).id, pageId);
  await run("cancel");
  mode = "renamed";
  const listsBefore = listCalls;
  const renamed = await associate();
  assert.equal(listCalls, listsBefore);
  const { remainingMs, expiresAt, ...details } = renamed;
  assert.deepEqual(details, {
    stage: "confirm",
    id: pageId,
    page: "Bistro Démo du Marché",
  });
  assert(remainingMs > 0 && Number.isFinite(Date.parse(expiresAt)));
  const refreshed = await run("status");
  assert(refreshed.remainingMs <= remainingMs);
  assert.deepEqual({ ...refreshed, remainingMs }, renamed);
  assert.equal((await run("confirm", "222222222")).error, "conflict");
  assert.equal((await run("confirm", pageId)).page, renamed.page);
  assert.equal((await run("preview")).preview.comments[0].body, "Bonjour");
  assert.equal((await run("disconnect")).id, pageId);
  mode = "ok";
  const state = await start();
  assert.equal(await callback(state), "ok");
  const before = calls;
  await Promise.all([run("finish"), run("finish")]);
  assert.equal(calls - before, 4);
  assert.equal((await run("confirm", pageId)).stage, "connected");
  // Page-level replies. All HTTP calls stay inside fetcher. Verify both login configurations.
  assert.equal((await run("enable_replies")).error, "engagement");
  dep.replyConfig = "current";
  const configLink = await run("enable_replies");
  assert.equal(new URL(configLink.url).searchParams.get("config_id"), "654321");
  await run("cancel");
  assert((await run("status")).offersReplies);
  assert.equal((await run("overview")).overview, null);
  const post = async (
    d: Record<string, unknown>,
    auth = jwt(),
    expected = 200,
  ) => {
    const r = await handle(
      new Request(project + "/functions/v1/stopflow-facebook", {
        method: "POST",
        headers: {
          origin,
          authorization: auth,
          "content-type": "application/json",
        },
        body: JSON.stringify(d),
      }),
      dep,
    );
    const result = await r.json();
    assert.equal(r.status, expected, JSON.stringify(result));
    assert(!/synthetic|rawPrivate/.test(JSON.stringify(result)));
    return result;
  };
  dep.replyConfig = "123123";
  async function upgrade() {
    const a = await run("enable_replies");
    const u = new URL(a.url);
    assert.equal(u.searchParams.get("config_id"), "123123");
    assert.equal(a.upgrade, true);
    assert.equal(await callback(u.searchParams.get("state")!), "ok");
    return await run("finish");
  }
  const [original] = await sql.unsafe(
    "select link_id from private.rc_fb_links",
  );
  assert.equal((await upgrade()).error, "engagement");
  assert.equal((await run("status")).stage, "connected");
  mode = "no_task";
  assert.equal((await upgrade()).error, "moderate");
  mode = "grant";
  assert((await upgrade()).upgrade);
  await run("cancel");
  assert.equal((await run("status")).replies, false);
  assert.equal(
    (await sql.unsafe("select link_id from private.rc_fb_links"))[0].link_id,
    original.link_id,
  );
  await resetDelay();
  const readonly = await run("preview");
  assert(readonly.preview.comments[0].ref && !readonly.replies);
  assert(!readonly.preview.comments[0].canReply);
  const readComment = readonly.preview.comments[0].ref,
    readReview = readonly.preview.reviews[0].ref;
  const beforeActions = calls;
  assert.equal((await run("overview")).overview.open, 2);
  assert.equal(
    (await post({ action: "reply_review", ref: readComment, message: "Essai" }))
      .error,
    "engagement",
  );
  assert.equal(
    (await post({ action: "reply_done", ref: readComment })).state,
    "handled",
  );
  assert.equal(
    (await post({ action: "reply_done", ref: readReview })).state,
    "handled",
  );
  assert.equal((await run("overview")).overview.open, 0);
  assert.equal((await run("overview")).overview.ignored, 2);
  assert.equal(
    (await post({ action: "reply_reopen", ref: readComment })).state,
    "open",
  );
  assert.equal(
    (await post({ action: "reply_reopen", ref: readReview })).state,
    "open",
  );
  assert.equal(
    (await post({ action: "reply_manual", ref: readReview })).state,
    "manual",
  );
  assert.equal((await run("overview")).overview.done, 1);
  assert.equal(
    (await post({ action: "reply_reopen", ref: readReview })).state,
    "open",
  );
  assert.equal(calls, beforeActions);
  assert.equal((await run("overview")).overview.open, 2);
  assert(
    !/555555_|Bonjour|Merci|synthetic|Bien/.test(
      JSON.stringify(await sql.unsafe("select * from private.rc_fb_overview")),
    ),
  );
  assert.equal(writes, 0);
  assert((await upgrade()).upgrade);
  assert.equal((await run("confirm", pageId)).replies, true);
  assert.notEqual(
    (await sql.unsafe("select link_id from private.rc_fb_links"))[0].link_id,
    original.link_id,
  );
  const recent = async () => {
    await resetDelay();
    return (await run("preview")).preview;
  };
  let feed = await recent();
  assert(feed.reviews[0].ref && !feed.reviews[0].canReply);
  assert.equal(
    (await post({
      action: "reply_review",
      ref: feed.reviews[0].ref,
      message: "Test",
    })).error,
    "changed",
  );
  assert.equal(
    (await post({ action: "reply_done", ref: readComment })).error,
    "stale",
  );
  assert.equal(feed.comments[0].canReply, true);
  assert(!JSON.stringify(feed).includes("555555_666666"));
  const ref = feed.comments[0].ref;
  const message = "Merci pour votre visite à L’Union !";
  const review = { action: "reply_review", ref, message };
  assert.equal(
    (await post({ ...review, ref: "555555_666666" })).error,
    "invalid",
  );
  assert.equal((await post({ ...review, message: "  " })).error, "invalid");
  assert.equal(
    (await post({ ...review, message: "x".repeat(1201) })).error,
    "invalid",
  );
  assert.equal((await post({ ...review, message: "\u202e" })).error, "invalid");
  await post({ ...review, id: pageId }, jwt(), 400);
  await post(review, jwt(1), 403);
  assert.equal((await post(review, jwt(0, 4))).error, "stale");
  assert.equal(
    (await post({
      action: "reply_publish",
      ticket: ref,
      message,
      confirm: true,
    })).error,
    "stale",
  );
  assert.equal((await post({ action: "reply_done", ref })).state, "handled");
  assert.equal((await recent()).comments[0].replyState, "handled");
  assert.equal((await post(review)).error, "busy_reply");
  assert.equal((await post({ action: "reply_reopen", ref })).state, "open");
  mode = "grant";
  const ticket = (await post(review)).ticket;
  assert(ticket);
  const approved = { action: "reply_publish", ticket, confirm: true, message };
  await post({ ...approved, confirm: false }, jwt(), 400);
  assert.equal(
    (await post({ ...approved, message: "Changement après validation" })).error,
    "stale",
  );
  assert.equal((await post(approved, jwt(0, 4))).error, "stale");
  dep.replyConfig = "";
  assert.equal((await post(approved)).error, "engagement");
  dep.replyConfig = "123123";
  for (
    const [a, why] of [
      ["edit", "changed"],
      ["hidden", "changed"],
      ["closed", "changed"],
      ["outside", "changed"],
      ["absent", "changed"],
    ]
  ) {
    mode = a;
    assert.equal((await post(approved)).error, why);
  }
  mode = "closed";
  const blocked = (await recent()).comments[0];
  assert(!blocked.canReply);
  assert.equal((await post({ ...review, ref: blocked.ref })).error, "changed");
  mode = "downgrade";
  const rawFeed = await recent();
  assert(rawFeed.comments[0].ref && !rawFeed.comments[0].canReply);
  assert(rawFeed.comments[0].body);
  mode = "grant";
  assert.equal(writes, 0);
  const other = (await post(review)).ticket;
  const results = await Promise.all([
    post(approved),
    post({ ...approved, ticket: other }),
  ]);
  assert.equal(results.filter((r) => r.state === "published").length, 1);
  assert.equal(results.filter((r) => r.error === "busy_reply").length, 1);
  assert.equal(writes, 1);
  assert.equal((await post(approved)).error, "busy_reply");
  assert.equal(
    (await post({ action: "reply_reopen", ref })).error,
    "busy_reply",
  );
  assert.equal((await recent()).comments[0].replyState, "published");
  assert.equal((await run("overview")).overview.done, 1);
  assert.equal((await run("overview")).overview.open, 1);
  assert.equal(writes, 1);
  for (const scenario of ["timeout", "no_id", "denied_write"]) {
    mode = scenario;
    commentNo++;
    const c = (await recent()).comments[0];
    const newTicket = (await post({ ...review, ref: c.ref })).ticket;
    const packet = { ...approved, ticket: newTicket };
    const before: number = writes;
    const state = scenario === "denied_write" ? "refused" : "unknown";
    assert.equal((await post(packet)).state, state);
    assert.equal((await recent()).comments[0].replyState, state);
    assert.equal((await post(packet)).error, "busy_reply");
    assert.equal(writes, before + 1);
  }
  const records = await sql.unsafe("select * from private.rc_fb_replies");
  assert.equal(records.length, 4);
  assert(!/555555_|Bonjour|Merci|synthetic/.test(JSON.stringify(records)));
  mode = "grant";
  commentNo++;
  const another = (await recent()).comments[0].ref;
  const nextTicket = (await post({ ...review, ref: another })).ticket;
  mode = "revoke_at_claim";
  assert.equal(
    (await post({ ...approved, ticket: nextTicket })).error,
    "busy_reply",
  );
  await sql.unsafe("update auth.sessions set not_after=null");
  assert.equal(writes, 4);
  console.log(
    "PASS Réponses simulées. Autorisation séparée, droits, cible, modifications, relecture, double envoi, traitement et perte réseau.",
  );
  mode = "ok";
  await resetDelay();
  mode = "listen";
  await run("preview", undefined, jwt(), 403);
  assert.equal((await run("status")).stage, "ready");
  console.log(
    "PASS OAuth simulé, refus, expiration, Page, aperçu, appels concurrents et révocation.",
  );
} finally {
  await sql.end();
}
