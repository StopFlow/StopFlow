'use strict';
// A closed vocabulary is the entire review context. Neither the review, any
// previous draft nor an administrator's free text goes to the provider.
const styles = new Map([
  [
    'direction',
    'Tu es la personne qui dirige L’Union. Dis « je » pour ton point de vue et tes excuses, « nous » pour le service. Une à trois phrases pour un mot gentil. Pour plusieurs reproches, deux ou trois courts paragraphes, 65 à 110 mots.',
  ],
  [
    'naturel',
    'L’équipe répond avec « nous ». Des mots simples et le ton chaleureux d’une conversation en salle. Deux à quatre phrases.',
  ],
  ['court', 'L’équipe répond avec « nous ». Une ou deux phrases concrètes et directes, 35 mots maximum.'],
  [
    'posé',
    'L’équipe répond avec « nous ». Ton professionnel et humain. Présente des excuses franches si nécessaire. Deux paragraphes courts au maximum, 40 à 75 mots pour une réclamation.',
  ],
]);
const tags = new Set([
  'accueil',
  'chocolat chaud',
  'vin chaud',
  'température des boissons',
  'attente',
  'service en salle',
  'portion',
  'prix',
  'lunch',
  'tarte al djote',
  'cuisson',
  'température des plats',
  'viande',
  'réservation',
  'horaires',
  'régime ou allergie',
  'cadre',
  'propreté',
  'boissons',
  'repas',
]);
const tones = new Map([
  [
    'déçu',
    'La personne est déçue. Excuse-toi pour le désagrément précis. Évite le conditionnel qui met en doute sa parole.',
  ],
  [
    'mitigé',
    'Le retour est nuancé. Distingue clairement ce qui a plu et ce qui a déçu. Les compliments ne diminuent pas le problème.',
  ],
  [
    'satisfait',
    'La personne est satisfaite. Remercie-la en rebondissant sur ce qu’elle a aimé. Pas de demande d’avis, pas de ton publicitaire.',
  ],
  [
    'question',
    'Demande de renseignement. Oriente vers un échange direct avec le restaurant, sans inventer la réponse ou confirmer une réservation.',
  ],
  ['neutre', 'Retour sans sentiment clair. Remercie pour le message, sans présumer la satisfaction.'],
]);
// Each cue has its own meaning, including the direction of the sentiment.
const cues = new Map([
  ['accueil peu aimable', /accueil|accueilli|reçu|recevoir|bienvenu/i],
  ['tasse chaude, chocolat froid', /tasse/i],
  ['chocolat servi froid', /chocolat/i],
  ['chocolat servi tiède', /chocolat/i],
  ['café servi froid', /café/i],
  ['chocolat chaud apprécié', /chocolat/i],
  ['vin chaud apprécié', /vin chaud/i],
  ['vin chaud pas assez chaud', /vin chaud/i],
  ['vin chaud peu apprécié', /vin chaud/i],
  ['plat pas assez chaud', /température|chaud|froid|tiède/i],
  ['longue attente à table', /attend|attent|tard|long|délai|patient/i],
  ['verres vides restés sur la table', /verres?|débarrass/i],
  ['service décevant', /service|salle|servi/i],
  ['portion jugée trop petite', /portion|quantité|assiette|copieu|faim/i],
  ['prix jugé élevé', /prix|tarif|coût|addition|cher/i],
  ['tarte al djote peu croustillante', /croustill|cuisson/i],
  ['habitué qui ne vient plus', /fidél|habit|réguli|reven|visites|fréquent/i],
  ['visites régulières', /fidél|habit|réguli|reven|semaine|souvent|visites/i],
  ['lunch apprécié', /lunch|plat du jour/i],
  ['équipe attentionnée', /salle|équipe|service|personnel/i],
  ['tarte al djote appréciée', /djote|tarte/i],
  ['cuisine appréciée', /repas|plats?|cuisine|mang|régal/i],
  ['accueil chaleureux', /accueil|accueilli|reçu|recevoir|bienvenu/i],
]);
function facts(info, style) {
  const { tone, tags: topics, points = [] } = info?.context || {};
  for (const [list, dict] of [[topics, tags], [points, cues]]) {
    if (!Array.isArray(list) || list.length > 4 || !list.every((k) => dict.has(k))) throw Error('brief');
  }
  if (!tones.has(tone) || !styles.has(style)) throw Error('brief');
  return { tone, topics, points };
}
const variants = [
  'Commence par le point qui compte le plus pour cette personne.',
  'Change d’angle. Pars du détail concret qui montre que le message a été lu puis élargis à l’accueil ou au service si pertinent.',
  'Choisis une formulation plus directe. Évoque ce à quoi tu tiens personnellement dans le travail en salle, si cela se prête au message.',
];
function request(info, style, variant) {
  const { tone, topics, points } = facts(info, style);
  const notes = [tones.get(tone)];
  if (points.length) {
    notes.push(
      'Observations distinctes à respecter : ' + points.join(' / ') +
        '. Ne reporte jamais une critique sur un autre produit.',
    );
    if (points.includes('tasse chaude, chocolat froid')) {
      notes.push(
        'Reconnais le contraste entre la tasse chaude et le chocolat froid, sans humour aux dépens du client.',
      );
    }
    if (points.includes('vin chaud peu apprécié')) {
      notes.push('Le vin chaud n’a pas plu. Aucune indication de sa température.');
    }
    if (points.includes('habitué qui ne vient plus')) {
      notes.push('Reconnais la fidélité passée et le fait que cette expérience a interrompu une habitude.');
    }
  } else if (topics.length) {
    notes.push(
      'Sujets évoqués, sans précision individuelle : ' + topics.join(', ') +
        '. N’invente pas ce qui s’est produit.',
    );
  }
  return {
    model: 'gpt-5.4-mini',
    store: false,
    reasoning: { effort: 'none' },
    max_output_tokens: 360,
    instructions: [
      'Rédige uniquement le corps d’une réponse Facebook de la taverne-restaurant L’Union à Nivelles, en français de Belgique. Sans bonjour, signature, titre, guillemets, prénom, emoji ni texte à compléter.',
      styles.get(style),
      info.formal === false ? 'Tutoie la personne.' : 'Vouvoie la personne.',
      'Écris comme un restaurateur qui s’adresse à son client, en phrases naturelles. À L’Union, chacun doit se sentir bien reçu. Montre que tu as compris un détail précis au lieu de réciter une liste.',
      'Si plusieurs problèmes sont signalés, réponds à chacun brièvement. Pour une boisson ou un plat décevant, on peut expliquer que l’équipe peut intervenir sur place, sans reprocher au client de ne rien avoir dit.',
      'Évite le jargon et les formules de service clientèle. Ne sois jamais désolé pour un retour ou un avis. Ne parle jamais de calme, de ressenti ou de malentendu. N’invite pas systématiquement à écrire en privé. Pas de leçon, pas de formule du type « si vous avez », « nous prenons note », « nous comprenons que cela ait pu ».',
      'Aucun fait inventé, promesse, geste commercial, engagement, prix, horaire, coordonnée ou garantie alimentaire. Ne prétends pas avoir été sur place, avoir enquêté, prévenu une personne ou corrigé le problème. Ne mets personne en cause. Ne demande aucune information personnelle.',
      variants[variant],
    ].join(' '),
    input: notes.join(' '),
  };
}
const complaints = new Set(['déçu', 'mitigé']);
function toneProblem(body, info, style) {
  const { points, tone } = facts(info, style);
  const s = body.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ');
  if (
    /calmement|plus sereinement|vous calmer|[dt]u calme|à tête reposée|apaiser les tensions|auriez dû|fallait (?:le|nous)|encore aurait-il fallu/
      .test(s)
  ) return true;
  if (
    /si vous (?:avez|vous êtes)|si tu (?:as|t'es)|désolé\w* (?:pour|de|concernant|suite à) (?:votre|ton|cet?|ce|le|la) (?:avis|retour|message|commentaire|remarque)|désolés? de lire (?:votre|ton) (?:avis|retour|message|commentaire)[., ]|nous comprenons que cela|ressenti|a(?:it)? pu (?:rendre|vous|te)|à la hauteur de (?:vos|tes) attentes|prenons (?:bonne )?note|satisfaction est notre|notre priorité|expérience client|désagrément occasionné|message privé|en privé|contactez[- ]nous|nous contacter|au plaisir de vous revoir très vite/
      .test(s) && tone !== 'question'
  ) return true;
  if (
    style === 'direction' && !/\bje\b|(?:^|[\s,])j'|mes excuses|à mes yeux|me tient|me fait|me touche/.test(s)
  ) return true;
  if (complaints.has(tone) && !/(désol|regrett|excuse|pard[oô]n)/.test(s)) return true;
  if (tone === 'satisfait' && /(désol|regrett|excuse|déç|décev)/.test(s)) return true;
  if (style === 'court' && s.split(' ').length > 39) return true;
  if (
    /(?:vous|te) (?:rembourser|offrir)|nous (?:avons|allons) (?:réuni|réunir|pris|prendre|parlé|parler|transmis|transmettre)|j'ai (?:transmis|prévenu|parlé)|cela ne se reproduira|\bbonjour \w+|toutes nos excuses si|nous aurions pu|vous (?:ne nous avez|avez omis)/
      .test(s)
  ) return true;
  if (style === 'direction' && points.length >= 2 && complaints.has(tone) && s.split(' ').length < 26) {
    return true;
  }
  const required = style === 'court' ? points.slice(0, 1) : points.slice(0, 3);
  if (required.some((k) => !cues.get(k).test(s))) return true;
  if (
    points.some((k) => k.includes('chocolat') && !k.includes('apprécié')) &&
    (!/chocolat/.test(s) || (!/froid|ti[eè]de|température|assez chaud|bien chaud|aurait dû être chaud/.test(s)))
  ) return true;
  if (
    points.includes('vin chaud peu apprécié') &&
    /(?:vin chaud.{0,30}(?:froid|tiède|pas assez chaud)|(?:température|froid\w*|tiède\w*) (?:du |de votre |et (?:le |du |votre ))vin chaud|température (?:des|de vos) (?:deux )?boissons|boissons (?:étaient |servies )?(?:froides|tièdes))/
      .test(s)
  ) return true;
  return false;
}
// If the draft sounds accusatory, blurs two facts or falls back to generic
// boilerplate, use a labelled house suggestion without a second paid request.
function suggestion(info, style, variant) {
  const { tone, points: p, topics } = facts(info, style);
  const me = style === 'direction', brief = style === 'court', has = (x) => p.includes(x);
  const sorry = me ? 'Je suis sincèrement désolé' : 'Nous sommes sincèrement désolés';
  const regret = me ? 'Je regrette' : 'Nous regrettons',
    thanks = me ? 'Je vous remercie' : 'Nous vous remercions';
  const alternate = variant === 1;
  if (tone === 'question') {
    return 'Merci pour votre question. Pourriez-vous prendre contact avec nous directement pour que nous puissions vous renseigner ?';
  }
  if (!complaints.has(tone)) {
    const food = has('chocolat chaud apprécié')
      ? 'notre chocolat chaud'
      : has('vin chaud apprécié')
      ? 'notre vin chaud'
      : has('lunch apprécié')
      ? 'notre plat du jour'
      : has('tarte al djote appréciée')
      ? 'notre tarte al djote'
      : has('cuisine appréciée')
      ? 'notre cuisine'
      : null;
    if (tone === 'neutre') return thanks + ' d’avoir pris le temps de nous écrire.';
    const words = [];
    if (has('visites régulières')) {
      words.push(
        alternate ? 'Merci de revenir si régulièrement à notre table !' : thanks + ' pour votre fidélité !',
      );
    }
    if (food) {
      words.push(
        (me ? 'Ça me fait plaisir' : 'Ça nous fait plaisir') + ' de savoir que ' + food + ' vous plaît' +
          (has('visites régulières') ? ' toujours autant' : '') + '.',
      );
    }
    if (has('équipe attentionnée') || has('accueil chaleureux')) {
      words.push(
        (me ? 'Je tiens beaucoup' : 'Nous tenons beaucoup') +
          ' à ce que chacun se sente bien accueilli à L’Union. Merci pour vos mots à l’égard de l’équipe !',
      );
    }
    if (!words.length) {
      words.push(
        alternate
          ? thanks + ' pour ce petit mot. À bientôt à L’Union !'
          : (me ? 'Votre message me fait plaisir' : 'Votre message nous fait plaisir') +
            '. Merci d’avoir pris le temps de nous écrire !',
      );
    }
    return words.slice(0, 2).join(' ');
  }
  const intro = [], middle = [], close = [];
  const cold = has('tasse chaude, chocolat froid') || has('chocolat servi froid'),
    drink = cold || has('chocolat servi tiède');
  const welcome = has('accueil peu aimable'),
    wine = has('vin chaud peu apprécié'),
    waited = has('longue attente à table');
  if (has('habitué qui ne vient plus')) {
    intro.push(
      regret +
        ' sincèrement que cette visite ait mis fin à vos habitudes chez nous. Merci pour votre fidélité.',
    );
  } else if (tone === 'mitigé' && has('cuisine appréciée')) {
    intro.push(thanks + ' pour vos mots sur notre cuisine.');
  } else if (tone === 'mitigé' && has('accueil chaleureux')) {
    intro.push('Merci pour vos mots sur notre accueil.');
  } else if (tone === 'mitigé' && has('lunch apprécié')) {
    intro.push('Merci pour vos compliments sur notre plat du jour.');
  } else if (tone === 'mitigé' && has('chocolat chaud apprécié')) {
    intro.push('Merci pour vos compliments sur notre chocolat chaud.');
  } else if (tone === 'mitigé' && has('vin chaud apprécié')) {
    intro.push('Merci pour vos compliments sur notre vin chaud.');
  }
  if (welcome) {
    intro.push(
      (alternate
        ? sorry + ' pour'
        : (me ? 'Je vous présente mes excuses pour' : 'Nous vous présentons nos excuses pour')) +
        ' l’accueil que vous décrivez.',
    );
  }
  if (welcome && me) {
    intro.push(
      alternate
        ? 'La convivialité est ce qui me tient le plus à cœur à L’Union.'
        : 'Je tiens beaucoup à ce que chacun se sente le bienvenu dès qu’il pousse la porte de L’Union.',
    );
  }
  if (waited) intro.push(sorry + ' de vous avoir fait attendre aussi longtemps à table.');
  if (has('café servi froid')) middle.push(sorry + ' que votre café vous ait été servi froid.');
  if (drink) {
    if (has('tasse chaude, chocolat froid')) {
      middle.push(
        intro.length
          ? 'Vous avez raison, la chaleur de la tasse ne suffit pas. Le chocolat aurait dû être bien chaud dès la première gorgée.'
          : sorry + ' que votre chocolat ait été froid alors que la tasse était bien chaude.',
      );
    } else middle.push(sorry + ' que votre chocolat vous ait été servi ' + (cold ? 'froid' : 'tiède') + '.');
    if (!brief && !has('tasse chaude, chocolat froid')) {
      middle.push(
        alternate
          ? 'Nous pouvons réagir tout de suite en salle quand une boisson arrive à mauvaise température.'
          : 'C’est à nous de vérifier la température avant de servir.',
      );
    }
  }
  if (wine) {
    middle.push(regret + (drink || welcome ? ' aussi' : '') + ' que notre vin chaud ne vous ait pas plu.');
  }
  if (has('vin chaud pas assez chaud')) {
    middle.push(sorry + ' que le vin chaud vous ait été servi à une température insuffisante.');
  }
  if (has('plat pas assez chaud')) {
    middle.push(sorry + ' que votre plat ne soit pas arrivé bien chaud à table.');
  }
  if (has('verres vides restés sur la table')) {
    middle.push(
      'Les verres vides auraient dû être débarrassés pendant le repas. ' +
        (me ? 'Je vous prie de nous en excuser.' : 'Nous vous prions de nous en excuser.'),
    );
  }
  if (has('service décevant')) {
    middle.push(
      (me ? 'Je vous présente mes excuses' : 'Nous vous présentons nos excuses') +
        ' pour le service que vous décrivez.',
    );
  }
  if (has('tarte al djote peu croustillante')) {
    middle.push(regret + ' que votre tarte al djote ait manqué de croustillant.');
  }
  if (has('portion jugée trop petite')) {
    middle.push(
      regret + ' que la portion vous ait semblé trop juste' +
        (has('prix jugé élevé') ? ' au regard du prix demandé' : '') + '.',
    );
  } else if (has('prix jugé élevé')) {
    middle.push(regret + ' que le repas ne vous ait pas semblé à la hauteur du prix demandé.');
  }
  if (![...intro, ...middle].some((v) => /excuse|désol|regret/i.test(v))) {
    const subject = topics.includes('accueil')
      ? 'l’accueil'
      : topics.includes('service en salle')
      ? 'le service'
      : topics.includes('repas')
      ? 'le repas'
      : 'votre passage chez nous';
    intro.push(regret + ' sincèrement que ' + subject + ' vous ait déçu.');
  }
  if (
    me && !has('habitué qui ne vient plus') &&
    (drink || has('plat pas assez chaud') || has('tarte al djote peu croustillante')) && !alternate
  ) {
    close.push(
      drink
        ? 'Si une boisson arrive froide à table, un mot à la personne qui vous sert nous permet de vous la refaire sur le moment.'
        : 'Quand un plat vous déçoit, vous pouvez toujours nous le dire sur place. Cela nous permet de réagir tout de suite.',
    );
  } else if (me) {
    close.push(
      'J’espère avoir l’occasion de vous accueillir à nouveau et de vous laisser un meilleur souvenir de L’Union.',
    );
  }
  if (brief && welcome && drink) {
    return 'Nous vous présentons nos excuses pour l’accueil et pour le chocolat servi ' +
      (cold ? 'froid' : 'tiède') + '.' +
      (wine ? ' Nous regrettons aussi que le vin chaud ne vous ait pas plu.' : '');
  }
  if (brief) return [...intro, ...middle].slice(0, 2).join(' ');
  return [intro.join(' '), middle.slice(0, 3).join(' '), close.join(' ')].filter(Boolean).join('\n\n');
}
function render(body, info, style, variant) {
  const { tone } = facts(info, style);
  const personal = style === 'direction';
  const sign = info.sign
    ? (personal ? '\n\nBien à vous,\nLa direction de L’Union' : '\n\nL’équipe de L’Union')
    : '';
  const greet = (personal || style === 'posé') && tone !== 'satisfait' ? 'Bonjour,\n\n' : '';
  const clean = body.replace(/(?:^|\n)[ \t]*(?:la direction|l[’']équipe)(?: de L[’']Union)?[.!]?\s*$/i, '')
    .replace(/^bonjour\s*[,!.]?\s*/i, '').replace(
      /\s*(?:bien à vous|cordialement|bien cordialement)[,.!]?\s*$/i,
      '',
    ).trim();
  const replace = clean.length < 8 || toneProblem(clean, info, style);
  if (replace && info.formal === false) return null; // Never replace a requested "tu" with a canned "vous".
  const result = replace ? suggestion(info, style, variant) : clean;
  const draft = greet + result + sign;
  if (draft.length > 1200) return null;
  return { draft, source: replace ? 'maison' : 'ia' };
}
module.exports = { request, render, styles };
