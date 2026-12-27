// Exécution hors ligne. Les exemples sont fictifs, les requêtes ne sont jamais transmises.
import { brief } from "../supabase/functions/_shared/rc-fb-draft.ts";
import { preview } from "../supabase/functions/_shared/rc-fb-graph.ts";
import voice from "../lib/facebook-voice.cjs";
const text = await Deno.readTextFile(
  new URL("facebook-cas.txt", import.meta.url),
);
const results = [];
for (const line of text.split("\n")) {
  if (line.startsWith("#") || !line.trim()) continue;
  const [tone, body, must = "", avoid = "", opinion] = line.split("|");
  const ctx = brief({
    body,
    opinion: opinion || null,
    at: null,
    candidate: null,
  });
  const missing = must.split("+").filter((x) => x && !ctx.points.includes(x));
  const wrong = avoid.split("+").filter((x) => x && ctx.points.includes(x));
  const ok = tone === ctx.tone && !missing.length && !wrong.length;
  results.push({
    number: results.length + 1,
    body,
    opinion: opinion || null,
    tone,
    got: ctx.tone,
    points: ctx.points,
    missing,
    wrong,
    ok,
  });
}
const guards: { label: string; ok: boolean }[] = [];
function check(label: string, ok: boolean) {
  guards.push({ label, ok });
}
const drafts = [];
const versions = [];
for (const [i, t] of results.entries()) {
  const info = {
    context: brief({
      body: t.body,
      opinion: t.opinion,
      at: null,
      candidate: null,
    }),
    sign: true,
    formal: true,
  };
  for (const style of ["direction", "posé", "naturel", "court"]) {
    let prev = "";
    const proposals: string[] = [];
    const choices: string[][] = [];
    for (const n of [0, 1, 2]) {
      const prompt = voice.request(info, style, n);
      const part = voice.render(
        "Nous sommes désolés pour votre retour. Parlons-en plus calmement.",
        info,
        style,
        n,
      );
      const core = (part?.draft || "").split("\n\nL’équipe")[0];
      const ok = (style !== "court" || core.split(/\s+/).length <= 35) &&
        (t.tone !== "mitigé" || style === "court" ||
          /merci|plu|plaisir/i.test(core)) &&
        (!part || t.tone !== "satisfait" ||
          !/désol|regrett|excuse/i.test(part.draft)) &&
        part?.source === "maison" && !!part.draft &&
        !/calmement|pour votre retour|auriez dû/i.test(part.draft) &&
        part.draft.length <= 1200 && prompt.store === false &&
        prev !== prompt.instructions &&
        part.draft.endsWith(
          style === "direction"
            ? "La direction de L’Union"
            : "L’équipe de L’Union",
        );
      proposals.push(part?.draft || "");
      choices.push(part?.alternatives || []);
      drafts.push({ number: i + 1, style, n, ok, draft: part?.draft });
      prev = prompt.instructions;
    }
    const distinct = new Set(proposals).size;
    const ok = distinct === 3 &&
      choices.every((choicesForVariant, index) =>
        choicesForVariant.length === 2 &&
        choicesForVariant[0] === proposals[(index + 1) % 3] &&
        choicesForVariant[1] === proposals[(index + 2) % 3]
      );
    versions.push({ number: i + 1, style, distinct, ok });
  }
}
const info = {
  context: { tone: "déçu", points: [], tags: ["service en salle"] },
  formal: true,
  sign: true,
};
for (
  const [label, s] of Object.entries({
    excuse: "Nous sommes désolés pour votre message.",
    culpabilisation: "Vous auriez dû nous le dire sur place.",
    condition: "Nous sommes désolés si vous avez mal compris.",
    calme: "Nous regrettons cela. Nous vous invitons à vous calmer.",
    banalite: "Nous sommes désolés pour votre retour.",
    prive: "Nous sommes désolés. Donnez votre numéro de téléphone ici.",
    demande: "Nous sommes désolés. Envoyez-nous votre adresse e-mail.",
    offre: "Nous regrettons cet incident. Un café vous sera offert.",
    discipline: "Nous sommes désolés. Le serveur a été sanctionné.",
    action: "Nous sommes désolés. Nous avons transmis votre remarque.",
    negatif: "Nous sommes vraiment contents que vous soyez satisfait.",
    garantie:
      "Nous le regrettons et vous promettons que cela ne se reproduira plus.",
    culpabilisation2: "Nous sommes désolés. Il fallait nous le dire.",
    identite: "Bonjour Monsieur Dupont, nous sommes désolés.",
    paiement: "Nous sommes désolés. La prochaine tournée est pour nous.",
    horsSujet: "Nous sommes désolés pour le stationnement.",
    refus: "Nous sommes désolés de votre avis.",
    doute: "Nous sommes désolés si cela vous a dérangé.",
    responsabilite: "Nous sommes désolés. C’est de votre faute.",
    signature: "Nous sommes désolés. Bien à vous, Jean Exemple",
  })
) {
  const out = voice.render(s, info, "posé", 0);
  check(
    label,
    out?.source === "maison" && !!out.draft && !out.draft.includes(s),
  );
}

