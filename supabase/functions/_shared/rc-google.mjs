// Pilot only. The client can never supply an API path, a Google account ID or a Page ID.
export const project = "https://mmrdpyhoawwoplbzqwag.supabase.co";
export const origin = "https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app";
export const redirect = project + "/functions/v1/stopflow-google-retour";
export const scope = "https://www.googleapis.com/auth/business.manage";
const tokenURL = "https://oauth2.googleapis.com/token";
const accountURL = "https://mybusinessaccountmanagement.googleapis.com/v1/accounts";
const directory = "https://mybusinessbusinessinformation.googleapis.com/v1/";
const reviews = "https://mybusiness.googleapis.com/v4/";
const accountRef = /^accounts\/[0-9]{1,32}$/;
const locationRef = /^locations\/[0-9]{1,32}$/;
const stars = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
const object = x => x !== null && typeof x === "object" && !Array.isArray(x);
const text = (x, n) => typeof x === "string" && x.length <= n ? x.trim() : "";
const date = x => typeof x === "string" && /^\d{4}-\d\d-\d\dT/.test(x) &&
  Number.isFinite(Date.parse(x)) ? new Date(x).toISOString() : null;

export class GoogleIssue extends Error {}
export function fail(key) { throw new GoogleIssue(key); }

export function consent(client, state, challenge, renewable = false) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: client, redirect_uri: redirect, response_type: "code",
    access_type: renewable ? "offline" : "online", prompt: renewable ? "consent select_account" : "select_account", scope, state,
    code_challenge: challenge, code_challenge_method: "S256",
  }).toString();
  return u.href;
}

async function parse(response, exchange = false) {
  if (!response.ok) {
    // Don't relay raw provider data to a user or logger.
    if (response.status === 429) fail("quota");
    if (response.status === 401) fail("expired");
    if (response.status === 403) fail("denied");
    if (response.status === 404) fail("location");
    if (exchange && response.status === 400) fail("expired");
    fail("offline");
  }
  const value = await response.json();
  if (!object(value) || value.error) fail("incomplete");
  return value;
}

// Only token requests are POSTs. Legacy online attempts never retain a refresh token.
async function tokens(fetcher, config, fields, renewable, previous) {
  const response = await fetcher(tokenURL, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000), cache: "no-store",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.client, client_secret: config.secret, ...fields }),
  });
  if (previous && !response.ok) {
    if (response.status === 429) fail("quota");
    if (response.status === 400 && (await response.json())?.error === "invalid_grant") fail("expired");
    // A provider or client configuration failure does not invalidate this user's grant.
    fail("offline");
  }
  const result = await parse(response, true);
  if (!text(result.access_token, 8192) || !/^Bearer$/i.test(result.token_type) ||
      !Number.isInteger(result.expires_in) || result.expires_in < 90) fail("incomplete");
  if ((!previous || result.scope !== undefined) && text(result.scope, 4096) !== scope) fail("denied");
  const now = Date.now();
  const access = { token: result.access_token, until: now + Math.min(result.expires_in - 60, 3300) * 1000 };
  if (!renewable) return access;
  const refresh = result.refresh_token === undefined ? previous?.refresh : text(result.refresh_token, 8192);
  if (!refresh) fail(previous ? "incomplete" : "renewal");
  let refreshUntil = previous?.refreshUntil ?? null;
  if (result.refresh_token_expires_in !== undefined) {
    const seconds = result.refresh_token_expires_in;
    if (!Number.isSafeInteger(seconds) || seconds < 1 || !Number.isSafeInteger(now + seconds * 1000)) fail("incomplete");
    refreshUntil = now + seconds * 1000;
  }
  return { ...access, refresh, refreshUntil };
}

export function exchange(fetcher, config, code, verifier, renewable = false) {
  return tokens(fetcher, config, {
    code, code_verifier: verifier, redirect_uri: redirect, grant_type: "authorization_code",
  }, renewable);
}

export function renew(fetcher, config, previous) {
  return tokens(fetcher, config, { grant_type: "refresh_token", refresh_token: previous.refresh }, true, previous);
}

