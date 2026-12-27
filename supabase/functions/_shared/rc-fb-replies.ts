import { type Brief, brief, reserve } from "./rc-fb-draft.ts";
// Public comment replies only. A preview is not an approval and an approval is not a POST.
import {
  type DB,
  hash,
  type Identity,
  pageLabel,
  seal,
  unseal,
} from "./rc-fb-store.ts";
import {
  type Candidate,
  currentCandidate,
  currentReview,
  FbError,
  type FeedItem,
  postReply,
} from "./rc-fb-graph.ts";

type Link = {
  link_id: string;
  page_id: string;
  sealed: string;
  replies: boolean;
};
type Context = { sql: DB; who: Identity; link: Link; secret: string };
type Ref = {
  page: string;
  target: string;
  cid: string;
  pid: string;
  digest: string;
  can: boolean;
  until: number;
  kind?: "review" | "comment";
  brief?: Brief;
  bodyHash?: string;
  reviewed?: number;
};
const owner = ({ who, link }: Context) =>
  [who.actor, who.session, link.link_id, link.page_id].join(":");
const fingerprint = (t: Candidate) =>
  hash(JSON.stringify([t.cid, t.pid, t.at, t.body, t.post]));
const targetId = (page: string, cid: string) =>
  hash("facebook-comment:" + page + ":" + cid);
const reviewKey = (page: string, story: string) =>
  hash("facebook-review:" + page + ":story:" + story);
const reviewDigest = (row: FeedItem) =>
  hash(JSON.stringify([row.story, row.at, row.body, row.opinion, row.rating]));
export const replyActions = [
  "resume_view",
  "draft_claim",
  "reply_manual",
  "reply_review",
  "reply_publish",
  "reply_done",
  "reply_reopen",
];
export const configOk = (id?: string) => !!id && /^[0-9]{6,24}$/.test(id);

// Read the last successful window without calling Meta. Changes of state are reflected immediately.
export async function overview(sql: DB, actor: string) {
  const [s] = await sql`select checked_at,reviews,comments,incomplete,
    (select count(*)::int from private.rc_fb_replies r where r.target=any(o.targets) and state='handled') as ignored,
    (select count(*)::int from private.rc_fb_replies r where r.target=any(o.targets) and state in ('published','manual')) as done,
    (select count(*)::int from private.rc_fb_replies r where r.target=any(o.targets) and state in ('sending','unknown')) as uncertain
    from private.rc_fb_overview o where o.actor=${actor}`;
  if (!s) return null;
  const total = (s.reviews || 0) + (s.comments || 0);
  return { ...s, open: Math.max(0, total - s.ignored - s.done - s.uncertain) };
}

