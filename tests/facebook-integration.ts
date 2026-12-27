import { brief } from "../supabase/functions/_shared/rc-fb-draft.ts";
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
let storyMode = "ready", storyPosts = 0;
let threadMode = "", archive = false;
let graphPosts = 0;
const pageText = "Merci, à bientôt au restaurant !";
let writes = 0, commentNo = 666666;
let mode = "ok", calls = 0, directCalls = 0, listCalls = 0;
let directTasks: unknown = ["MODERATE"];
let accountTasks: unknown;
let accountId = pageId;
let assignedCalls = 0, assignedFailure = 0, listFailure = 0;
let assignments: Record<string, unknown>[] = [];
let business = false, tokenInListOnly = false, hidePage = false;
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
  const fail = (code: number) =>
    Response.json(
      { error: { code, message: "synthetic-private-diagnostic" } },
      { status: 400 },
    );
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
  if (u.pathname === "/v26.0/" + pageId + "_101/comments") {
    assert.equal(opts?.method, "GET");
    assert.equal(h.get("authorization"), "Bearer synthetic-page");
    return mode === "recover"
      ? Response.json({
        data: [{ id: "101_123", message: "Retrouvé", can_comment: true }],
      })
      : fail(200);
  }
  if (u.pathname === "/v26.0/" + pageId + "_102/comments") {
    return Response.json({ data: [] });
  }
  if (
    opts?.method === "GET" && u.pathname.endsWith("/comments") &&
    u.searchParams.get("summary") === "total_count"
  ) {
    assert.equal(h.get("authorization"), "Bearer synthetic-page");
    assert.match(u.searchParams.get("appsecret_proof") || "", /^[a-f0-9]{64}$/);
    assert.equal(u.searchParams.get("filter"), "toplevel");
    assert.equal(
      u.searchParams.get("fields"),
      "from{id},message,created_time,is_hidden",
    );
    assert.equal(u.searchParams.get("limit"), "50");
    const ours = {
      from: { id: pageId, name: "synthetic-private" },
      message: pageText,
      created_time: "2026-01-05T15:22Z",
    };
    const other = {
      from: { id: "44445555", name: "Bistro Démo" },
      message: "rawPrivate",
    };
    if (threadMode === "unavailable") return fail(200);
    if (threadMode === "rate") return fail(613);
    if (threadMode === "missing") return Response.json({ data: [] });
    if (threadMode === "malformed") {
      return Response.json({ data: [null], summary: { total_count: 1 } });
    }
    if (threadMode === "count") {
      return Response.json({ data: [], summary: { total_count: 2 } });
    }
    if (threadMode === "paged") {
      return Response.json({
        data: [other],
        summary: { total_count: 1 },
        paging: { next: "synthetic-url" },
      });
    }
    const data = threadMode === "found"
      ? [other, ours, {
        ...ours,
        message: "ancienne réponse",
        created_time: "2026-01-04T15:22Z",
      }]
      : threadMode === "hidden"
      ? [{ ...ours, is_hidden: true }]
      : threadMode === "redacted"
      ? [{ message: "rawPrivate" }]
      : threadMode === "other"
      ? [other]
      : threadMode === "story" && u.pathname.includes("222222_")
      ? [ours]
      : threadMode === "image"
      ? [{ from: { id: pageId } }]
      : threadMode === "long"
      ? [{ ...ours, message: "x".repeat(2401) }]
      : [];
    return Response.json({ data, summary: { total_count: data.length } });
  }
  if (u.pathname === "/v26.0/222222_111111/comments") {
    assert.equal(h.get("authorization"), "Bearer synthetic-page");
    if (opts?.method === "GET") {
      assert.equal(u.searchParams.get("summary"), "can_comment");
      return Response.json({
        data: [],
        summary: storyMode === "noProof"
          ? {}
          : { can_comment: storyMode !== "closed" },
      });
    }
    assert.equal(opts?.method, "POST");
    assert.equal(
      new URLSearchParams(String(opts.body)).get("message"),
      "Merci pour votre visite à L’Union !",
    );
    storyPosts++;
    return Response.json({ id: "222222_888888" });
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
        ...(business ? ["business_management"] : []),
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
  if (u.pathname === "/v26.0/" + pageId) {
    directCalls++;
    assert.equal(u.searchParams.get("fields"), "id,name,access_token");
    assert(!u.searchParams.has("limit"));
    if (mode === "expired") return fail(190);
    if (mode === "slow") return fail(4);
    if (["fallback", "noaccess", "empty"].includes(mode)) return fail(100);
    return Response.json({
      tasks: mode === "grant" && !tokenInListOnly ? directTasks : undefined,
      name: mode === "renamed" ? "Bistro Démo du Marché" : "Bistro Démo",
      id: mode === "different" ? "222222222" : pageId,
      access_token: mode === "missing" || tokenInListOnly
        ? undefined
        : "synthetic-page",
    });
  }
  if (u.pathname.endsWith("/me/accounts")) {
    listCalls++;
    if (mode === "grant") {
      assert.equal(
        u.searchParams.get("fields"),
        tokenInListOnly ? "id,name,access_token,tasks" : "id,tasks",
      );
    }
    if (listFailure) return fail(listFailure);
    if (hidePage || ["empty", "renamed"].includes(mode)) {
      return Response.json({ data: [] });
    }
    const page = {
      name: mode === "wrong" ? "Autre" : "Bistro Démo",
      id: mode === "noaccess" ? "222222222" : accountId,
      ...(mode === "grant" ? { tasks: accountTasks } : {}),
      access_token:
        mode === "missing" || u.searchParams.get("fields") === "id,tasks"
          ? undefined
          : "synthetic-page",
    };
    return Response.json({
      data: mode === "ambiguous" ? [page, { ...page, id: "444444" }] : [page],
    });
  }
  if (u.pathname === "/v26.0/me/assigned_pages") {
    assignedCalls++;
    assert.equal(u.searchParams.get("fields"), "id,tasks");
    assert.equal(u.searchParams.get("limit"), "100");
    if (assignedFailure) return fail(assignedFailure);
    return Response.json({ data: assignments });
  }
  if (mode === "expired") return fail(190);
  if (mode === "broken") throw Error("synthetic-offline");
  if (u.pathname === "/v26.0/" + pageId + "/ratings") {
    if (mode === "partial") return fail(200);
    if (archive) {
      const after = u.searchParams.get("after");
      assert.equal(u.searchParams.get("limit"), "10");
      if (after) {
        assert.equal(after, "private cursor +/=");
        return Response.json({
          data: [{
            open_graph_story: { id: "222222_111111" },
            review_text: "Avis ancien",
          }],
        });
      }
      return Response.json({
        data: Array.from(
          { length: 10 },
          (_, i) => ({
            open_graph_story: { id: "333333_" + (i + 101) },
            review_text: "Avis " + i,
          }),
        ),
        paging: {
          next: "https://synthetic.invalid/must-not-follow",
          cursors: { after: "private cursor +/=" },
        },
      });
    }
    return Response.json({
      data: [{
        ...(storyMode
          ? {
            open_graph_story: {
              id: storyMode === "page" ? pageId : "222222_111111",
            },
          }
          : {}),
        review_text: storyMode === "edit"
          ? "Autre avis"
          : storyMode === "blank" || storyMode === "ratingOnly"
          ? ""
          : storyMode === "clipped"
          ? "a".repeat(2401)
          : "Bien",
        recommendation_type: storyMode === "blank" ? null : "positive",
        created_time: "2026-01-03T11:00Z",
        reviewer: { name: "synthetic-person" },
      }],
      paging: { next: "synthetic-url" },
    });
  }
  assert.equal(u.pathname, "/v26.0/" + pageId + "/posts");
  graphPosts++;
  if (mode === "recover") {
    return Response.json({
      data: [{ id: pageId + "_101" }, { id: pageId + "_102" }],
    });
  }
  if (mode === "coverage") {
    return Response.json({
      data: [
        { id: pageId + "_101" },
        {
          id: pageId + "_102",
          comments: {
            data: [{
              id: "102_11",
              from: { id: pageId },
              message: "rawPrivate",
            }, null],
            paging: { next: "synthetic-url" },
          },
        },
        ...[103, 104, 105].map((pid) => ({
          id: pageId + "_" + pid,
          comments: {
            data: Array.from(
              { length: 10 },
              (_, i) => ({ id: pid + "_" + i, message: "Test" }),
            ),
          },
        })),
      ],
    });
  }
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
          message: mode === "edit"
            ? "Bonsoir"
            : mode === "blank"
            ? " "
            : mode === "clipped"
            ? "a".repeat(2401)
            : "Bonjour",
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
  assert.equal((await run("overview")).overview, null);
  const upgrading = await run("status");
  assert.equal(upgrading.stage, "waiting");
  assert.equal(upgrading.upgrade, true);
  assert.equal(upgrading.linked, true);
  assert(!("link_id" in upgrading));
  await resetDelay();
  const duringUpgrade = await run("preview");
  assert.equal(duringUpgrade.stage, "connected");
  assert.equal(duringUpgrade.replies, false);
  assert.equal(duringUpgrade.preview.comments[0].body, "Bonjour");
  assert.equal((await run("preview")).error, "slow");
  assert.equal((await run("status")).stage, "waiting");
  await run("cancel");
  assert((await run("status")).offersReplies);
  await resetDelay();
  const post = async (
    d: Record<string, unknown>,
    auth = jwt(),
    expected = 200,
    ledger = "",
  ) => {
    const r = await handle(
      new Request(project + "/functions/v1/stopflow-facebook", {
        method: "POST",
        headers: {
          origin,
          authorization: auth,
          "x-stopflow-ledger": ledger,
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
  // A task only authorizes the pinned Page. Keep the existing read-only
  // link on rejection and until a separate, explicit confirmation.
  for (
    const tasks of [
      ["PROFILE_PLUS_FULL_CONTROL", "MANAGE", "PROFILE_PLUS_MANAGE"],
      ["PROFILE_PLUS_MODERATE_DELEGATE_COMMUNITY", "MODERATE_COMMUNITY"],
      ["PROFILE_PLUS_MESSAGING", "PROFILE_PLUS_CREATE_CONTENT"],
      ["NOT_MODERATE", "profile_plus_moderate", "PROFILE_PLUS_MODERATE "],
      "PROFILE_PLUS_MODERATE",
      [{ task: "PROFILE_PLUS_MODERATE" }],
      undefined,
    ]
  ) {
    directTasks = accountTasks = tasks;
    assert.equal((await upgrade()).error, "moderate");
    assert.equal((await run("status")).replies, false);
  }
  directTasks = undefined;
  accountTasks = ["PROFILE_PLUS_MODERATE"];
  accountId = "222222222";
  assert.equal((await upgrade()).error, "moderate");
  accountId = pageId;
  const viaList = await upgrade();
  assert.equal(viaList.stage, "confirm", viaList.error);
  assert.equal(viaList.id, pageId);
  assert.equal(viaList.upgrade, true);
  await run("cancel");
  tokenInListOnly = true;
  assert.equal((await upgrade()).stage, "confirm");
  await run("cancel");
  tokenInListOnly = false;
  // The token may only be available by ID, while tasks are only on
  // the current user's assigned Pages. Never accept permitted_tasks.
  hidePage = true;
  const reject = async (check: string) => {
    assert.deepEqual(await upgrade(), { error: "moderate", check });
    const state = await run("status");
    assert.equal(state.stage, "connected");
    assert.equal(state.replies, false);
  };
  await reject("unlisted_no_business");
  business = true;
  await reject("unlisted");
  assignments = [{ id: "55555555", tasks: ["MODERATE"] }];
  await reject("unlisted");
  assignments = [{ id: pageId, permitted_tasks: ["MODERATE"] }];
  await reject("no_tasks");
  assignments = [{
    id: pageId,
    tasks: ["MANAGE", "PROFILE_PLUS_MODERATE_DELEGATE_COMMUNITY"],
  }];
  await reject("no_moderation");
  assignments = [{ id: pageId, tasks: ["PROFILE_PLUS_MODERATE"] }];
  const fromPortfolio = await upgrade();
  assert.equal(fromPortfolio.stage, "confirm");
  assert.equal(fromPortfolio.id, pageId);
  assert.equal(fromPortfolio.upgrade, true);
  await run("cancel");
  assignments.push({ id: pageId, tasks: ["MODERATE"] });
  assert.equal((await upgrade()).error, "page_ambiguous");
  assignments.pop();
  assignedFailure = 190;
  assert.equal((await upgrade()).error, "expired");
  assignedFailure = 4;
  assert.equal((await upgrade()).error, "slow");
  assignedFailure = 1;
  await reject("task_lookup");
  business = false;
  for (assignedFailure of [100, 200]) await reject("unlisted_no_business");
  assignedFailure = 0;
  listFailure = 200;
  await reject("task_lookup");
  listFailure = 0;
  tokenInListOnly = true;
  await reject("no_page_token");
  tokenInListOnly = false;
  hidePage = false;
  accountTasks = undefined;
  assert.equal((await upgrade()).stage, "confirm");
  await run("cancel");
  const checksBeforeDenial = assignedCalls;
  accountTasks = ["CREATE_CONTENT"];
  await reject("no_moderation");
  accountTasks = [];
  await reject("no_tasks");
  accountTasks = "MODERATE";
  await reject("no_tasks");
  assert.equal(assignedCalls, checksBeforeDenial);
  assignments = [];
  console.log(
    "PASS Affectations, accès limité à la Page, diagnostics et refus explicites.",
  );
  accountTasks = undefined;
  directTasks = ["PROFILE_PLUS_MESSAGING", "PROFILE_PLUS_MODERATE"];
  const listsBeforeGrant = listCalls;
  const viaPage = await upgrade();
  assert.equal(viaPage.stage, "confirm", viaPage.error);
  assert.equal(viaPage.id, pageId);
  assert.equal(listCalls, listsBeforeGrant);
  await run("cancel");
  assert.equal(writes, 0);
  console.log(
    "PASS Tâches de modération, Page directe et liste, refus et annulation.",
  );
  assert.equal((await run("status")).replies, false);
  assert.equal(
    (await sql.unsafe("select link_id from private.rc_fb_links"))[0].link_id,
    original.link_id,
  );
  await resetDelay();
  const readonly = await run("preview");
  assert(readonly.preview.comments[0].ref && !readonly.replies);
  assert(!readonly.preview.comments[0].canReply);
  const anonBrief = brief({
    body:
      "Très mal accueilli, le chocolat chaud était froid et le vin chaud décevant. Test 1234",
    candidate: null,
    at: null,
    opinion: "positive",
  });
  assert.equal(anonBrief.tone, "déçu");
  assert(
    anonBrief.tags.includes("chocolat chaud") &&
      anonBrief.tags.includes("accueil"),
  );
  assert(!JSON.stringify(anonBrief).includes("Test"));
  // Local observations must stay attached to the right product, even with no punctuation.
  const scan = (body: string) => brief({ body, candidate: null, at: null });
  const drinks = scan(
    "Mal accueillis. Chocolat chaud : la tasse était chaude mais le contenu était froid. Vin chaud pas terrible. Client Exemple 987654",
  );
  assert.deepEqual(drinks.points, [
    "accueil peu aimable",
    "tasse chaude, chocolat froid",
    "vin chaud peu apprécié",
  ]);
  assert(
    !JSON.stringify(drinks).includes("Exemple") &&
      !JSON.stringify(drinks).includes("987654"),
  );
  const mix = scan("Le lunch était excellent mais le service était trop lent");
  assert.equal(mix.tone, "mitigé");
  assert(
    mix.points.includes("lunch apprécié") &&
      mix.points.includes("longue attente à table"),
  );
  const regular = scan("Chaque semaine le lunch est excellent !");
  assert.deepEqual(regular.points, ["lunch apprécié", "visites régulières"]);
  assert.equal(regular.tone, "satisfait");
  assert.equal(
    scan("Pouvez-vous me dire quand vous ouvrez ?").tone,
    "question",
  );
  assert.equal(scan("Je ne recommande pas").tone, "déçu");
  assert.equal(
    scan("Bonne cuisine, pas mal, bière bien froide, sans attente.").tone,
    "satisfait",
  );
  assert.deepEqual(
    scan("Chocolat chaud excellent et vin chaud servi froid.").points,
    ["vin chaud pas assez chaud", "chocolat chaud apprécié"],
  );
  assert.deepEqual(
    scan("La tarte al djote n’était pas assez croustillante").points,
    ["tarte al djote peu croustillante"],
  );
  assert.equal(
    scan("Le plat du jour est excellent mais le service est trop lent").tone,
    "mitigé",
  );
  assert.equal(
    scan("Le chocolat chaud était bon. Les frites étaient froides.").points
      .includes("chocolat servi froid"),
    false,
  );
  assert(
    !scan("J’ai été bien accueilli. Le temps était froid.").points.includes(
      "accueil peu aimable",
    ),
  );
  console.log(
    "PASS sens et précision des observations locales, compliments, demandes, critiques et nuances.",
  );
  const proof = "a".repeat(64);
  const draftRequest = {
    action: "draft_claim",
    ref: readonly.preview.reviews[0].ref,
    consent: true,
    requestId: crypto.randomUUID(),
  };
  const readBefore = calls;
  await post(draftRequest, jwt(), 403);
  await post(draftRequest, jwt(1), 403, proof);
  await post({ ...draftRequest, consent: false }, jwt(), 400, proof);
  await post({ ...draftRequest, raw: "injected" }, jwt(), 400, proof);
  assert.equal(
    (await post(draftRequest, jwt(0, 4), 200, proof)).error,
    "stale",
  );
  assert.equal((await run("draft_budget")).cents, 0);
  await sql.unsafe("update private.rc_config set cap_cents=2");
  const gen = await post(draftRequest, jwt(), 200, proof);
  assert(
    gen.context && gen.stage === "reserved" && !gen.warning && gen.formal &&
      gen.sign,
  );
  assert(!JSON.stringify(gen).includes("Bien"));
  assert.equal((await post(draftRequest, jwt(), 200, proof)).error, "ai_used");
  const concurrent = await Promise.all(
    [0, 1].map(() =>
      post(
        {
          ...draftRequest,
          ref: readonly.preview.comments[0].ref,
          requestId: crypto.randomUUID(),
        },
        jwt(),
        200,
        proof,
      )
    ),
  );
  assert.equal(
    concurrent.filter((x) => x.stage === "reserved" && x.warning).length,
    1,
  );
  assert.equal(concurrent.filter((x) => x.error === "ai_limit").length, 1);
  assert.equal((await run("draft_budget")).cents, 2);
  assert.equal(calls, readBefore);
  assert(
    !/Bien|Bonjour|synthetic/.test(
      JSON.stringify(await sql.unsafe("select * from private.rc_fb_ai_slots")),
    ),
  );
  console.log(
    "PASS IA sur lecture seule, autorisations, thèmes sans texte client, plafond concurrent, aucun appel externe.",
  );
  const readComment = readonly.preview.comments[0].ref,
    readReview = readonly.preview.reviews[0].ref;
  const beforeActions = calls;
  const resume = { action: "resume_view", ref: readComment };
  assert.deepEqual(await post(resume), { stage: "resumed", state: "open" });
  assert.equal((await post(resume, jwt(0, 4))).error, "stale");
  await post(resume, jwt(1), 403);
  await post({ ...resume, message: "Fictif" }, jwt(), 400);
  assert.equal(calls, beforeActions);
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
  assert.deepEqual(await post(resume), { stage: "resumed", state: "handled" });
  assert.equal(calls, beforeActions);
  console.log(
    "PASS Retour dans l’onglet sans extraction, budget ni publication. Autre session refusée.",
  );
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
  storyMode = "ready";
  threadMode = "story";
  const mixed = await recent();
  assert.equal(mixed.reviews[0].replyState, "published");
  assert.equal(mixed.reviews[0].canReply, false);
  assert.equal(mixed.reviews[0].thread.body, pageText);
  assert.equal(mixed.comments[0].replyState, "open");
  assert.equal((await run("overview")).overview.done, 1);
  assert.equal((await run("overview")).overview.open, 1);
  assert.equal(
    (await post({ action: "resume_view", ref: mixed.reviews[0].ref })).state,
    "published",
  );
  assert.equal(
    (await post({
      action: "reply_review",
      ref: mixed.reviews[0].ref,
      message: "Double",
    })).error,
    "already_answered",
  );
  assert.equal(
    (await post({ action: "reply_done", ref: mixed.reviews[0].ref })).error,
    "already_answered",
  );
  threadMode = "found";
  const found = await recent();
  for (const r of [found.reviews[0], found.comments[0]]) {
    assert.equal(r.replyState, "published");
    assert.equal(r.thread.body, pageText);
    assert.equal(r.thread.at, "2026-01-05T15:22:00.000Z");
    assert.equal(r.canReply, false);
  }
  assert.equal((await run("overview")).overview.done, 2);
  assert.equal(
    (await sql.unsafe("select * from private.rc_fb_replies")).length,
    0,
  );
  assert(
    !/Merci|222222|555555|rawPrivate|synthetic/.test(
      JSON.stringify(await sql.unsafe("select * from private.rc_fb_overview")),
    ),
  );
  threadMode = "image";
  const image = (await recent()).reviews[0];
  assert.equal(image.replyState, "published");
  assert.equal(image.thread.body, "");
  threadMode = "long";
  const long = (await recent()).comments[0].thread;
  assert.equal(long.truncated, true);
  assert.equal(long.body.length, 2400);
  threadMode = "other";
  const external = await recent();
  assert.equal(external.reviews[0].thread.status, "clear");
  assert.equal(external.comments[0].replyState, "open");
  assert.equal((await run("overview")).overview.done, 0);
  for (
    const test of [
      "missing",
      "count",
      "paged",
      "malformed",
      "hidden",
      "redacted",
      "unavailable",
      "rate",
    ]
  ) {
    threadMode = test;
    const uncertain = await recent();
    for (const entry of [uncertain.comments[0], uncertain.reviews[0]]) {
      assert.equal(entry.replyState, "unverified", test);
      assert.equal(entry.canReply, false);
      assert(!entry.thread.body);
    }
    assert.equal(
      uncertain.reviews[0].thread.status,
      ({
        missing: "incomplete",
        count: "incomplete",
        paged: "incomplete",
        malformed: "incomplete",
        hidden: "identity",
        redacted: "identity",
        unavailable: "unavailable",
        rate: "slow",
      } as Record<string, string>)[test],
    );
    const stats = (await run("overview")).overview;
    assert.equal(stats.open, 0);
    assert.equal(stats.uncertain, 2);
  }
  const unchecked = (await recent()).reviews[0].ref;
  assert.equal(
    (await post({ action: "reply_manual", ref: unchecked })).state,
    "manual",
  );
  assert.equal((await run("overview")).overview.done, 1);
  assert.equal(
    (await post({ action: "reply_reopen", ref: unchecked })).state,
    "unverified",
  );
  assert.equal(
    (await post({ action: "resume_view", ref: unchecked })).state,
    "unverified",
  );
  threadMode = "";
  mode = "recover";
  const recovered = await recent();
  assert.equal(recovered.comments[0].body, "Retrouvé");
  assert.equal(recovered.comments[0].canReply, true);
  assert(!recovered.incomplete);
  mode = "coverage";
  const capped = await recent();
  assert.equal(capped.comments.length, 20);
  assert.deepEqual(capped.coverage, {
    missing: 1,
    paged: 1,
    unreadable: 1,
    capped: true,
  });
  mode = "grant";
  archive = true;
  const first = await recent();
  assert(first.hasMore && first.history === 0 && first.reviews.length === 10);
  assert(!JSON.stringify(first).includes("private cursor"));
  const beforeArchive = await run("overview");
  const postCount = graphPosts;
  await resetDelay();
  const older = (await post({ action: "preview", history: 1 })).preview;
  assert.equal(older.reviews[0].body, "Avis ancien");
  assert.equal(older.comments.length, 0);
  assert.equal(older.hasMore, false);
  assert.equal(older.history, 1);
  assert.equal(graphPosts, postCount);
  assert.deepEqual(await run("overview"), beforeArchive);
  assert.equal(
    (await post({
      action: "reply_review",
      ref: older.reviews[0].ref,
      message: "Test",
    })).stage,
    "review",
  );
  for (const n of [-1, 1.5, 5, "2", null]) {
    await post({ action: "preview", history: n }, jwt(), 400);
  }
  await post({ action: "overview", history: 1 }, jwt(), 400);
  await post(
    { action: "preview", after: "http://synthetic.invalid" },
    jwt(),
    400,
  );
  await resetDelay();
  assert.equal(
    (await post({ action: "preview", history: 2 })).error,
    "history",
  );
  archive = false;
  assert.equal(writes + storyPosts, 0);
  console.log(
    "PASS réponses de la Page, identités, absence de preuve, synthèse, masquage, couverture, historique et isolation.",
  );
  const beforeBlocked = (await run("draft_budget")).cents;
  for (const test of ["blank", "clipped"]) {
    mode = test;
    storyMode = test;
    const input = await recent();
    for (const entry of [input.comments[0], input.reviews[0]]) {
      assert.equal(entry.canReply, false);
      assert.equal(entry.canDraft, false);
      assert.equal(entry.truncated, test === "clipped");
      assert(!entry.brief);
      assert.equal(
        (await post(
          { ...draftRequest, ref: entry.ref, requestId: crypto.randomUUID() },
          jwt(),
          200,
          proof,
        )).error,
        "stale",
      );
    }
  }
  assert.equal((await run("draft_budget")).cents, beforeBlocked);
  mode = "grant";
  storyMode = "ratingOnly";
  const ratingOnly = (await recent()).reviews[0];
  assert(ratingOnly.canReply && ratingOnly.brief.tone === "satisfait");
  storyMode = "";
  console.log(
    "PASS avis et commentaires vides ou tronqués sans crédit IA et recommandation seule conservée.",
  );
  let feed = await recent();
  assert(feed.reviews[0].ref && !feed.reviews[0].canReply);
  assert.equal(feed.reviews[0].replyState, "unverified");
  assert.equal(feed.reviews[0].thread.status, "no_thread");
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
  mode = "grant";
  threadMode = "found";
  assert.equal((await post(approved)).error, "already_answered");
  threadMode = "unavailable";
  assert.equal((await post(approved)).error, "thread_unverified");
  assert.equal(writes, 0);
  threadMode = "";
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
  assert.equal((await run("overview")).overview.open, 0);
  assert.equal((await run("overview")).overview.uncertain, 1);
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
    if (state === "unknown") {
      threadMode = "found";
      assert.equal((await recent()).comments[0].replyState, "unknown");
      threadMode = "";
    }
    assert.equal((await post(packet)).error, "busy_reply");
    assert.equal(writes, before + 1);
  }
  const records = await sql.unsafe("select * from private.rc_fb_replies");
  assert.equal(records.length, 4);
  assert(!/555555_|Bonjour|Merci|synthetic/.test(JSON.stringify(records)));
  mode = "grant";
  storyMode = "page";
  assert(!(await recent()).reviews[0].canReply);
  storyMode = "ready";
  const rating = (await recent()).reviews[0];
  assert(rating.canReply && !JSON.stringify(rating).includes("222222_111111"));
  const beforeApproval = { ...review, ref: rating.ref };
  storyMode = "noProof";
  assert.equal((await post(beforeApproval)).error, "no_thread");
  storyMode = "ready";
  const ratingTicket = (await post(beforeApproval)).ticket;
  assert(ratingTicket);
  const sendReview = { ...approved, ticket: ratingTicket };
  storyMode = "closed";
  assert.equal((await post(sendReview)).error, "no_thread");
  storyMode = "edit";
  assert.equal((await post(sendReview)).error, "changed");
  storyMode = "";
  assert.equal((await post(sendReview)).error, "changed");
  storyMode = "ready";
  threadMode = "story";
  assert.equal((await post(sendReview)).error, "already_answered");
  threadMode = "";
  assert.equal(storyPosts, 0);
  assert.equal((await post(sendReview)).state, "published");
  assert.equal((await post(sendReview)).error, "busy_reply");
  assert.equal(storyPosts, 1);
  assert.equal((await recent()).reviews[0].replyState, "published");
  console.log(
    "PASS avis simulé, vérification du fil exact, refus, modification, validation, publication unique.",
  );
  storyMode = "";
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
