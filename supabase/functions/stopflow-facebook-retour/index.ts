// Facebook redirects a browser here without a Supabase JWT. Only a matching
// one-time challenge can make one pending login advance to the next step.
import { database, type DB, receive, redirect } from "../_shared/rc-fb-store.ts";
let sql: DB | undefined;
const messages = {
  ok:
    "Ferme cet onglet, puis clique sur « Vérifier le retour » dans StopFlow pour vérifier la Page avant de l’associer.",
  denied: "Autorisation annulée. Ferme cet onglet et retourne dans StopFlow.",
  invalid:
    "Cette demande a expiré ou a déjà été traitée. Retourne dans StopFlow pour vérifier la connexion.",
};
const headers = {
  "content-type": "text/plain; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
};
Deno.serve(async (r) => {
  const secret = Deno.env.get("STOPFLOW_FACEBOOK_APP_SECRET")?.trim();
  if (r.method !== "GET") return new Response(null, { status: 405, headers });
  const u = new URL(r.url);
  // Keep the authorization code out of the final address displayed in the browser.
  if (u.search === "?termine") {
    return new Response(messages.ok, { headers });
  }
  if (!secret || !/^[0-9a-f]{64}$/.test(u.searchParams.get("state") || "")) {
    return new Response(messages.invalid, { headers, status: 400 });
  }
  try {
    const result = await receive(r, sql ??= database(), secret);
    if (result === "ok") {
      return new Response(null, {
        status: 303,
        headers: { ...headers, location: redirect + "?termine" },
      });
    }
    return new Response(messages[result], { headers, status: result === "invalid" ? 400 : 200 });
  } catch {
    return new Response("Retourne dans StopFlow et réessaie la connexion.", { headers, status: 503 });
  }
});
