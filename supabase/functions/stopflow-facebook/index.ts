import { database, type DB } from "../_shared/rc-fb-store.ts";
import { handle } from "./handler.ts";
let sql: DB | undefined;
const deps = {
  db: () => sql ??= database(),
  apiKey: JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}").default ||
    Deno.env.get("SUPABASE_ANON_KEY") || "",
  secret: Deno.env.get("STOPFLOW_FACEBOOK_APP_SECRET")?.trim() || "",
  fetcher: fetch,
};
Deno.serve((request) => handle(request, deps));
