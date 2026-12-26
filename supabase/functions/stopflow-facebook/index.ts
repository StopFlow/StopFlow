import { database, type DB } from "../_shared/rc-fb-store.ts";
import { handle } from "./handler.ts";
let sql: DB | undefined;
const deps = {
  db: () => sql ??= database(),
  apiKey:
    JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}").default ||
    Deno.env.get("SUPABASE_ANON_KEY") || "",
  secret: Deno.env.get("STOPFLOW_FACEBOOK_APP_SECRET")?.trim() || "",
  fetcher: fetch,
  // The account remains read-only until a fresh Meta grant and explicit Page confirmation.
  replyConfig: Deno.env.get("STOPFLOW_FACEBOOK_PUBLIC_REPLIES") === "disabled"
    ? undefined
    : Deno.env.get("STOPFLOW_FACEBOOK_REPLY_CONFIG_ID")?.trim() || "current",
};
Deno.serve((request) => handle(request, deps));
