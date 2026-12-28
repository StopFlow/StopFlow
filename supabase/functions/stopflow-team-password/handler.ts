// Password changes for approved staff on the pilot. Never echo user input or provider errors.
export const origin = "https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app";
export const project = "https://mmrdpyhoawwoplbzqwag.supabase.co";
export const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export type Identity = { actor: string; session: string };
export type Change = { profileId: string; version: number } & (
  | { action: "check" }
  | { action: "reset"; revision: string; password: string }
);
export type Outcome =
  | { status: "ready"; revision: string }
  | { status: "updated" | "reauth" | "denied" | "stale" | "invalid" | "busy" | "unknown" };
export type Access = { fresh: boolean; revision: string };
export type Deps = {
  authenticate: (jwt: string) => Promise<Identity | null>;
  withAccount: (
    who: Identity,
    input: Pick<Change, "profileId" | "version">,
    use: (access: Access) => Promise<Outcome>,
  ) => Promise<Outcome>;
  update: (id: string, password: string) => Promise<Outcome>;
};

const cors = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const status = {
  denied: 403, invalid: 422, stale: 409, busy: 409, unknown: 502,
  ready: 200, reauth: 200, updated: 200,
};
function reply(outcome: Outcome) {
  return Response.json(outcome, { status: status[outcome.status], headers: cors });
}

async function parse(req: Request): Promise<Change | null> {
  if (!/^application\/json(?:;|$)/i.test(req.headers.get("content-type") || "") ||
      Number(req.headers.get("content-length")) > 2048 || !req.body) return null;
  const reader = req.body.getReader();
  const bytes = new Uint8Array(2048);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.length > bytes.length - length) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, length);
    length += value.length;
  }
  const input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)));
  if (!input || typeof input.profileId !== "string" || !uuid.test(input.profileId) ||
      !Number.isSafeInteger(input.version) || input.version < 1) return null;
  if (input.action === "check" && Object.keys(input).length === 3) return input;
  const password = input.password;
  if (input.action !== "reset" || Object.keys(input).length !== 5 ||
      typeof input.revision !== "string" || !/^[0-9]{1,20}$/.test(input.revision) ||
      typeof password !== "string" || [...password].length < 12 ||
      password.trim() !== password || /[\u0000-\u001f\u007f\p{Cs}]/u.test(password) ||
      new TextEncoder().encode(password).length > 72) return null;
  return input;
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.headers.get("origin") !== origin) return new Response(null, { status: 403 });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return new Response(null, { status: 405, headers: cors });
  const jwt = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(req.headers.get("authorization") || "")?.[1];
  if (!jwt) return reply({ status: "denied" });
  const input = await parse(req).catch(() => null);
  if (!input) return reply({ status: "invalid" });
  try {
    const who = await deps.authenticate(jwt);
    if (!who || !uuid.test(who.actor) || !uuid.test(who.session) || who.actor === input.profileId) {
      return reply({ status: "denied" });
    }
    const { profileId, version } = input;
    const outcome = await deps.withAccount(who, { profileId, version }, async (access) => {
      if (!access.fresh) return { status: "reauth" };
      if (input.action === "check") return { status: "ready", revision: access.revision };
      if (access.revision !== input.revision) return { status: "stale" };
      return await deps.update(profileId, input.password);
    });
    return reply(outcome);
  } catch {
    // A lost response after Auth accepted the change is not proof of failure. Never retry.
    return reply({ status: "unknown" });
  }
}