type Window = {
  reviews: FeedItem[] | null;
  comments: FeedItem[] | null;
  incomplete: boolean;
  problems: (string | null)[];
};
// Keep identifiers and comment targets server-side. References are bound to this session and link.
export async function prepareWindow(
  ctx: Context,
  feed: Window,
  checkedAt: Date,
) {
  const { sql, who, secret, link } = ctx, page = link.page_id;
  async function mapRow(row: FeedItem, kind: "review" | "comment") {
    const { candidate: t, story, clipped, ...visible } = row;
    const fallback = JSON.stringify([
      row.at,
      row.body,
      row.opinion,
      row.rating,
      row.postAt,
      row.post,
    ]);
    const key = t ? await targetId(page, t.cid) : await hash(
      "facebook-" + kind + ":" + page + ":" +
        (story ? "story:" + story : "fallback:" + fallback),
    );
    // Never meter a draft from partial or absent input. Keep the opaque
    // reference for triage even when drafting and direct replies are blocked.
    const usable = !clipped && !!(row.body.trim() || row.opinion || row.rating);
    const review = kind === "review" && !!story && usable;
    const value: Ref = {
      kind,
      brief: usable ? brief(row) : undefined,
      page,
      target: key,
      cid: t?.cid || (review ? story! : ""),
      pid: t?.pid || "",
      digest: t ? await fingerprint(t) : review ? await reviewDigest(row) : "",
      can: link.replies && (kind === "comment" ? !!t?.can : review),
      until: Date.now() + 10 * 60_000,
    };
    const ref = await seal(
      secret,
      "preview:" + owner(ctx),
      JSON.stringify(value),
    );
    return {
      key,
      visible: {
        ...visible,
        ...(!usable ? { canDraft: false, truncated: !!clipped } : {}),
        brief: value.brief,
      },
      ref,
      canReply: value.can,
    };
  }
  async function rows(list: FeedItem[] | null, kind: "review" | "comment") {
    if (!list) return null;
    const mapped = await Promise.all(list.map((row) => mapRow(row, kind)));
    return Array.from(new Map(mapped.map((x) => [x.key, x])).values());
  }
  const reviews = await rows(feed.reviews, "review"),
    comments = await rows(feed.comments, "comment");
  const targets = [...(reviews || []), ...(comments || [])].map((r) => r.key);
  const known =
    await sql`select target,state from private.rc_fb_replies where target=any(${targets}::text[])`;
  const view = (list: typeof reviews) =>
    list && list.map(({ key, visible, ref, canReply }) => ({
      ...visible,
      ref,
      canReply,
      replyState: known.find((x) => x.target === key)?.state || "open",
    }));
  // The same server timestamp used by the rate limiter orders concurrent readings.
  const snapshot =
    await sql`insert into private.rc_fb_overview as prev (actor,checked_at,targets,reviews,comments,incomplete)
    select actor,${checkedAt},${targets}::text[],${
      reviews?.length ?? null
    }::int,
    ${comments?.length ?? null}::int,${feed.incomplete} from private.rc_fb_links
    where actor=${who.actor} and link_id=${link.link_id}
      and private.rc_rights(actor) @> array['connections','reviews']::text[]
    on conflict(actor) do update set checked_at=excluded.checked_at,targets=excluded.targets,
      reviews=excluded.reviews,comments=excluded.comments,incomplete=excluded.incomplete
    where prev.checked_at<=excluded.checked_at returning 1`;
  if (!snapshot.length) {
    const [linked] =
      await sql`select 1 from private.rc_fb_links where actor=${who.actor} and link_id=${link.link_id}`;
    throw new FbError(linked ? "stale" : "denied");
  }
  return {
    reviews: view(reviews),
    comments: view(comments),
    problems: feed.problems,
    incomplete: feed.incomplete,
  };
}
async function decode(ctx: Context, kind: string, raw: unknown): Promise<Ref> {
  if (typeof raw !== "string" || raw.length < 40 || raw.length > 1600) {
    throw new FbError("invalid");
  }
  try {
    const t = JSON.parse(
      await unseal(ctx.secret, kind + ":" + owner(ctx), raw),
    );
    if (
      t.page === ctx.link.page_id && Number.isFinite(t.until) &&
      t.until > Date.now()
    ) return t;
  } catch { /* Same public error for stale and foreign references. */ }
  throw new FbError("stale");
}
function checkMessage(value: unknown) {
  if (
    typeof value !== "string" || !value.trim() || value.length > 1200 ||
    value.trim() !== value ||
    /[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value) ||
    /[\uD800-\uDFFF]/u.test(value)
  ) throw new FbError("invalid");
  return value;
}
export function validReplyInput(d: Record<string, unknown>) {
  const keys = Object.keys(d).sort().join(",");
  if (d.action === "draft_claim") {
    return keys === "action,consent,ref,requestId" && d.consent === true &&
      typeof d.requestId === "string" &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
        .test(d.requestId);
  }
  if (d.action === "reply_review") return keys === "action,message,ref";
  if (d.action === "reply_publish") {
    return keys === "action,confirm,message,ticket" && d.confirm === true;
  }
  return ["resume_view", "reply_done", "reply_manual", "reply_reopen"].includes(
    String(d.action),
  ) &&
    keys === "action,ref";
}
export async function replyAction(
  sql: DB,
  who: Identity,
  secret: string,
  fetcher: typeof fetch,
  d: Record<string, unknown>,
  serverProof = "",
) {
  const [link] = await sql<Link[]>`select l.link_id,l.sealed,l.page_id,l.replies
    from private.rc_fb_links l join private.rc_fb_config c on l.page_id=c.pinned_page
    where c.singleton and l.actor=${who.actor}
     and private.rc_rights(l.actor) @> array['connections','reviews']::text[]`;
  if (!link) throw new FbError("engagement");
  const ctx = { sql, who, secret, link };
  const publish = d.action === "reply_publish";
  const t = await decode(
    ctx,
    publish ? "approve" : "preview",
    publish ? d.ticket : d.ref,
  );
  const target = t.target;
  if (d.action === "resume_view") {
    // The existing preview binds the actor, session, Page and link. A return to
    // the tab never renews it, loads customer data or calls an external service.
    const [row] = await sql`select r.state from private.rc_fb_links l
      left join private.rc_fb_replies r on r.target=${target}
      where l.actor=${who.actor} and l.link_id=${link.link_id}
      and private.rc_rights(l.actor) @> array['connections','reviews']::text[]`;
    if (!row || t.until <= Date.now()) throw new FbError("stale");
    return { stage: "resumed", state: row.state || "open" };
  }
  if (d.action === "draft_claim") {
    if (!t.brief) throw new FbError("stale");
    return reserve(
      sql,
      who,
      link.link_id,
      String(d.requestId),
      serverProof,
      target,
      t.until,
      t.brief,
    );
  }
  if (d.action === "reply_reopen") {
    const rows =
      await sql`delete from private.rc_fb_replies where target=${target} and state in ('handled','manual') returning 1`;
    if (!rows.length) throw new FbError("busy_reply");
    return { state: "open" };
  }
  if (d.action === "reply_done" || d.action === "reply_manual") {
    const next = d.action === "reply_manual" ? "manual" : "handled";
    const rows =
      await sql`insert into private.rc_fb_replies (target,actor,state) values(${target},${who.actor},${next})
      on conflict (target) do update set state=excluded.state,actor=excluded.actor,changed_at=clock_timestamp()
      where private.rc_fb_replies.state='refused' returning 1`;
    if (!rows.length) throw new FbError("busy_reply");
    return { state: next };
  }
  if (!link.replies) throw new FbError("engagement");
  const isReview = t.kind === "review";
  if (
    !t.can || !t.cid ||
    (isReview
      ? !!t.pid || await reviewKey(t.page, t.cid) !== target
      : !t.pid || await targetId(t.page, t.cid) !== target)
  ) {
    throw new FbError("changed");
  }
  const [rights] =
    await sql`select 'publish'=any(private.rc_rights(${who.actor})) as allowed`;
  if (!rights?.allowed) throw new FbError("denied");
  const message = checkMessage(d.message);
  const digest = await hash(message);
  const verifyStory = async () => {
    const token = await unseal(
      secret,
      pageLabel(who.actor, link.page_id),
      link.sealed,
    );
    const fresh = await currentReview(fetcher, secret, token, t.page, t.cid);
    if (await reviewDigest(fresh) !== t.digest) throw new FbError("changed");
    return { cid: t.cid, can: true };
  };
  if (!publish) {
    const done =
      await sql`select 1 from private.rc_fb_replies where target=${target} and state<>'refused'`;
    if (done.length) throw new FbError("busy_reply");
    if (isReview) await verifyStory();
    const reviewed = Date.now();
    const ticket = await seal(
      secret,
      "approve:" + owner(ctx),
      JSON.stringify({
        ...t,
        bodyHash: digest,
        reviewed,
        until: Math.min(t.until, reviewed + 120_000),
      }),
    );
    return { stage: "review", ticket };
  }
  if (
    d.confirm !== true || t.bodyHash !== digest || !Number.isFinite(t.reviewed)
  ) throw new FbError("stale");
  const token = await unseal(
    secret,
    pageLabel(who.actor, link.page_id),
    link.sealed,
  );
  let live: { cid: string; can: boolean };
  if (isReview) {
    live = await verifyStory();
  } else {
    const comment = await currentCandidate(
      fetcher,
      secret,
      token,
      t.page,
      t.pid,
      t.cid,
    );
    if (!comment?.can || await fingerprint(comment) !== t.digest) {
      throw new FbError("changed");
    }
    live = comment;
  }
  // Commit before calling Meta. A crash or timeout leaves the claim in place.
  const claim =
    await sql`insert into private.rc_fb_replies as existing (target,actor,state)
    select ${target},l.actor,'sending' from private.rc_fb_links l
    join private.rc_fb_config c on c.pinned_page=l.page_id
    join auth.sessions s on s.user_id=l.actor
    where c.singleton and l.actor=${who.actor} and l.link_id=${link.link_id} and l.replies
      and s.id=${who.session} and (s.not_after is null or s.not_after>now())
      and clock_timestamp() < to_timestamp(${t.until}::double precision / 1000)
      and private.rc_rights(l.actor) @> array['connections','reviews','publish']::text[]
    on conflict(target) do update set state='sending',actor=excluded.actor,changed_at=clock_timestamp()
       where existing.state='refused' and existing.changed_at<to_timestamp(${t
      .reviewed!}::double precision/1000)
    returning 1`;
  if (!claim.length) throw new FbError("busy_reply");
  const state = await postReply(fetcher, secret, token, live, message);
  await sql`update private.rc_fb_replies set state=${state},changed_at=clock_timestamp()
    where target=${target} and state='sending' and actor=${who.actor}`;
  return { state };
}