// Fixed resources for discovery and list reads. Single-review routes are defined below.
async function get(fetcher, token, resource, account, location, page) {
  let u;
  if (resource === "accounts") {
    u = new URL(accountURL);
    u.searchParams.set("pageSize", "20");
    u.searchParams.set("fields", "accounts(name,accountName),nextPageToken");
  } else if (resource === "locations" && accountRef.test(account)) {
    u = new URL(directory + account + "/locations");
    u.searchParams.set("readMask", "name,title,storefrontAddress");
    u.searchParams.set("pageSize", "100");
  } else if (resource === "reviews" && accountRef.test(account) && locationRef.test(location)) {
    u = new URL(reviews + account + "/" + location + "/reviews");
    u.searchParams.set("pageSize", page ? "50" : "5");
    if (page?.after) u.searchParams.set("pageToken", page.after);
    u.searchParams.set("orderBy", "updateTime desc");
    u.searchParams.set("fields", "reviews(name,reviewId,starRating,comment,createTime,updateTime,reviewReply(comment,updateTime,reviewReplyState)),totalReviewCount,averageRating,nextPageToken");
  } else fail("location");
  const response = await fetcher(u.href, {
    method: "GET", headers: { authorization: "Bearer " + token, accept: "application/json" },
    signal: AbortSignal.timeout(8000), redirect: "error", cache: "no-store",
  });
  return parse(response);
}

const normalized = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, " ").trim();

// Only return a unique matching establishment. Never display unrelated places.
function candidate(account, item, pinned) {
  const a = item?.storefrontAddress, title = text(item?.title, 250);
  if (typeof item?.name !== "string" || !locationRef.test(item.name) || !object(a) || !Array.isArray(a.addressLines)) return;
  const street = a.addressLines.map(x => text(x, 200)).join(", ");
  if (pinned && item.name !== "locations/" + pinned) return;
  if (!/\bunion\b/.test(normalized(title)) || a.regionCode !== "BE" ||
      a.postalCode !== "1400" || normalized(text(a.locality, 100)) !== "nivelles" ||
      !/\bgrand ?place\b/.test(normalized(street))) return;
  return { account, location: item.name, title, address: street + ", 1400 Nivelles, Belgique" };
}

export async function listAccounts(fetcher, token) {
  const list = await get(fetcher, token, "accounts");
  if (list.nextPageToken || (list.accounts !== undefined && !Array.isArray(list.accounts))) fail("incomplete");
  const accounts = list.accounts || [];
  if (!accounts.length) fail("no_access");
  if (accounts.length > 20 || !accounts.every(x => typeof x?.name === "string" && accountRef.test(x.name))) fail("incomplete");
  const choices = accounts.map(x => ({ account: x.name, title: text(x.accountName, 160) }));
  if (choices.length > 1 && (choices.some(c => !c.title) ||
      new Set(choices.map(c => normalized(c.title))).size !== choices.length)) fail("ambiguous");
  return choices;
}

// Inspect just one account, even if a manager has access to multiple companies.
export async function findPlace(fetcher, token, account, pinned = "") {
  const data = await get(fetcher, token, "locations", account);
  if (data.nextPageToken || (data.locations !== undefined && !Array.isArray(data.locations))) fail("incomplete");
  const found = new Map();
  for (const item of data.locations || []) {
    const match = candidate(account, item, pinned);
    if (match) found.set(match.location, match);
  }
  if (found.size !== 1) fail(found.size ? "ambiguous" : "location");
  return [...found.values()][0];
}

function reviewRow(r, prefix) {
  if (!object(r)) fail("incomplete");
  if (r.reviewId !== undefined && (!text(r.reviewId, 512) || r.reviewId.includes("/"))) fail("incomplete");
  if (r.name !== undefined && (typeof r.name !== "string" || !r.name.startsWith(prefix) ||
      !text(r.name.slice(prefix.length), 512) || r.name.slice(prefix.length).includes("/") ||
      (r.reviewId && r.name !== prefix + r.reviewId))) fail("location");
  const rating = Object.hasOwn(stars, r.starRating) ? stars[r.starRating] : null;
  const at = date(r.createTime), updated = date(r.updateTime);
  const body = text(r.comment, 12000);
  const complete = !!(rating && at && updated && (r.name || r.reviewId)) &&
    (r.comment === undefined || (typeof r.comment === "string" && r.comment.length <= 12000));
  const reply = r.reviewReply;
  let state = complete && !Object.hasOwn(r, "reviewReply") ? "none" : "unknown";
  const answer = text(reply?.comment, 12000), replied = date(reply?.updateTime);
  if (object(reply)) {
    if (reply.reviewReplyState === "APPROVED" && answer && replied && complete) state = "published";
    else if (reply.reviewReplyState === "PENDING") state = "pending";
    else if (reply.reviewReplyState === "REJECTED") state = "rejected";
  }
  return { rating, at, updated, body, state, answer, replied, incomplete: !complete };
}

