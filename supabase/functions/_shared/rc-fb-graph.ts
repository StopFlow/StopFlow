import { type Config, redirect } from "./rc-fb-store.ts";

const version = "v26.0";
const graph = "https://graph.facebook.com/" + version + "/";
const required = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_read_user_content",
];
type Fetch = typeof fetch;
type RecordData = Record<string, unknown>;
export class FbError extends Error {}
class UnsupportedQuery extends FbError {}
// Keep the original error for clients that are already open. Never send
// provider payloads, user identifiers or task lists to the browser.
export class ModerationError extends FbError {
  constructor(
    readonly check:
      | "unlisted"
      | "unlisted_no_business"
      | "no_tasks"
      | "no_moderation"
      | "no_page_token"
      | "task_lookup",
  ) {
    super("moderate");
  }
}
const text = (value: unknown, max = 2400) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const tokenOf = (value: unknown, error = "permissions") => {
  if (typeof value !== "string" || !/^[!-~]{10,8192}$/.test(value)) {
    throw new FbError(error);
  }
  return value;
};
const canonical = (s: string) =>
  s.normalize("NFC").trim().toLowerCase().replace(/[’‘]/g, "'").replace(
    /\s+/g,
    " ",
  );
const items = (v: unknown): RecordData[] => {
  if (!Array.isArray(v)) throw new FbError("provider");
  return v.filter((x) => x && typeof x === "object");
};
export function loginUrl(cfg: Config, state: string) {
  const url = new URL("https://www.facebook.com/" + version + "/dialog/oauth");
  url.search = new URLSearchParams({
    client_id: cfg.app_id,
    config_id: cfg.config_id,
    response_type: "code",
    redirect_uri: redirect,
    state,
  }).toString();
  return url.href;
}
async function proof(secret: string, token: string) {
  const utf = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    utf.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = await crypto.subtle.sign("HMAC", key, utf.encode(token));
  return Array.from(
    new Uint8Array(bytes),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
async function send(
  fetcher: Fetch,
  url: URL,
  opts: RequestInit,
): Promise<RecordData> {
  try {
    const response = await fetcher(url, {
      ...opts,
      redirect: "error",
      signal: opts.signal ?? AbortSignal.timeout(10000),
    });
    const result = await response.json();
    if (!result || typeof result !== "object") throw new FbError("provider");
    if (!response.ok || result.error) {
      const code = result.error?.code;
      if (code === 190 || code === 102 || response.status === 401) {
        throw new FbError("expired");
      }
      if ([10, 200, 283].includes(code) || response.status === 403) {
        throw new FbError("permissions");
      }
      if ([4, 17, 32, 613].includes(code) || response.status === 429) {
        throw new FbError("slow");
      }
      if (code === 100) throw new UnsupportedQuery("provider");
      throw new FbError("provider");
    }
    return result;
  } catch (e) {
    if (e instanceof FbError) throw e;
    throw new FbError("provider");
  }
}
// OAuth exchanges are separate from the single explicit comment-reply endpoint below.
async function exchange(
  fetcher: Fetch,
  cfg: Config,
  secret: string,
  args: Record<string, string>,
) {
  const r = await send(fetcher, new URL(graph + "oauth/access_token"), {
    method: "POST",
    body: new URLSearchParams({
      client_id: cfg.app_id,
      client_secret: secret,
      ...args,
    }),
  });
  return tokenOf(r.access_token);
}
async function get(
  fetcher: Fetch,
  secret: string,
  token: string,
  path: string,
  fields: string,
  limit?: number,
  after?: string,
) {
  if (
    !/^(?:me\/(?:accounts|assigned_pages|permissions)|[0-9]{4,24}(?:\/(?:ratings|posts))?)$/
      .test(path)
  ) {
    throw new FbError("page");
  }
  const url = new URL(graph + path);
  url.search = new URLSearchParams({
    fields,
    ...(limit ? { limit: String(limit) } : {}),
    ...(after ? { after } : {}),
    appsecret_proof: await proof(secret, token),
  }).toString();
  return await send(fetcher, url, {
    method: "GET",
    headers: { authorization: "Bearer " + token },
  });
}
async function read(
  fetcher: Fetch,
  secret: string,
  token: string,
  path: string,
  fields: string,
  limit: number,
) {
  const result = await get(fetcher, secret, token, path, fields, limit);
  return items(result.data).slice(0, limit);
}
const pageFields = "id,name,access_token";
const isPageId = (id: unknown): id is string =>
  typeof id === "string" && /^[0-9]{4,24}$/.test(id);
function pageDetails(page: RecordData) {
  if (!isPageId(page.id)) throw new FbError("page");
  const name = text(page.name, 181);
  if (name.length < 2 || name.length > 180 || /\p{Cc}/u.test(name)) {
    throw new FbError("page_name");
  }
  return { id: page.id, name, token: tokenOf(page.access_token, "page_token") };
}
function checkTasks(page: RecordData) {
  if (
    !Array.isArray(page.tasks) || !page.tasks.length ||
    !page.tasks.every((v) => typeof v === "string")
  ) {
    throw new ModerationError("no_tasks");
  }
  if (
    !page.tasks.some((v) => v === "MODERATE" || v === "PROFILE_PLUS_MODERATE")
  ) {
    throw new ModerationError("no_moderation");
  }
}
// The Page node supplies the token. Meta documents tasks on the edges
// linking the current user to a Page, not as a regular Page field.
async function checkModerator(
  fetcher: Fetch,
  secret: string,
  user: string,
  id: string,
  direct: RecordData | undefined,
  business: boolean,
) {
  if (direct?.access_token && direct.tasks !== undefined) {
    checkTasks(direct);
    return pageDetails(direct);
  }
  const fields = direct?.access_token ? "id,tasks" : pageFields + ",tasks";
  let pages: RecordData[];
  try {
    pages = await read(fetcher, secret, user, "me/accounts", fields, 100);
  } catch (e) {
    if (
      e instanceof FbError && ["permissions", "provider"].includes(e.message)
    ) {
      throw new ModerationError("task_lookup");
    }
    throw e;
  }
  const matches = pages.filter((p) => p.id === id);
  if (matches.length > 1) throw new FbError("page_ambiguous");
  const listed = matches[0];
  const source = direct?.access_token ? direct : listed;
  if (!source?.access_token) throw new ModerationError("no_page_token");
  const details = pageDetails(source);
  if (listed?.tasks !== undefined) {
    checkTasks(listed);
    return details;
  }
  // Only for a missing Page or omitted field. Use the same user and pinned
  // ID. Never substitute permitted_tasks (assignable rights) or override
  // an explicit task list, including an empty one.
  let assigned: RecordData[];
  try {
    assigned = await read(
      fetcher,
      secret,
      user,
      "me/assigned_pages",
      "id,tasks",
      100,
    );
  } catch (e) {
    if (
      !(e instanceof FbError) ||
      !["permissions", "provider"].includes(e.message)
    ) throw e;
    if (e.message === "provider" && !(e instanceof UnsupportedQuery)) {
      throw new ModerationError("task_lookup");
    }
    // An ordinary login may not expose the business-scoped edge.
    // In that case the diagnostic describes only the standard list.
    assigned = [];
  }
  const same = assigned.filter((p) => p.id === id);
  if (same.length > 1) throw new FbError("page_ambiguous");
  if (!same.length) {
    throw new ModerationError(
      listed ? "no_tasks" : business ? "unlisted" : "unlisted_no_business",
    );
  }
  checkTasks(same[0]);
  return details;
}
// A configured ID is authoritative even when the Page is renamed or /me/accounts is empty.
// The ID comes exclusively from the private configuration. No substitution by name is allowed.
async function pinnedPage(
  fetcher: Fetch,
  secret: string,
  user: string,
  id: string,
  upgrade = false,
  business = false,
) {
  if (!isPageId(id)) throw new FbError("page");
  let direct: RecordData | undefined;
  try {
    direct = await get(fetcher, secret, user, id, pageFields);
  } catch (e) {
    if (
      !(e instanceof FbError) ||
      !["permissions", "provider"].includes(e.message)
    ) throw e;
  }
  if (direct && direct.id !== id) throw new FbError("page");
  if (upgrade) {
    return await checkModerator(fetcher, secret, user, id, direct, business);
  }
  if (direct?.access_token) return pageDetails(direct);
  // Some accounts expose the Page token only on the list edge. Accept the identical ID only.
  const pages = await read(
    fetcher,
    secret,
    user,
    "me/accounts",
    pageFields,
    100,
  );
  const listed = pages.find((p) => p.id === id);
  if (listed) return pageDetails(listed);
  if (direct) throw new FbError("page_token");
  throw new FbError(pages.length ? "page_access" : "pages_empty");
}
export async function resolvePage(
  fetcher: Fetch,
  cfg: Config,
  secret: string,
  code: string,
  upgrade = false,
) {
  const short = await exchange(fetcher, cfg, secret, {
    code,
    redirect_uri: redirect,
  });
  const user = await exchange(fetcher, cfg, secret, {
    grant_type: "fb_exchange_token",
    fb_exchange_token: short,
  });
  const perms = await read(
    fetcher,
    secret,
    user,
    "me/permissions",
    "permission,status",
    100,
  );
  if (
    !required.every((k) =>
      perms.some((p) => p.permission === k && p.status === "granted")
    )
  ) {
    throw new FbError("permissions");
  }
  if (
    upgrade &&
    (!cfg.pinned_page ||
      !perms.some((p) =>
        p.permission === "pages_manage_engagement" && p.status === "granted"
      ))
  ) throw new FbError("engagement");
  if (cfg.pinned_page !== null) {
    const business = perms.some((p) =>
      p.permission === "business_management" && p.status === "granted"
    );
    return await pinnedPage(
      fetcher,
      secret,
      user,
      cfg.pinned_page,
      upgrade,
      business,
    );
  }
  const pages = await read(
    fetcher,
    secret,
    user,
    "me/accounts",
    pageFields,
    100,
  );
  if (!pages.length) throw new FbError("pages_empty");
  const match = pages.filter((p) =>
    isPageId(p.id) &&
    canonical(text(p.name, 181)) === canonical(cfg.expected_name)
  );
  if (!match.length) throw new FbError("page_name");
  if (match.length !== 1) throw new FbError("page_ambiguous");
  return pageDetails(match[0]);
}
function date(value: unknown) {
  const when = Date.parse(text(value, 42));
  return Number.isFinite(when) ? new Date(when).toISOString() : null;
}
// Explicit projections only. No authors, profile identifiers, media URLs or Graph paging links leave the server.
const simpleFields =
  "id,message,created_time,comments.order(reverse_chronological).limit(10){id,message,created_time,from{id}}";
const replyFields =
  "id,message,created_time,comments.order(reverse_chronological).limit(10){id,message,created_time,can_comment,is_hidden,from{id}}";
export type Candidate = {
  cid: string;
  pid: string;
  body: string;
  at: string | null;
  post: string;
  can: boolean;
};
function candidate(
  page: string,
  p: RecordData,
  c: RecordData,
): Candidate | null {
  // The target always comes from a Page-owned post read with the pinned Page token.
  if (
    (c.from as RecordData | undefined)?.id === page ||
    typeof p.id !== "string" || !p.id.startsWith(page + "_") ||
    !/^[0-9]{4,24}_[0-9]{1,30}$/.test(p.id) ||
    typeof c.id !== "string" || !/^[0-9]{1,30}(?:_[0-9]{1,30})?$/.test(c.id)
  ) return null;
  const body = typeof c.message === "string" ? c.message : "";
  return {
    cid: c.id,
    pid: p.id,
    body,
    at: date(c.created_time),
    post: typeof p.message === "string" ? p.message : "",
    can: c.can_comment === true && c.is_hidden !== true && !!body.trim() &&
      body.trim().length <= 2400,
  };
}
// A missing expanded edge is not evidence that the post has no comments.
// Try the exact post once; an empty list is a valid result, an error is not.
async function commentsForPost(
  fetcher: Fetch,
  secret: string,
  token: string,
  page: string,
  post: RecordData,
  rich: boolean,
): Promise<RecordData | undefined> {
  const edge = post.comments as RecordData | undefined;
  if (Array.isArray(edge?.data)) return edge;
  if (
    typeof post.id !== "string" || !post.id.startsWith(page + "_") ||
    !/^[0-9]{4,24}_[0-9]{1,30}$/.test(post.id)
  ) return;
  const url = new URL(graph + post.id + "/comments");
  url.search = new URLSearchParams({
    fields: "id,message,created_time,from{id}" +
      (rich ? ",can_comment,is_hidden" : ""),
    filter: "toplevel",
    order: "reverse_chronological",
    limit: "10",
    appsecret_proof: await proof(secret, token),
  }).toString();
  try {
    return await send(fetcher, url, {
      method: "GET",
      signal: AbortSignal.timeout(4000),
      headers: { authorization: "Bearer " + token },
    });
  } catch (e) {
    if (e instanceof FbError && e.message === "expired") throw e;
    return undefined;
  }
}
export async function currentCandidate(
  fetcher: Fetch,
  secret: string,
  token: string,
  page: string,
  pid: string,
  cid: string,
) {
  const posts = await read(
    fetcher,
    secret,
    token,
    page + "/posts",
    replyFields,
    5,
  );
  for (const p of posts) {
    if (p.id !== pid) continue;
    const list = (await commentsForPost(fetcher, secret, token, page, p, true))
      ?.data;
    if (!Array.isArray(list)) break;
    for (const c of items(list).slice(0, 10)) {
      if (c.id === cid) return candidate(page, p, c);
    }
  }
  return null;
}
export type FeedItem = {
  body: string;
  at: string | null;
  post?: string;
  postAt?: string | null;
  opinion?: string | null;
  rating?: number | null;
  candidate: Candidate | null;
  story?: string;
  clipped?: boolean;
  thread?: Thread;
};
type Thread = {
  status: "page";
  body: string;
  at: string | null;
  truncated: boolean;
} | {
  status:
    | "clear"
    | "no_thread"
    | "incomplete"
    | "identity"
    | "unavailable"
    | "slow";
};

// Only inspect the exact review story or public comment supplied by this Page.
// Never follow a Graph URL or expose the identities of other commenters.
export async function inspectThread(
  fetcher: Fetch,
  secret: string,
  token: string,
  page: string,
  target: string,
  signal: AbortSignal = AbortSignal.timeout(8000),
): Promise<Thread> {
  if (!/^[0-9]{1,30}(?:_[0-9]{1,30})?$/.test(target) || target === page) {
    return { status: "no_thread" };
  }
  const url = new URL(graph + target + "/comments");
  url.search = new URLSearchParams({
    fields: "from{id},message,created_time,is_hidden",
    limit: "50",
    filter: "toplevel",
    summary: "total_count",
    appsecret_proof: await proof(secret, token),
  }).toString();
  try {
    const result = await send(fetcher, url, {
      method: "GET",
      signal,
      headers: { authorization: "Bearer " + token },
    });
    const data = items(result.data);
    const total = (result.summary as RecordData | undefined)?.total_count;
    let found: Extract<Thread, { status: "page" }> | undefined;
    let unidentified = false;
    for (const r of data) {
      const author = (r.from as RecordData | undefined)?.id;
      if (!isPageId(author) || r.is_hidden === true) {
        unidentified = true;
        continue;
      }
      if (author !== page) continue;
      const at = date(r.created_time);
      if (!found || (at || "") > (found.at || "")) {
        found = {
          status: "page",
          at,
          body: text(r.message),
          truncated: typeof r.message === "string" &&
            r.message.trim().length > 2400,
        };
      }
    }
    if (found) return found;
    if (unidentified) return { status: "identity" };
    // A missing author, a missing count or unseen pages are never proof of absence.
    if (
      total !== data.length ||
      data.length !== (result.data as unknown[]).length ||
      (result.paging as RecordData | undefined)?.next
    ) {
      return { status: "incomplete" };
    }
    return { status: "clear" };
  } catch (e) {
    return {
      status: e instanceof FbError && e.message === "slow"
        ? "slow"
        : "unavailable",
    };
  }
}

// Four workers share one deadline, including on a full 30-item page.
async function inspectWindow(
  fetcher: Fetch,
  secret: string,
  token: string,
  page: string,
  list: FeedItem[],
) {
  const signal = AbortSignal.timeout(8000);
  let limited = false;
  const queue = list.values();
  async function worker() {
    for (const row of queue) {
      const id = row.story || row.candidate?.cid;
      if (!id) row.thread = { status: "no_thread" };
      else if (limited || signal.aborted) {
        row.thread = { status: limited ? "slow" : "unavailable" };
      } else {
        row.thread = await inspectThread(
          fetcher,
          secret,
          token,
          page,
          id,
          signal,
        );
        if (row.thread.status === "slow") limited = true;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
}
export const lastReviewPage = 4;

async function fetchRatings(
  fetcher: Fetch,
  secret: string,
  token: string,
  page: string,
  index: number,
  allowFallback = true,
) {
  if (!Number.isInteger(index) || index < 0 || index > lastReviewPage) {
    throw new FbError("invalid");
  }
  const base = "created_time,recommendation_type,rating,review_text";
  let fields = base + ",open_graph_story{id}";
  let after: string | undefined;
  const cursors = new Set<string>();
  // Walk only as far as the requested block. Provider cursors never enter the client.
  for (let i = 0; i <= index; i++) {
    const load = () =>
      get(fetcher, secret, token, page + "/ratings", fields, 10, after);
    let response: RecordData;
    try {
      response = await load();
    } catch (e) {
      if (
        !allowFallback || fields === base || !(e instanceof FbError) ||
        !["provider", "permissions"].includes(e.message)
      ) throw e;
      fields = base;
      response = await load();
    }
    const rows = items(response.data).slice(0, 10);
    const paging = response.paging as RecordData | undefined;
    const cursor = (paging?.cursors as RecordData | undefined)?.after;
    const more = !!paging?.next && rows.length > 0;
    const next = more && typeof cursor === "string" && cursor.length > 0 &&
        cursor.length <= 2048 && !cursors.has(cursor)
      ? cursor
      : undefined;
    if (i === index) {
      return {
        rows,
        hasMore: !!next && index < lastReviewPage,
        historyLimit: more && (!next || index === lastReviewPage),
      };
    }
    if (!next) break;
    cursors.add(next);
    after = next;
  }
  throw new FbError("history");
}

function rating(r: RecordData, page: string): FeedItem {
  const id = (r.open_graph_story as RecordData | undefined)?.id;
  return {
    candidate: null,
    clipped: typeof r.review_text === "string" &&
      r.review_text.trim().length > 2400,
    story: typeof id === "string" && id !== page &&
        /^[0-9]{1,30}(?:_[0-9]{1,30})?$/.test(id)
      ? id
      : undefined,
    body: text(r.review_text),
    at: date(r.created_time),
    opinion: ["positive", "negative"].includes(String(r.recommendation_type))
      ? String(r.recommendation_type)
      : null,
    rating: typeof r.rating === "number" && [1, 2, 3, 4, 5].includes(r.rating)
      ? r.rating
      : null,
  };
}
// /ratings is read-only. Only a story identified on this same Page with an
// explicit can_comment=true on its comments edge may receive a direct reply.
export async function currentReview(
  fetcher: Fetch,
  secret: string,
  token: string,
  page: string,
  story: string,
  index = 0,
) {
  if (!/^[0-9]{1,30}(?:_[0-9]{1,30})?$/.test(story) || story === page) {
    throw new FbError("no_thread");
  }
  const rows = (await fetchRatings(fetcher, secret, token, page, index, false))
    .rows.map(
      (r) => rating(r, page),
    ).filter((r) => r.story === story);
  if (rows.length !== 1 || rows[0].clipped) throw new FbError("changed");
  const url = new URL(graph + story + "/comments");
  url.search = new URLSearchParams({
    fields: "id",
    limit: "0",
    summary: "can_comment",
    appsecret_proof: await proof(secret, token),
  }).toString();
  try {
    const result = await send(fetcher, url, {
      method: "GET",
      headers: { authorization: "Bearer " + token },
    });
    if (
      !Array.isArray(result.data) ||
      (result.summary as RecordData | undefined)?.can_comment !== true
    ) throw new FbError("no_thread");
  } catch (e) {
    if (e instanceof FbError && ["expired", "slow"].includes(e.message)) {
      throw e;
    }
    throw new FbError("no_thread");
  }
  return rows[0];
}
export async function preview(
  fetcher: Fetch,
  secret: string,
  token: string,
  page: string,
  replies: boolean,
  index = 0,
) {
  const recover = (e: unknown) =>
    e instanceof FbError && ["provider", "permissions"].includes(e.message);
  let rich = replies;
  const fetchPosts = async () => {
    if (replies) {
      try {
        return await read(
          fetcher,
          secret,
          token,
          page + "/posts",
          replyFields,
          5,
        );
      } catch (e) {
        if (!recover(e)) throw e;
        rich = false;
      }
    }
    try {
      return await read(
        fetcher,
        secret,
        token,
        page + "/posts",
        simpleFields,
        5,
      );
    } catch (e) {
      if (!recover(e)) throw e;
      return await read(
        fetcher,
        secret,
        token,
        page + "/posts",
        simpleFields.replace(",from{id}", ""),
        5,
      );
    }
  };
  const [ratings, posts] = await Promise.allSettled([
    fetchRatings(fetcher, secret, token, page, index),
    index ? Promise.resolve([] as RecordData[]) : fetchPosts(),
  ]);
  const problems = [ratings, posts].map((x) =>
    x.status === "rejected"
      ? (x.reason instanceof FbError ? x.reason.message : "provider")
      : null
  );
  if (problems.includes("expired")) throw new FbError("expired");
  if (index && problems[0]) throw new FbError(problems[0]);
  if (problems.every(Boolean)) throw new FbError(problems[0] || "provider");
  const reviews: FeedItem[] | null = ratings.status === "fulfilled"
    ? ratings.value.rows.map((r) => rating(r, page))
    : null;
  if (posts.status === "fulfilled") {
    await Promise.all(
      posts.value.slice(0, 5).map(async (post) => {
        post.comments = await commentsForPost(
          fetcher,
          secret,
          token,
          page,
          post,
          rich,
        );
      }),
    );
  }
  const coverage = { missing: 0, paged: 0, unreadable: 0, capped: false };
  // Select in the same order as the Messages view before applying its
  // ceiling. A late reply on an old post must not crowd out newer posts.
  const seen = new Set<string>();
  const ordered: FeedItem[] | null = posts.status === "fulfilled"
    ? posts.value.slice(0, 5).flatMap((p) => {
      const connection = p.comments as RecordData | undefined;
      const list = connection?.data;
      if (!Array.isArray(list)) {
        coverage.missing++;
        return [];
      }
      if (
        (connection?.paging as RecordData | undefined)?.next || list.length > 10
      ) {
        coverage.paged++;
      }
      const entries = items(list).filter((c) => !Array.isArray(c));
      coverage.unreadable += list.length - entries.length;
      return entries.slice(0, 10).flatMap((c) => {
        if (
          (c.from as RecordData | undefined)?.id === page ||
          c.is_hidden === true
        ) return [];
        const target = candidate(page, p, c);
        if (target) {
          if (seen.has(target.cid)) return [];
          seen.add(target.cid);
        }
        if (target && !rich) target.can = false;
        return {
          candidate: target,
          clipped: typeof c.message === "string" &&
            c.message.trim().length > 2400,
          body: text(c.message),
          at: date(c.created_time),
          post: text(p.message, 160),
          postAt: date(p.created_time),
        };
      });
    }).sort((a, b) =>
      (b.postAt || b.at || "").localeCompare(a.postAt || a.at || "") ||
      (b.at || "").localeCompare(a.at || "")
    )
    : null;
  coverage.capped = !!ordered && ordered.length > 20;
  const comments = ordered?.slice(0, 20) ?? null;
  await inspectWindow(fetcher, secret, token, page, [
    ...(reviews || []),
    ...(comments || []),
  ]);
  return {
    reviews,
    comments,
    problems,
    coverage,
    incomplete: Object.values(coverage).some(Boolean),
    history: index,
    hasMore: ratings.status === "fulfilled" && ratings.value.hasMore,
    historyLimit: ratings.status === "fulfilled" && ratings.value.historyLimit,
  };
}

// Never retry a write. Any unconfirmed outcome remains locked for manual reconciliation.
export async function postReply(
  fetcher: Fetch,
  secret: string,
  token: string,
  target: Pick<Candidate, "cid" | "can">,
  message: string,
) {
  if (!target.can || !/^[0-9]{1,30}(?:_[0-9]{1,30})?$/.test(target.cid)) {
    throw new FbError("changed");
  }
  try {
    const response = await fetcher(new URL(graph + target.cid + "/comments"), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { authorization: "Bearer " + token },
      body: new URLSearchParams({
        message,
        appsecret_proof: await proof(secret, token),
      }),
    });
    const data = await response.json();
    if (
      response.ok && !data.error && typeof data.id === "string" &&
      /^[0-9]{1,30}(?:_[0-9]{1,30})?$/.test(data.id)
    ) return "published";
    if (
      response.status >= 400 && response.status < 500 &&
      [10, 100, 102, 190, 200, 283].includes(data?.error?.code)
    ) return "refused";
  } catch {
    /* Network status cannot establish whether the write reached Meta. */
  }
  return "unknown";
}
