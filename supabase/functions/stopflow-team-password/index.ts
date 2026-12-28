import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import postgres from "npm:postgres@3.4.7";
import { type Deps, handle, type Outcome, project } from "./handler.ts";

const env = (key: string) => Deno.env.get(key) || "";
let sql: ReturnType<typeof postgres> | undefined;
function database() {
  const url = env("SUPABASE_DB_URL");
  if (!url) throw Error("database");
  return sql ??= postgres(url, {
    prepare: false, max: 2, connect_timeout: 5, idle_timeout: 10, max_lifetime: 60,
    onnotice: () => {},
  });
}
function auth() {
  if (env("SUPABASE_URL").replace(/\/$/, "") !== project) throw Error("project");
  const key = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default ||
    env("SUPABASE_SERVICE_ROLE_KEY");
  if (!key) throw Error("configuration");
  return createClient(project, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (url, init) => fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(9000) }),
    },
  }).auth;
}

const deps: Deps = {
  async authenticate(jwt) {
    // Supabase Auth validates this exact token before any session claim is used.
    const { data, error } = await auth().getUser(jwt);
    if (error || !data.user || data.user.is_anonymous) return null;
    const encoded = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")));
    if (claims.sub !== data.user.id || claims.role !== "authenticated" ||
        typeof claims.session_id !== "string" || claims.client_id) return null;
    return { actor: data.user.id, session: claims.session_id };
  },
  async withAccount(who, input, use) {
    try {
      return await database().begin(async (tx): Promise<Outcome> => {
        // Serialize two attempts on the same team record. Never lock auth.users
        // across the Auth request, and never write passwords to PostgreSQL ourselves.
        const [access] = await tx`
          select (s.created_at >= now() - interval '15 minutes' and exists (
                    select 1 from auth.mfa_amr_claims a
                    where a.session_id = s.id and a.authentication_method = 'password'
                  )) as fresh,
                 (extract(epoch from u.updated_at) * 1000000)::bigint::text as revision
          from private.pilot_owner_config c
          join public.profiles o on o.id = c.owner_id
          join auth.sessions s on s.user_id = o.id and s.id = ${who.session}::uuid
          join public.pilot_registration_requests r on r.profile_id = ${input.profileId}::uuid
          join public.profiles p on p.id = r.profile_id
          join auth.users u on u.id = p.id
          where c.singleton and c.activation_complete and o.id = ${who.actor}::uuid
            and o.role = 'admin' and private.pilot_account_active(o.id)
            and s.oauth_client_id is null and (s.not_after is null or s.not_after > now())
            and (s.aal = 'aal2' or not exists (
              select 1 from auth.mfa_factors f where f.user_id = o.id and f.status = 'verified'
            ))
            and p.id <> o.id and p.role in ('employe','responsable')
            and r.status = 'approved' and r.version = ${input.version}
            and private.pilot_account_active(p.id) and u.email_confirmed_at is not null
            and lower(p.email) = lower(u.email) and u.updated_at is not null
            and u.deleted_at is null and not u.is_sso_user and not u.is_anonymous
            and (u.banned_until is null or u.banned_until <= now())
          for update of r nowait for share of c,o,p nowait
        `;
        if (!access) return { status: "denied" };
        return await use({ fresh: access.fresh === true, revision: access.revision });
      });
    } catch (e) {
      if ((e as { code?: string })?.code === "55P03") return { status: "busy" };
      throw e;
    }
  },
  async update(id, password) {
    // Auth is the sole writer. Never pass on caller-supplied fields, metadata or errors.
    const { data, error } = await auth().admin.updateUserById(id, { password });
    if (error && (error.status === 422 || error.code === "weak_password" || error.code === "same_password")) {
      return { status: "invalid" };
    }
    return { status: !error && data.user?.id === id ? "updated" : "unknown" };
  },
};

Deno.serve((req) => handle(req, deps));