export async function readReviews(fetcher, token, place, page = null) {
  const { account, location } = place;
  const data = await get(fetcher, token, "reviews", account, location, page);
  const rows = data.reviews ?? [];
  const total = data.totalReviewCount;
  if (!Array.isArray(rows) || rows.length > (page ? 50 : 5) || data.reviews === null ||
      (total !== undefined && (!Number.isSafeInteger(total) || total < rows.length)) ||
      (!rows.length && (total !== 0 || data.nextPageToken))) fail("incomplete");
  const prefix = account + "/" + location + "/reviews/";
  const seen = new Set();
  const items = rows.map(r => {
    const item = reviewRow(r, prefix);
    const id = r.reviewId || r.name?.slice(prefix.length);
    if (id && seen.has(id)) fail("incomplete");
    if (id) seen.add(id);
    return item;
  });
  // Legacy clients retain a single five-item preview. History is an explicit, paginated operation.
  if (page) {
    const next = data.nextPageToken ?? "";
    if (typeof next !== "string" || next.length > 4096 ||
        (next && (next === page.after || !next.trim())) || (page.after && !rows.length)) fail("incomplete");
    const average = data.averageRating;
    return {
      items, ids: rows.map(r => r.reviewId || r.name?.slice(prefix.length) || null),
      partial: items.some(x => x.incomplete), total: total ?? null,
      average: Number.isFinite(average) && average >= 1 && average <= 5 ? average : null,
      next, readAt: new Date().toISOString(),
    };
  }
  const partial = items.some(x => x.incomplete) ||
    (rows.length < 5 && (total > rows.length || !!data.nextPageToken));
  if (partial) for (const item of items) if (item.state === "none") item.state = "unknown";
  return { items, partial, readAt: new Date().toISOString() };
}

// Google sends an opaque v4 review ID. Accept a single URL-safe path segment only.
export const safeReview = value => typeof value === "string" && value.length <= 512 &&
  /^[A-Za-z0-9_-]+={0,2}$/.test(value);
function resource(place, id) {
  if (!accountRef.test(place.account) || !locationRef.test(place.location) || !safeReview(id)) fail("invalid");
  return reviews + place.account + "/" + place.location + "/reviews/" + encodeURIComponent(id);
}
export async function readOne(fetcher, token, place, id) {
  const url = new URL(resource(place, id));
  url.searchParams.set("fields","name,reviewId,starRating,comment,createTime,updateTime,reviewReply(comment,updateTime,reviewReplyState)");
  const response = await fetcher(url.href, {
    method:"GET", headers:{authorization:"Bearer " + token, accept:"application/json"},
    signal:AbortSignal.timeout(7000), redirect:"error", cache:"no-store",
  });
  // Failure on an individual review must not delete the confirmed association.
  if (response.status === 404) fail("stale");
  if (response.status === 403) fail("reply_denied");
  const data = await parse(response);
  const prefix = place.account + "/" + place.location + "/reviews/";
  if ((data.name !== undefined && data.name !== prefix + id) ||
      (data.reviewId !== undefined && data.reviewId !== id) ||
      (!data.name && !data.reviewId)) fail("stale");
  return reviewRow(data,prefix);
}

// This is the only Google write. The caller has consumed a single revision claim.
// No automatic retries, including on 401, 429, network errors or ambiguous responses.
export async function sendReply(fetcher, token, place, id, comment) {
  const response = await fetcher(resource(place,id) + "/reply", {
    method:"PUT", headers:{authorization:"Bearer " + token, "content-type":"application/json"},
    signal:AbortSignal.timeout(9000), redirect:"error", cache:"no-store",
    body:JSON.stringify({ comment }),
  });
  if (response.status === 429) fail("reply_quota");
  if ([401,403].includes(response.status)) fail("reply_denied");
  if ([400,404].includes(response.status)) fail("reply_refused");
  const result = await parse(response);
  if (typeof result.comment !== "string" || result.comment.trim() !== comment) fail("uncertain");
  return result.reviewReplyState;
}
