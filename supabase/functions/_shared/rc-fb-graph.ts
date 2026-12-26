import { type Config, redirect } from "./rc-fb-store.ts";

const version = "v26.0";
const graph = "https://graph.facebook.com/" + version + "/";
const required = ["pages_show_list", "pages_read_engagement", "pages_read_user_content"];
type Fetch = typeof fetch;
type RecordData = Record<string, unknown>;
export class FbError extends Error {}
const text = (value: unknown, max = 2400) => typeof value === "string" ? value.trim().slice(0, max) : "";
const tokenOf = (value: unknown) => {
  if (typeof value !== "string" || !/^[!-~]{10,8192}$/.test(value)) throw new FbError("permissions");
  return value;
};
const canonical = (s: string) =>
  s.normalize("NFC").trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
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
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
async function send(fetcher: Fetch, url: URL, opts: RequestInit): Promise<RecordData> {
  try {
    const response = await fetcher(url, {
      ...opts,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    const result = await response.json();
    if (!result || typeof result !== "object") throw new FbError("provider");
    if (!response.ok || result.error) {
      const code = result.error?.code;
      if (code === 190 || code === 102 || response.status === 401) throw new FbError("expired");
      if ([10, 200, 283].includes(code) || response.status === 403) throw new FbError("permissions");
      if ([4, 17, 32, 613].includes(code) || response.status === 429) throw new FbError("slow");
      throw new FbError("provider");
    }
    return result;
  } catch (e) {
    if (e instanceof FbError) throw e;
    throw new FbError("provider");
  }
}
// Only the OAuth exchange uses POST. Send secrets in the body, never in URLs.
async function exchange(fetcher: Fetch, cfg: Config, secret: string, args: Record<string, string>) {
  const r = await send(fetcher, new URL(graph + "oauth/access_token"), {
    method: "POST",
    body: new URLSearchParams({ client_id: cfg.app_id, client_secret: secret, ...args }),
  });
  return tokenOf(r.access_token);
}
async function read(
  fetcher: Fetch,
  secret: string,
  token: string,
  path: string,
  fields: string,
  limit: number,
) {
  if (!/^(?:me\/(?:accounts|permissions)|[0-9]{4,24}\/(?:ratings|posts))$/.test(path)) {
    throw new FbError("page");
  }
  const url = new URL(graph + path);
  url.search = new URLSearchParams({
    fields,
    limit: String(limit),
    appsecret_proof: await proof(secret, token),
  }).toString();
  const result = await send(fetcher, url, {
    method: "GET",
    headers: { authorization: "Bearer " + token },
  });
  return items(result.data).slice(0, limit);
}
export async function resolvePage(fetcher: Fetch, cfg: Config, secret: string, code: string) {
  const short = await exchange(fetcher, cfg, secret, { code, redirect_uri: redirect });
  const user = await exchange(fetcher, cfg, secret, {
    grant_type: "fb_exchange_token",
    fb_exchange_token: short,
  });
  const perms = await read(fetcher, secret, user, "me/permissions", "permission,status", 100);
  if (!required.every((k) => perms.some((p) => p.permission === k && p.status === "granted"))) {
    throw new FbError("permissions");
  }
  const pages = await read(fetcher, secret, user, "me/accounts", "id,name,access_token", 100);
  const match = pages.filter((p) =>
    typeof p.id === "string" && /^[0-9]{4,24}$/.test(p.id) &&
    canonical(text(p.name, 180)) === canonical(cfg.expected_name) &&
    (!cfg.pinned_page || p.id === cfg.pinned_page)
  );
  if (match.length !== 1) throw new FbError("page");
  return { id: String(match[0].id), token: tokenOf(match[0].access_token) };
}
function date(value: unknown) {
  const when = Date.parse(text(value, 42));
  return Number.isFinite(when) ? new Date(when).toISOString() : null;
}
// Explicit projections only. No authors, profile identifiers, media URLs or Graph paging links leave the server.
export async function preview(fetcher: Fetch, secret: string, token: string, page: string) {
  const [ratings, posts] = await Promise.allSettled([
    read(
      fetcher,
      secret,
      token,
      page + "/ratings",
      "created_time,recommendation_type,rating,review_text",
      10,
    ),
    read(
      fetcher,
      secret,
      token,
      page + "/posts",
      "message,created_time,comments.order(reverse_chronological).limit(10){message,created_time}",
      5,
    ),
  ]);
  const problems = [ratings, posts].map((x) => x.status === "rejected" ? x.reason.message : null);
  if (problems.includes("expired")) throw new FbError("expired");
  if (problems.every(Boolean)) throw new FbError(problems[0]);
  const reviews = ratings.status === "fulfilled"
    ? ratings.value.map((r) => ({
      body: text(r.review_text),
      at: date(r.created_time),
      opinion: ["positive", "negative"].includes(String(r.recommendation_type))
        ? String(r.recommendation_type)
        : null,
      rating: typeof r.rating === "number" && [1, 2, 3, 4, 5].includes(r.rating) ? r.rating : null,
    }))
    : null;
  let incomplete = false;
  const comments = posts.status === "fulfilled"
    ? posts.value.flatMap((p) => {
      const list = (p.comments as RecordData | undefined)?.data;
      if (!Array.isArray(list)) {
        incomplete = true;
        return [];
      }
      return items(list).slice(0, 10).map((c) => ({
        body: text(c.message),
        at: date(c.created_time),
        post: text(p.message, 100),
      }));
    }).sort((a, b) => (b.at || "").localeCompare(a.at || "")).slice(0, 20)
    : null;
  return { reviews, comments, incomplete, problems };
}
