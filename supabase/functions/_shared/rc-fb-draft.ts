// Derive a small restaurant-specific brief locally. Never give the model the original
// text, customer/page identifiers, custom instructions, draft, or any freeform fields.
import { type DB, type Identity } from "./rc-fb-store.ts";
import { FbError, type FeedItem } from "./rc-fb-graph.ts";

const topics: [string, RegExp][] = [
  [
    "accueil",
    /\b(accueil\w*|accue[i]?ll\w*|patron\w*|politesse|aimab\w*|desagreable\w*|impoli\w*|sourian\w*)\b/,
  ],
  ["chocolat chaud", /\bchocolat[s]? chaud/],
  ["vin chaud", /\bvins? chauds?\b/],
  [
    "température des boissons",
    /(?:chaude? .{0,55}froid|boisson.{0,30}(?:froid|tiede)|cafe.{0,18}(?:froid|tiede)|chocolat chaud.{0,100}(?:froid|tiede))/,
  ],
  [
    "attente",
    /\b(attend\w*|attent[e]s?|lent\w*|longtemps|retard\w*|duree|deux heures)\b/,
  ],
  [
    "service en salle",
    /\b(service|serveur\w*|serveuse\w*|personnel|equipe|salle|staff)\b/,
  ],
  [
    "portion",
    /\b(portion\w*|quantite\w*|grammes?|copieux|copieuse|remplie|assiette vide)\b/,
  ],
  ["prix", /\b(prix|cher\w*|tarif\w*|euros?|addition|budget)\b|€/],
  ["lunch", /\b(lunch\w*|plat du jour|menu du jour|menu de la semaine)\b/],
  ["tarte al djote", /\bd.?jot\w*/],
  ["cuisson", /\b(cuisson|cru|crue|brule\w*|saignan\w*|trop cuit\w*)\b/],
  [
    "température des plats",
    /(?:assiette|repas|plat|frites?|viande|steak).{0,28}(?:froid|tiede)/,
  ],
  ["viande", /\b(steak\w*|cote a l os|viande\w*|entrecote\w*)\b/],
  [
    "réservation",
    /\b(reserv\w*|disponibilite\w*|une table|couverts?|places?)\b/,
  ],
  ["horaires", /\b(ouvert\w*|horaire\w*|ferme[sz]?)\b/],
  ["régime ou allergie", /\b(allerg\w*|gluten|vegan\w*|lactose)\b/],
  ["cadre", /\b(ambiance|bruit\w*|cadre|decoration|terrasse)\b/],
  ["propreté", /\b(sale[s]?|proprete|propre|hygiene)\b/],
  ["boissons", /\b(biere\w*|verres?|vins?|aperos?|boisson\w*|cafe)\b/],
  ["repas", /\b(repas|plat[s]?|cuisine|mange\w*|nourriture|delicieu\w*)\b/],
];
const norm = (v: string) =>
  v.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(
    /[^a-z0-9?€]+/g,
    " ",
  ).trim();
export function brief(row: FeedItem) {
  const s = norm(row.body);
  const tags = topics.filter(([, test]) => test.test(s)).map(([k]) => k).slice(
    0,
    4,
  );
  const negative =
    /\b(mal|mauvais\w*|desagreable\w*|decu\w*|decept\w*|mediocre|dommage|deplorable|lamentable|catastroph\w*|horrible|immangeable|froid\w*|tiede\w*|nul\w*|trop (?:cher|long|cuit)|deconseille|jamais plus|plus jamais|pas (?:bon\w*|assez|terrible|aimable|du tout|satisf\w*|top)|ne recommande pas|aucun service|attendu|brule\w*|impoli\w*|honte\w*|inadmissible|douteu\w*)\b/
      .test(s) || /👎|😡|🤮/.test(row.body);
  const positive =
    /\b(excellent\w*|exquis\w*|bon\w*|delicieu\w*|super\w*|top|parfait\w*|genial\w*|adore\w*|regal\w*|sympa\w*|merci|bravo|recommande|impeccable)\b/
      .test(s) || /👍|❤️|😍/.test(row.body);
  const question = s.includes("?") ||
    /^(est ce|comment|pouvez|quel\w*|avez vous|y a t il|peut on|serait il|quand)\b/
      .test(s);
  // The review's actual wording takes precedence over a contradictory recommendation.
  const tone = negative
    ? (positive && /\b(mais|cependant|par contre|pourtant)\b/.test(s) &&
        !/\b(ne recommande pas|pas bon|pas du tout)\b/.test(s)
      ? "mitigé"
      : "déçu")
    : question
    ? "question"
    : positive
    ? "satisfait"
    : row.opinion === "negative" || (row.rating && row.rating <= 2)
    ? "déçu"
    : row.opinion === "positive" || (row.rating && row.rating >= 4)
    ? "satisfait"
    : "neutre";
  return { tone, tags };
}
export type Brief = ReturnType<typeof brief>;
export async function budget(sql: DB) {
  const [b] =
    await sql`select count(*)::int as cents from private.rc_fb_ai_slots
 where period=date_trunc('month',now() at time zone 'Europe/Brussels')::date`;
  return { cents: b.cents };
}

export async function reserve(
  sql: DB,
  who: Identity,
  linkId: string,
  requestId: string,
  serverProof: string,
  target: string,
  until: number,
  context: Brief,
) {
  // This route can be called only by the pilot server on behalf of a signed-in admin.
  if (!/^[A-Za-z0-9_-]{64}$/.test(serverProof)) throw new FbError("denied");
  return await sql.begin(async (t) => {
    const [checked] =
      await t`select 1 from private.pilot_ai_budget where id and server_token_hash=sha256(convert_to(${serverProof}::text,'UTF8'))`;
    if (!checked) throw new FbError("denied");
    const [cfg] =
      await t`select cap_cents,warn,instructions,date_trunc('month',now() at time zone 'Europe/Brussels')::date::text as period from private.rc_config where singleton for update`;
    if (!cfg?.cap_cents) throw new FbError("ai_limit");
    const [used] =
      await t`select count(*)::int as n from private.rc_fb_ai_slots where period=${cfg.period}::date`;
    if (used.n >= cfg.cap_cents) throw new FbError("ai_limit");
    const inserted =
      await t`insert into private.rc_fb_ai_slots(request_id,actor,period)
  select ${requestId}::uuid,l.actor,${cfg.period}::date from private.rc_fb_links l
    join auth.sessions s on s.user_id=l.actor
    where l.actor=${who.actor} and l.link_id=${linkId} and s.id=${who.session}
    and (s.not_after is null or s.not_after>now()) and clock_timestamp() < to_timestamp(${until}::double precision/1000)
    and private.rc_rights(l.actor) @> array['connections','reviews']::text[]
    and not exists(select 1 from private.rc_fb_replies r where r.target=${target} and state<>'refused')
    on conflict do nothing returning 1`;
    if (!inserted.length) throw new FbError("ai_used");
    const rules = norm(String(cfg.instructions));
    return {
      stage: "reserved",
      context,
      formal: !/\b(tutoyer|tutoiement)\b/.test(rules) ||
        /\b(vouvoyer|vouvoiement|ne pas tutoyer)\b/.test(rules),
      sign: !/\b(sans signature|ne pas signer)\b/.test(rules),
      warning: (used.n + 1) * 100 >= cfg.warn * cfg.cap_cents,
    };
  });
}