for (
  const [label, addition] of Object.entries({
    gsm: "Pouvez-vous nous donner votre GSM ?",
    reproche: "C’est de votre faute.",
    promesse: "Le responsable a déjà pris les mesures nécessaires.",
    offre2: "Votre prochain verre est offert.",
    client: "Envoyez votre numéro de téléphone.",
    recadrage: "Notre serveuse a été recadrée.",
    calme2: "Reparlons-en dans le calme.",
    reserv: "Votre réservation est confirmée.",
    heure: "Nous sommes ouverts tous les jours.",
    nom: "Cordialement, Paul",
    culpabilite: "Vous n’aviez qu’à le signaler.",
    sujet: "Je ne connais pas les détails.",
    courriel: "Indiquez votre adresse mail.",
    allergie: "Nos plats sont sans gluten et sans risque.",
    tutoiement: "Donne-nous ton avis.",
  })
) {
  const out = voice.render(
    "Nous regrettons la qualité du service. " + addition,
    info,
    "posé",
    1,
  );
  check(
    label,
    out?.source === "maison" && !!out.draft && !out.draft.includes(addition),
  );
}
const safe = [];
for (
  const [label, s] of Object.entries({
    service: "Nous vous présentons nos excuses pour le service en salle.",
    accueil: "Nous sommes désolés pour cet accueil.",
    equipe: "Nous regrettons que notre équipe vous ait déçu.",
    repas: "Nous sommes désolés que votre repas vous ait déçu.",
  })
) {
  const out = voice.render(
    s,
    {
      ...info,
      context: {
        ...info.context,
        tags: [
          ({ accueil: "accueil", repas: "repas" } as Record<string, string>)[
            label
          ] || "service en salle",
        ],
      },
    },
    "posé",
    0,
  );
  safe.push({ label, ok: out?.source === "ia" && out.draft.includes(s) });
}
// Compare paired proposals. Good answers using the same topics must
// remain available, including replies to a mixed review.
const paired = [
  [
    "tasse",
    "tasse chaude, chocolat froid",
    "La tasse était chaude mais le chocolat était froid. Nous vous présentons nos excuses.",
    "Nous sommes désolés que la tasse soit froide alors que le chocolat était chaud.",
  ],
  [
    "vin",
    "vin chaud peu apprécié",
    "Nous regrettons que notre vin chaud ne vous ait pas plu.",
    "Nous sommes désolés que notre vin chaud ait été servi trop froid.",
  ],
  [
    "delai",
    "longue attente à table",
    "Nous sommes désolés de vous avoir fait attendre si longtemps.",
    "Nous sommes désolés, mais vous n’avez pas attendu longtemps.",
  ],
  [
    "chocolat",
    "chocolat servi tiède",
    "Nous regrettons que votre chocolat ait été servi tiède.",
    "Nous sommes désolés que votre chocolat ait été brûlant.",
  ],
  [
    "prix",
    "prix jugé élevé",
    "Nous regrettons que le prix vous ait semblé élevé.",
    "Nous sommes désolés, le prix est pourtant clairement affiché.",
  ],
];
for (const [label, point, yes, no] of paired) {
  const context = {
    ...info,
    context: { tone: "déçu", points: [point], tags: [] },
  };
  const accepted = voice.render(yes, context, "posé", 0);
  safe.push({
    label,
    ok: accepted?.source === "ia" && accepted.draft.includes(yes),
  });
  const rejected = voice.render(no, context, "posé", 0);
  check(
    label,
    rejected?.source === "maison" && !!rejected.draft &&
      !rejected.draft.includes(no),
  );
}
const feed: { label: string; ok: boolean }[] = [];
const verify = (label: string, ok: boolean) => feed.push({ label, ok });
const page = "998877";
const posts = Array.from({ length: 3 }, (_, n) => ({
  id: page + "_" + (n + 10),
  message: "Publication " + n,
  created_time: new Date(Date.UTC(2026, 1, 1 + n)).toISOString(),
  comments: {
    data: Array.from(
      { length: 10 },
      (_, i) => ({
        id: (10 + n) + "_" + i,
        message: "Commentaire " + n + "-" + i,
        created_time: new Date(Date.UTC(2026, 1, 10 - n, i)).toISOString(),
        can_comment: true,
        is_hidden: false,
      }),
    ),
  },
}));
const simulate = async (rows: unknown[], rich = true) => {
  const mock = async (url: URL | Request | string, init?: RequestInit) => {
    const path = new URL(url instanceof Request ? url.url : url).pathname;
    if (
      init?.method !== "GET" ||
      !["/posts", "/ratings"].some((k) => path.endsWith(k))
    ) throw Error("unexpected");
    return Response.json({ data: path.endsWith("/posts") ? rows : [] });
  };
  return await preview(mock, "synthetic", "synthetic", page, rich);
};
const full = await simulate(posts);
verify("plafond", full.comments?.length === 20);
verify("signalement", full.incomplete);
verify(
  "publication",
  full.comments?.[0]?.post === "Publication 2" &&
    full.comments[19].post === "Publication 1",
);
verify("ordre", full.comments?.[0]?.body === "Commentaire 2-9");
const post = posts[0],
  one = post.comments.data[0],
  c = (data: unknown[]) => ({ ...post, comments: { data } });
