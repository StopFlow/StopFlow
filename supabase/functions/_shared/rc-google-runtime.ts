import postgres from "npm:postgres@3.4.7";
import { project } from "./rc-google.mjs";
import { configured } from "./rc-google-session.mjs";
import { store } from "./rc-google-store.mjs";

const env = (key: string) => Deno.env.get(key)?.trim() ?? "";
const url = env("SUPABASE_URL").replace(/\/$/, "");
// Only this pilot has opted in. A server setting (including "0") takes precedence.
// No client ID, secret, token, or service key is part of the deployment settings.
const pilotTrials = new Map([
  ["https://mmrdpyhoawwoplbzqwag.supabase.co", "1023816634048"],
]);
const trial = Deno.env.get("STOPFLOW_GOOGLE_TRIAL")?.trim() ?? pilotTrials.get(url);
let db: ReturnType<typeof store> | undefined;
export const runtime = {
  project: url,
  enabled: url === project && trial === "1023816634048",
  client: env("STOPFLOW_GOOGLE_CLIENT_ID"),
  secret: env("STOPFLOW_GOOGLE_CLIENT_SECRET"),
  pinned: env("STOPFLOW_GOOGLE_LOCATION_ID"),
  apiKey: JSON.parse(env("SUPABASE_PUBLISHABLE_KEYS") || "{}").default || env("SUPABASE_ANON_KEY"),
  fetcher: fetch,
  db() {
    const database = env("SUPABASE_DB_URL");
    if (url !== project || !database) throw Error("target");
    return db ??= store(postgres(database, {
      prepare: false, max: 1, idle_timeout: 5, connect_timeout: 5, max_lifetime: 60, onnotice: () => {},
    }));
  },
};

// Emit a fixed diagnostic at startup, without inspecting any request or contacting Google.
const ready = configured(runtime) && runtime.apiKey && env("SUPABASE_DB_URL");
console.info(ready ? "STOPFLOW_GOOGLE_CONFIG_PRESENT" : "STOPFLOW_GOOGLE_CONFIG_INACTIVE");
