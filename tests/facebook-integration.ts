// The runner grants network access to the disposable loopback database only.
import postgres from "npm:postgres@3.4.7";
import { handle } from "../supabase/functions/stopflow-facebook/handler.ts";
import { hash, origin, project, receive, redirect } from "../supabase/functions/_shared/rc-fb-store.ts";
import assert from "node:assert/strict";
const [db, raw] = Deno.args;
if (!/^rc_[0-9a-f]{32}$/.test(db) || Deno.env.get("STOPFLOW_RC_LOCAL_TEST") !== "1") {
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
const secret = "synthetic-stub-not-a-credential", pageId = "111222333", code = "synthetic-only-code";
const jwt = (actor = 0, s = actor) =>
  "Bearer fake." +
  btoa(JSON.stringify({ role: "authenticated", sub: actors[actor], session_id: sessions[s] })).replace(
    /=/g,
    "",
  ) + ".sig";
let mode = "ok", calls = 0;
const fetcher: typeof fetch = async (input, opts) => {
  const u = new URL(String(input)), h = new Headers(opts?.headers);
  if (u.origin === project) {
    assert.equal(u.pathname, "/rest/v1/rpc/pilot_relation");
    assert.deepEqual(JSON.parse(String(opts?.body)), { p_action: "access", p_data: {} });
    if (h.get("authorization") === jwt(1)) return Response.json(manager);
    if (h.get("authorization") === "Bearer bad.payload.sig") return Response.json({}, { status: 401 });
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
  assert.equal(opts?.method, "GET");
  assert.match(u.searchParams.get("appsecret_proof") || "", /^[a-f0-9]{64}$/);
  assert.equal(
    h.get("authorization"),
    "Bearer synthetic-" + (u.pathname.includes("/me/") ? "user" : "page"),
  );
  if (u.pathname.endsWith("/me/permissions")) {
    return Response.json({
      data: ["pages_show_list", "pages_read_engagement", "pages_read_user_content"].map((
        permission,
        i,
      ) => ({ permission, status: mode === "refused" && i === 2 ? "declined" : "granted" })),
    });
  }
  if (u.pathname.endsWith("/me/accounts")) {
    const page = {
      name: mode === "wrong" ? "Autre" : "Bistro Démo",
      id: mode === "different" ? "222222222" : pageId,
      access_token: "synthetic-page",
    };
    return Response.json({ data: mode === "ambiguous" ? [page, { ...page, id: "444444" }] : [page] });
  }
  const fail = (code: number) =>
    Response.json({ error: { code, message: "synthetic-private-diagnostic" } }, { status: 400 });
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
  if (mode === "listen") await sql.unsafe("delete from private.rc_fb_links");
  return Response.json({
    data: [{
      message: "Menu",
      comments: {
        data: [{
          message: "Bonjour",
          from: { name: "synthetic-person" },
          created_time: "2026-01-04T10:00Z",
        }],
      },
    }],
  });
};
const dep = { fetcher, secret, apiKey: "synthetic-key", db: () => sql };
const request = (action: string, id?: string, auth = jwt(), host = origin) =>
  new Request(project + "/functions/v1/stopflow-facebook", {
    method: "POST",
    headers: { origin: host, authorization: auth, "content-type": "application/json" },
    body: JSON.stringify({ action, id }),
  });
async function run(action: string, id?: string, auth = jwt(), status = 200) {
  const response = await handle(request(action, id, auth), dep);
  const result = await response.json();
  assert.equal(response.status, status, action + ": " + JSON.stringify(result));
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert(!/synthetic|access_token|reviewer|paging/.test(JSON.stringify(result)));
  return result;
}
const callback = (state: string, tail = "code=" + code) =>
  receive(new Request(redirect + "?state=" + state + "&" + tail), sql, secret);
async function start() {
  const u = new URL((await run("start")).url);
  assert.equal(u.origin, "https://www.facebook.com");
  assert.equal(u.searchParams.get("config_id"), "654321");
  assert.equal(u.searchParams.get("redirect_uri"), redirect);
  const state = u.searchParams.get("state")!;
  const [saved] = await sql.unsafe("select * from private.rc_fb_pending");
  assert.equal(saved.challenge, await hash(state));
  return state;
}
const resetDelay = () => sql.unsafe("update private.rc_fb_links set last_attempt=null");
async function associate() {
  const state = await start();
  assert.equal(await callback(state), "ok");
  assert.equal(await callback(state), "invalid");
  assert.equal((await run("finish", undefined, jwt(0, 4))).stage, "ready");
  assert(!(await sql.unsafe("select sealed from private.rc_fb_pending"))[0].sealed.includes(code));
  return await run("finish");
}
try {
  assert.equal(
    (await handle(request("status", undefined, jwt(), "https://example.invalid"), dep)).status,
    403,
  );
  assert.equal((await handle(request("status"), { ...dep, secret: "" })).status, 200);
  assert.equal((await (await handle(request("start"), { ...dep, secret: "" })).json()).stage, "setup");
  await run("publish", undefined, jwt(), 400);
  await run("status", undefined, "Bearer bad.payload.sig", 403);
  await run("status", undefined, jwt(1), 403);
  await run("start", undefined, jwt(0, 1), 403);
  await sql.unsafe("update auth.sessions set not_after=now()-interval '10 seconds' where id=$1", [
    sessions[0],
  ]);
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
  await sql.unsafe("update private.rc_fb_pending set expires_at=now()-interval '1 minute'");
  assert.equal(await callback(expired), "invalid");
  assert.equal((await run("status")).stage, "ready");
  assert.equal(calls, 0);
  for (const condition of ["refused", "wrong", "ambiguous"]) {
    mode = condition;
    assert.equal((await associate()).error, condition === "refused" ? "permissions" : "page");
  }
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
    assert.equal((await run("preview")).error, error === "expired" ? "expired" : "provider");
  }
  assert.equal((await run("disconnect")).stage, "ready");
  assert.equal((await run("preview")).stage, "ready");
  mode = "different";
  assert.equal((await associate()).error, "page");
  mode = "ok";
  const state = await start();
  assert.equal(await callback(state), "ok");
  const before = calls;
  await Promise.all([run("finish"), run("finish")]);
  assert.equal(calls - before, 4);
  assert.equal((await run("confirm", pageId)).stage, "connected");
  mode = "listen";
  await run("preview", undefined, jwt(), 403);
  assert.equal((await run("status")).stage, "ready");
  console.log("PASS OAuth simulé, refus, expiration, Page, aperçu, appels concurrents et révocation.");
} finally {
  await sql.end();
}
