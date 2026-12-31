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
// Only return fixed descriptions. In particular a cold drink and a drink the
// guest disliked are different facts, even if they occur in the same sentence.
function observations(s: string) {
  const issues: string[] = [], praise: string[] = [], context: string[] = [];
  if (
    /\b(mal (?:recu|accueilli)\w*|aucune amabilite (?:a l |a |pour l )?accueil|accueil (?:n |est |etait |tres |vraiment )*(?:peu aimable|pas aimable|froid|decevant|desagreable|lamentable|a revoir|mauvais)|(?:mauvais|pietre|sale|triste) accueil|patron\w* (?:tres )?(?:desagreable|impoli\w*))\b/
      .test(s)
  ) {
    issues.push("accueil peu aimable");
  } else if (
    /\b((?:bon|bel|excellent|super|chaleureux) accueil|bien (?:accueilli|recu)\w*|accueil (?:est |etait |vraiment |tres )*(?:chaleureux|parfait|agreable|sympa\w*))\b/
      .test(s)
  ) {
    praise.push("accueil chaleureux");
  }
  if (
    /\b(chocolats? chauds?|vins? chauds?) (?:est |etait |vraiment |tres |toujours )*(?:excellent\w*|delicieu\w*|bon\w*|parfait\w*)\b/
      .test(s)
  ) {
    if (
      /\bchocolats? chauds? (?:est |etait |vraiment |tres |toujours )*(?:excellent\w*|delicieu\w*|bon\w*|parfait\w*)\b/
        .test(s)
    ) praise.push("chocolat chaud apprécié");
    if (
      /\bvins? chauds? (?:est |etait |vraiment |tres |toujours )*(?:excellent\w*|delicieu\w*|bon\w*|parfait\w*)\b/
        .test(s)
    ) praise.push("vin chaud apprécié");
  }
  if (/\bcafe (?:servi |arrive |etait |est |tout )*froid\b/.test(s)) {
    issues.push("café servi froid");
  }
  const drinks = s.split(
    /\b(?=(?:chocolats? chauds?|vins? chauds?|cafes?|thes?|frites?|plats?|repas|viandes?|accueil|service|terrasse)\b)/,
  );
  for (const phrase of drinks) {
    const cold = /\b(?:froids?|froides?)\b/.test(phrase) &&
      !/\b(?:pas|jamais|rien de) (?:trop |du tout )?froid/.test(phrase);
    const lukewarm = /\btiedes?\b/.test(phrase) && !/\bpas tiede/.test(phrase);
    if (/^chocolats? chauds?\b/.test(phrase)) {
      if (
        cold && /\btasse (?:est |etait |bien |tres )*chaude\b/.test(phrase) &&
        /\b(?:reste|contenu|chocolat(?: chaud)?|boisson) (?:est |etait |tout )*froide?\b/
          .test(
            phrase,
          )
      ) issues.push("tasse chaude, chocolat froid");
      else if (
        /^chocolats? chauds? (?:servis? |qui |est |etaient |etait |sont |arrive\w* |tout |deja |trop |presque )*(?:froids?|tiedes?)\b/
          .test(phrase)
      ) {
        if (cold) issues.push("chocolat servi froid");
        else if (lukewarm) issues.push("chocolat servi tiède");
      }
    }
    if (/^vins? chauds?\b/.test(phrase)) {
      if (
        /^vins? chauds? (?:servis? |arrives? |est |etait |sont |etaient |tout |trop )*(?:froids?|tiedes?)\b/
          .test(phrase)
      ) issues.push("vin chaud pas assez chaud");
      else if (
        /^vins? chauds? (?:est |etait |vraiment |ne |n |m |a )*(?:pas terrible|decevant\w*|pas plu|mauvais|pas bon)\b/
          .test(phrase)
      ) issues.push("vin chaud peu apprécié");
    }
    if (
      /^(plats?|repas|frites?|viandes?) (?:servi\w* |qui |est |sont |etai\w* |arrive\w* |trop |deja )*(?:froid\w*|tiedes?)\b/
        .test(phrase)
    ) issues.push("plat pas assez chaud");
  }
  if (
    /\b(attente (?:est |etait |tres |bien |beaucoup )*(?:trop longue|longue|interminable|excessive)|(?:longue|interminable) attente|(?:[4-9][0-9]|[1-9]\d\d) (?:min|minutes) d attente|[1-9] h(?: [0-5]\d)? d attente|attendu (?:tres |trop |plus d |plus de )?(?:longtemps|(?:une|deux|trois|[1-9]) heures?)|(?:deux|2|une|1) heures? (?:d attente|pour (?:manger|etre servi\w*))|service (?:etait |est |beaucoup |bien |tres |trop )*lent)\b/
      .test(s)
  ) issues.push("longue attente à table");
  if (
    /\b(verre\w*|apero\w*)\b.{0,82}\b(?:fin du repas|non debarrasse\w*)\b/.test(
      s,
    ) && /\b(vide\w*|debarrasse\w*)\b/.test(s)
  ) issues.push("verres vides restés sur la table");
  else if (
    /\b(aucun (?:serveur|serveuse|membre du personnel)\b.{0,30}\boccupe\w* de nous|mauvais service|service (?:est |etait |tres |plus que )*(?:douteux|decevant|deplorable|mediocre|a revoir|mauvais|catastrophique))\b/
      .test(s)
  ) issues.push("service décevant");
  if (
    /\b((?:trop|tres|vraiment) petites? portions?|portions? (?:est |etait |sont |etaient |trop |vraiment |tres )*(?:petite\w*|chiche\w*|insuffisante\w*)|assiette a moitie remplie|pas assez (?:copieux|copieuse))\b/
      .test(s)
  ) issues.push("portion jugée trop petite");
  if (
    /\b(trop cher\w*|prix (?:est |etait |vraiment |beaucoup |trop |tres )*eleve\w*|cher (?:paye|pour))\b/
      .test(s)
  ) {
    issues.push("prix jugé élevé");
  }
  if (/\bd.?jot\w*\b.{0,25}\bpas (?:assez )?croustillante?\b/.test(s)) {
    issues.push("tarte al djote peu croustillante");
  }
  const regular =
    /\b(?:chaque semaine|toutes les semaines|une fois par semaine|tous les (?:15|quinze) jours|habitu[eé]\w*|depuis des annees|regulierement)\b/
      .test(s);
  if (
    regular &&
    /\b(?:plus (?:mis (?:un |les )?pied\w*|revenu\w*|retourne\w*)|ne (?:re)?viendr\w* plus)\b/
      .test(s)
  ) context.push("habitué qui ne vient plus");
  else if (regular) context.push("visites régulières");
  if (
    /\b(?:plat du jour|lunch|menu du jour) (?:est |etait |tres |toujours |vraiment |encore |aussi )*(?:excellent\w*|delicieux|parfait|bon|top)\b|\b(?:excellent|delicieux|super|tres bon) (?:plat du jour|lunch)\b/
      .test(s)
  ) praise.push("lunch apprécié");
  if (
    /\b(?:personnel|equipe|serveuse|serveur|service) (?:est |etait |tres |toujours |vraiment |accueillant\w* et )*(?:sympa\w*|charmant\w*|aimable\w*|attentionne\w*|aux petits soins|adorable\w*)\b/
      .test(s)
  ) praise.push("équipe attentionnée");
  if (
    /\b(?:vive la |excellente |bonne )tarte (?:al? |a l )?d.?jot\w*|d.?jot\w* (?:est |etait |vraiment |tres |toujours )*(?:excellent\w*|delicieu\w*)\b/
      .test(s)
  ) praise.push("tarte al djote appréciée");
  if (
    !praise.includes("lunch apprécié") &&
    /\b(?:bon repas|repas (?:vraiment |tres )*(?:excellent|delicieux)|(?:tres )?bonne cuisine|(?:plats?|cuisine) (?:est |etait |sont |etaient |tres |vraiment )*(?:excellent\w*|delicieu\w*))\b/
      .test(s)
  ) praise.push("cuisine appréciée");
  return { issues: [...new Set(issues)], praise, context };
}
export function brief(row: FeedItem) {
  // Resolve only the immediate scope of common negations, before extracting
  // both cues and tone. Keep the next clause and its subject intact.
  const s = norm(row.body)
    .replace(
      /\btasse (?:du|de mon|de votre|de ce|de) chocolat chaud\b/g,
      "chocolat chaud tasse",
    )
    .replace(
      /\b(?:pas|jamais) (?:du tout |vraiment |tres |ete |aussi )*(?:bien (?:recu|accueilli)\w*|bon accueil)\b/g,
      "mauvais accueil",
    )
    .replace(
      /\b(?:pas|jamais) (?:du tout |trop |ete |vraiment |tres )*(?:decu\w*|mauvais\w*|cher\w*|mal(?: (?:recu|accueilli)\w*)?)\b/g,
      "satisfait",
    )
    .replace(
      /\bne (?:vous |le |la )?(?:recommande|conseille) (?:vraiment |surtout )?(?:pas|plus)\b/g,
      "deconseille",
    )
    .replace(
      /\bpas (?:du tout |tres |vraiment )+(?:bon\w*|satisfait\w*|aimable\w*)\b/g,
      "insatisfait",
    );
  const tags = topics.filter(([, test]) => test.test(s)).map(([k]) => k).slice(
    0,
    4,
  );
  const { issues, praise, context } = observations(
    s.replace(
      /\b(?:pas|jamais) (?:un |de |vraiment |tres |aussi )?(?:bon repas|bonne cuisine|bien accueilli\w*|bon accueil|bien recu\w*|mal accueilli\w*)\b/g,
      " ",
    ),
  );
  // Exclude negated compliments, unrelated events and greetings before inferring tone.
  const plain = s.replace(
    /\b(?:bon appetit|bonne journee|bonsoir|pas mal|pas mauvais\w*|(?:excellent|super) spectacle|pas (?:du tout |tres |vraiment |assez )?(?:froid\w*|tiede\w*)|(?:sans|pas d) attente)\b/g,
    " ",
  );
  const negative = issues.length > 0 ||
    /\b(?:insatisfait|ne (?:re)?viendr\w* plus|pas content\w*)\b/.test(plain) ||
    context.includes("habitué qui ne vient plus") ||
    /\b(mal|mauvais\w*|desagreable\w*|decu\w*|decept\w*|decevant\w*|mediocre|dommage|deplorable|lamentable|catastroph\w*|horrible|immangeable|nul\w*|trop (?:cher|long|cuit)|deconseille|jamais plus|plus jamais|pas (?:bien accueilli\w*|bien recu\w*|bon\w*|assez|terrible|aimable|du tout|satisf\w*|top|recommand\w*|plu)|ne recommande pas|aucun service|attendu (?:une heure|deux heures)|brule\w*|impoli\w*|honte\w*|inadmissible|douteu\w*|pas chaud\w*|froid\w* a l interieur)\b/
      .test(plain) ||
    /\b(?:cafe|soupe|chocolat|steak|assiette) (?:etait |est |trop |servi\w* )*(?:froid\w*|tiede\w*)\b/
      .test(plain) ||
    /👎|😡|🤮/.test(row.body);
  const positive = praise.length > 0 ||
    /\b(satisfait\w*|avec plaisir|chouette|excellent\w*|exquis\w*|bon(?:ne)?s?|delicieu\w*|super\w*|top|parfait\w*|genial\w*|adore\w*|regal\w*|sympa\w*|bravo|recommande|impeccable)\b/
      .test(
        plain.replace(
          /\b(?:pas (?:tres )?(?:bon\w*|top|satisfait\w*)|ne recommande pas)\b/g,
          " ",
        ),
      ) ||
    /👍|❤️|😍/.test(row.body);
  const question = s.includes("?") ||
    /^(?:bonjour )?(est ce|est il|comment|combien|puis je|servez vous|proposez vous|etes vous|pouvez|quel\w*|avez vous|y a t il|peut on|serait il|quand)\b/
      .test(s);
  const tone = negative
    ? (praise.length > 0 ||
        (positive && /\b(mais|cependant|par contre|pourtant)\b/.test(s) &&
          !/\b(ne recommande pas|pas bon|pas du tout)\b/.test(s))
      ? "mitigé"
      : "déçu")
    : question
    ? "question"
    : positive
    ? "satisfait"
    : row.opinion === "negative" || (row.rating && row.rating <= 2)
    ? "déçu"
    : row.opinion === "positive" || (row.rating && row.rating >= 4) ||
        /\bmerci\b/.test(s)
    ? "satisfait"
    : "neutre";
  // Prefer one positive and the regular guest context even on a long complaint.
  const points = [
    ...issues.slice(0, 2),
    ...praise.slice(0, 1),
    ...context,
    ...issues.slice(2),
    ...praise.slice(1),
  ].slice(0, 4);
  return { tone, tags, points };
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
      writing: String(cfg.instructions).startsWith("LUNION/2\n") ? JSON.stringify(JSON.parse(String(cfg.instructions).slice(9)),["version","identity","person","address","tone","words","lang","emoji","sign","avoid","favor","prompt"]) : undefined,
      formal: !/\b(tutoyer|tutoiement)\b/.test(rules) ||
        /\b(vouvoyer|vouvoiement|ne pas tutoyer)\b/.test(rules),
      sign: !/\b(sans signature|ne pas signer)\b/.test(rules),
      warning: (used.n + 1) * 100 >= cfg.warn * cfg.cap_cents,
    };
  });
}