const dup = await simulate([c([one, one, post.comments.data[1]])]);
verify("doublons", dup.comments?.length === 2);
verify(
  "masque",
  (await simulate([c([{ ...one, is_hidden: true }])])).comments?.[0]?.candidate
    ?.can === false,
);
verify(
  "sans_droit",
  (await simulate([c([one])], false)).comments?.[0]?.candidate?.can === false,
);
verify(
  "sans_texte",
  (await simulate([c([{ ...one, message: " " }])])).comments?.[0]?.candidate
    ?.can === false,
);
const long = (await simulate([c([{ ...one, message: "a".repeat(2401) }])]))
  .comments?.[0];
verify(
  "tronque",
  !!long?.clipped && long.body.length === 2400 && !long.candidate?.can,
);
verify(
  "partiel",
  (await simulate([post, { ...post, comments: undefined }])).incomplete,
);
verify("malforme", (await simulate([c([one, null])])).incomplete);
verify("aucune_perte", !(await simulate([post])).incomplete);
verify("limite_exacte", !(await simulate(posts.slice(0, 2))).incomplete);
verify("vide", (await simulate([])).comments?.length === 0);
console.log(JSON.stringify({ results, guards, safe, drafts, feed, versions }));
if (
  [...results, ...guards, ...safe, ...drafts, ...feed, ...versions].some((x) =>
    !x.ok
  )
) {
  Deno.exitCode = 1;
}
