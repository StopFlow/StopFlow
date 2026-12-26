import postgres from "npm:postgres@3.4.7";

export const origin = "https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app";
export const project = "https://mmrdpyhoawwoplbzqwag.supabase.co";
export const redirect = project + "/functions/v1/stopflow-facebook-retour";
export type DB = ReturnType<typeof postgres>;
export type Identity = { actor: string; session: string };
export type Config = {
  app_id: string;
  config_id: string;
  expected_name: string;
  pinned_page: string | null;
};
export function database() {
  const url = Deno.env.get("SUPABASE_DB_URL");
  if (!url || Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "") !== project) throw Error("target");
  return postgres(url, {
    prepare: false,
    max: 1,
    idle_timeout: 5,
    connect_timeout: 5,
    max_lifetime: 60,
    onnotice: () => {},
  });
}

const utf = new TextEncoder();
const hex = (b: ArrayBuffer) =>
  Array.from(new Uint8Array(b), (v) => v.toString(16).padStart(2, "0")).join("");
export const hash = async (value: string) =>
  hex(await crypto.subtle.digest("SHA-256", utf.encode(value)));
export const nonce = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer);

// Never reuse Meta's secret as a raw cipher key. Bind each value to its owner and purpose.
async function keyFor(secret: string, context: string) {
  const material = await crypto.subtle.importKey("raw", utf.encode(secret), "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: utf.encode(project + "/rc-fb/v1"),
      info: utf.encode(context),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(secret: string, context: string, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const result = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await keyFor(secret, context),
    utf.encode(value),
  );
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(result)));
}
export async function unseal(secret: string, context: string, value: string) {
  const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  const result = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(0, 12) },
    await keyFor(secret, context),
    bytes.slice(12),
  );
  return new TextDecoder().decode(result);
}
export const codeLabel = (challenge: string) => "code:" + challenge;
export const pageLabel = (actor: string, id: string) => "page:" + actor + ":" + id;

// Only an active admin on the same live StopFlow session may complete a flow.
export async function authorized(sql: DB, { actor, session }: Identity) {
  const rows = await sql`select 1 from auth.sessions s
    where s.id=${session}::uuid and s.user_id=${actor}::uuid
    and (s.not_after is null or s.not_after>now())
    and 'connections'=any(private.rc_rights(s.user_id))`;
  return rows.length === 1;
}

// OAuth callback. Never issue a Graph request, disclose the Page or create a connection here.
export async function receive(request: Request, sql: DB, secret: string) {
  const url = new URL(request.url);
  const p = url.searchParams, state = p.get("state") ?? "", code = p.get("code") ?? "";
  const denied = p.has("error") || p.has("error_reason");
  if (
    !secret || request.method !== "GET" || !/^[a-f0-9]{64}$/.test(state) ||
    p.getAll("state").length !== 1 || p.has("access_token") ||
    (denied ? p.has("code") : p.getAll("code").length !== 1 || !/^[!-~]{1,4096}$/.test(code))
  ) return "invalid";
  const challenge = await hash(state);
  const sealed = denied ? null : await seal(secret, codeLabel(challenge), code);
  const updated = await sql`update private.rc_fb_pending p
    set stage=${denied ? "denied" : "returned"}, sealed=${sealed}
    where p.challenge=${challenge} and p.stage='waiting' and p.expires_at>now()
    and 'connections'=any(private.rc_rights(p.actor))
    and exists (select 1 from auth.sessions s where s.id=p.session_id and s.user_id=p.actor
        and (s.not_after is null or s.not_after>now())) returning 1`;
  return !updated.length ? "invalid" : denied ? "denied" : "ok";
}
