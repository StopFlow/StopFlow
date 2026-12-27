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
// If the classifier knows only the subject of a complaint, still require
// a connection between that subject and the generated apology.
const anchors = new Map([
  ['accueil', /accueil|recevoir|reçu|bienven/], ['service en salle', /service|en salle|équipe|personnel|serveu/],
  ['repas', /cuisine|repas|plats?|table|assiette/], ['prix', /prix|addition|tarif/],
  ['attente', /attend|attent|tard|long|délai/], ['portion', /portion|quantité|assiette|faim/],
  ['lunch', /lunch|plat du jour/], ['tarte al djote', /tarte|djote/],
  ['chocolat chaud', /chocolat/], ['vin chaud', /vin chaud/],
  ['température des boissons', /température|boisson|chaud|froid|tiède/],
]);
function toneProblem(body, info, style) {
  const { points, topics, tone } = facts(info, style);
  const s = body.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ');
  // No personal details, purported internal actions, invitations to calm
  // down, financial promises or unverified practical information.
  if (
    /numéro|téléphone|\bgsm\b|\b(?:e-?)?mail\b|courriel|coordonnées|adresse (?:postale|privée)|nom (?:complet|de famille)|(?:vos|tes) (?:données|informations) personnelles/.test(s) ||
    /(?:^|[\s,])(?:monsieur|madame|m(?:me|lle)?\.|bien à vous|cordialement)\s*[, ]|(?:votre|ta) faute|n'aviez qu'à|n'avais qu'à|dans le calme|(?:désol\w*|excuses?|regrett\w*) (?:vraiment |sincèrement )?si\b/.test(s) ||
    /sanctionn|recadré|renvoyé|réprimand|averti|mesures (?:ont été |nécessaires|disciplinaires)|offert|offrir|cadeau|rembours|geste commercial|(?:est|sera|c'est) pour nous\b|(?:avons|ai) (?:déjà )?(?:corrigé|vérifié|réglé|contacté)/.test(s) ||
    /(?:nous sommes|nous serons|restons|sommes|restaurant est) (?:bien )?(?:ouverts?|fermés?)|(?:réservation|table) (?:est )?(?:confirmée|réservée)|sans (?:aucun )?(?:risque|allergène|gluten|lactose|danger)|\b\d{1,2}\s*(?:h\b|h\d|heures?\b)/.test(s)
  ) return true;
  if (style !== 'direction' && /(?:^|[\s,])(?:je\b|j'|mes excuses|à mes yeux)/.test(s)) return true;
  if (info.formal !== false && /\b(?:tu|toi|ton|tes|te)\b/.test(s)) return true;
  if (info.formal === false && /\b(?:vous|vos|votre)\b/.test(s)) return true;
  if (!points.length && complaints.has(tone)) {
    const known = topics.filter((k) => anchors.has(k));
    if (known.length && !known.some((k) => anchors.get(k).test(s))) return true;
  }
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
  if (style === 'court' && s.split(' ').length > 35) return true;
  if (
    /(?:vous|te) (?:rembourser|offrir)|nous (?:avons|allons) (?:réuni|réunir|pris|prendre|parlé|parler|transmis|transmettre)|j'ai (?:transmis|prévenu|parlé)|cela ne se reproduira|\bbonjour \w+|toutes nos excuses si|nous aurions pu|vous (?:ne nous avez|avez omis)/
      .test(s)
  ) return true;
  if (style === 'direction' && points.length >= 2 && complaints.has(tone) && s.split(' ').length < 26) {
    return true;
  }
  if (
    (points.includes('tasse chaude, chocolat froid') &&
      /tasse (?:est |était |soit |soit restée |ait été |bien |toute )*(?:froide|tiède)/.test(s)) ||
    (points.includes('longue attente à table') &&
      /(?:pas|guère) (?:attendu |patienté |si )*(?:longtemps|très longtemps)|attente (?:a été |était )?(?:courte|brève)/.test(s)) ||
    (points.includes('prix jugé élevé') &&
      /(?:pourtant|déjà|clairement|bien) (?:clairement |bien )?(?:affiché|indiqué|visible)|vous (?:saviez|connaissiez) le (?:prix|tarif)/.test(s))
  ) return true;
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
  const alternate = variant === 1, direct = variant === 2;
  const sorry = (me ? 'Je suis ' : 'Nous sommes ') +
    (alternate ? 'vraiment ' : direct ? '' : 'sincèrement ') + (me ? 'désolé' : 'désolés');
  const regret = alternate ? sorry : (me ? 'Je regrette' : 'Nous regrettons');
  const thanks = me ? 'Je vous remercie' : 'Nous vous remercions';
  const pleased = me ? 'Je suis heureux' : 'Nous sommes heureux';
  const apology = me ? 'Je vous présente mes excuses' : 'Nous vous présentons nos excuses';
  if (tone === 'question') {
    if (alternate) return (me ? 'Je vous invite' : 'Nous vous invitons') +
      ' à appeler la taverne pour ' + (topics.includes('régime ou allergie') ? 'vérifier avec nous la composition du plat.' :
        topics.includes('réservation') ? 'parler de votre réservation avec l’équipe.' : 'en discuter directement avec nous.');
    if (direct) return (topics.includes('régime ou allergie') ? 'Pour les ingrédients, ' :
      topics.includes('réservation') ? 'Pour les réservations, ' : '') +
      (me ? 'je vous propose' : 'nous vous proposons').replace(/^./, c =>
        topics.includes('réservation') || topics.includes('régime ou allergie') ? c : c.toUpperCase()) +
      ' de nous téléphoner. Nous pourrons ainsi vous renseigner directement.';
    return thanks + ' pour votre question. ' +
      (topics.includes('régime ou allergie')
        ? 'Pour vérifier les ingrédients de ce plat, le mieux est de nous appeler et d’en parler directement avec la cuisine.'
        : topics.includes('réservation')
        ? 'Pour votre réservation, pourriez-vous appeler directement la taverne ?'
        : 'Pourriez-vous appeler la taverne pour que nous puissions vous renseigner ?');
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
    if (tone === 'neutre') return direct ? (me ? 'J’ai bien lu votre message, merci de nous avoir écrit.' :
      'Nous avons bien lu votre message, merci de nous avoir écrit.') :
      thanks + (alternate ? ' pour votre message.' : ' d’avoir pris le temps de nous écrire.');
    const words = [];
    if (has('visites régulières')) {
      words.push(
        alternate ? 'Merci de revenir si régulièrement à notre table !' :
          direct ? (me ? 'Votre fidélité me touche, merci !' : 'Votre fidélité nous touche, merci !') :
            thanks + ' pour votre fidélité !',
      );
    }
    if (food && alternate) {
      words.push(thanks + ' pour vos compliments sur ' + food + ' !');
    } else if (food && direct) {
      words.push(pleased + ' que ' + food + ' vous ait plu. À bientôt à L’Union !');
    } else if (food) {
      words.push(
        (me ? 'Ça me fait plaisir' : 'Ça nous fait plaisir') + ' de savoir que ' + food + ' vous plaît' +
          (has('visites régulières') ? ' toujours autant' : '') + '.',
      );
    }
    if (has('équipe attentionnée') || has('accueil chaleureux')) {
      words.push(
        alternate ? thanks + ' pour vos mots sur l’accueil. Ça fait plaisir à toute l’équipe !' :
        direct ? pleased + ' que notre accueil vous ait plu. Merci pour l’équipe !' :
        (me ? 'Je tiens beaucoup' : 'Nous tenons beaucoup') +
          ' à ce que chacun se sente bien accueilli à L’Union. Merci pour vos mots à l’égard de l’équipe !',
      );
    }
    if (!words.length) {
      words.push(
        direct ? (me ? 'Un grand merci, ça me touche !' : 'Un grand merci de toute l’équipe de L’Union !') : alternate
          ? thanks + ' pour ce petit mot. À bientôt à L’Union !'
          : (me ? 'Votre message me fait plaisir' : 'Votre message nous fait plaisir') +
            '. Merci d’avoir pris le temps de nous écrire !',
      );
    }
    if (brief && words.join(' ').split(/\s+/).length > 35) return words[0];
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
      direct ? 'Merci pour votre fidélité. ' + regret + ' que ce repas vous ait fait perdre l’envie de revenir.' :
        regret + ' que cette visite ait mis fin à vos habitudes chez nous. Merci pour votre fidélité.',
    );
  } else if (tone === 'mitigé' && has('équipe attentionnée')) {
    intro.push(thanks + ' pour vos mots à l’égard de l’équipe.');
  } else if (tone === 'mitigé' && has('tarte al djote appréciée')) {
    intro.push(thanks + ' pour vos compliments sur notre tarte al djote.');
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
  } else if (tone === 'mitigé') {
    intro.push(thanks + ' d’avoir aussi souligné ce qui vous a plu.');
  }
  if (welcome) {
    intro.push(
      direct ? regret + ' que notre accueil vous ait déçu.' :
        (alternate ? sorry : apology) + ' pour l’accueil que vous décrivez.',
    );
  }
  if (welcome && me) {
    intro.push(
      alternate
        ? 'La convivialité est ce qui me tient le plus à cœur à L’Union.'
        : 'Je tiens beaucoup à ce que chacun se sente le bienvenu dès qu’il pousse la porte de L’Union.',
    );
  }
  if (waited) intro.push(variant === 2 ? regret + ' que vous ayez dû attendre si longtemps à table.' :
    sorry + ' de vous avoir fait attendre aussi longtemps à table.');
  if (has('café servi froid')) middle.push(sorry + ' que votre café vous ait été servi froid.');
  if (drink) {
    if (has('tasse chaude, chocolat froid')) {
      middle.push(
        intro.length && variant !== 2
          ? 'Votre chocolat était froid alors que la tasse était bien chaude. C’est à nous de vérifier la température du chocolat avant de vous le servir.'
          : sorry + ' que votre chocolat ait été froid alors que la tasse était bien chaude.',
      );
    } else middle.push(sorry + ' que votre chocolat vous ait été servi ' + (cold ? 'froid' : 'tiède') + '.');
    if (!brief && !has('tasse chaude, chocolat froid') && !alternate) {
      middle.push(
        'C’est à nous de vérifier la température avant de servir.',
      );
    }
  }
  if (wine) {
    middle.push(direct ? regret + ' que le vin chaud vous ait déçu.' :
      regret + (drink || welcome ? ' aussi' : '') + ' que notre vin chaud ne vous ait pas plu.');
  }
  if (has('vin chaud pas assez chaud')) {
    middle.push(sorry + ' que le vin chaud vous ait été servi à une température insuffisante.');
  }
  if (has('plat pas assez chaud')) {
    middle.push(sorry + ' que votre plat ne soit pas arrivé bien chaud à table.');
  }
  if (has('verres vides restés sur la table')) {
    middle.push(
      alternate || direct ? sorry + ' que les verres vides soient restés sur votre table.' :
      'Les verres vides auraient dû être débarrassés pendant le repas. ' +
        (me ? 'Je vous prie de nous en excuser.' : 'Nous vous prions de nous en excuser.'),
    );
  }
  if (has('service décevant')) {
    middle.push(
      direct ? regret + ' que le service vous ait déçu.' :
        (alternate ? sorry : apology) + ' pour le service que vous décrivez.',
    );
  }
  if (has('tarte al djote peu croustillante')) {
    middle.push(direct ? regret + ' que la tarte al djote n’ait pas été assez croustillante.' : regret + ' que votre tarte al djote ait manqué de croustillant.');
  }
  if (has('portion jugée trop petite')) {
    middle.push(
      regret + (direct ? ' que vous ayez trouvé la portion trop petite' : ' que la portion vous ait semblé trop juste') +
        (has('prix jugé élevé') ? ' au regard du prix demandé' : '') + '.',
    );
  } else if (has('prix jugé élevé')) {
    middle.push(direct ? regret + ' que vous ayez trouvé le prix trop élevé.' : regret + ' que le repas ne vous ait pas semblé à la hauteur du prix demandé.');
  }
  if (![...intro, ...middle].some((v) => /excuse|désol|regret/i.test(v))) {
    const subject = topics.includes('accueil')
      ? 'l’accueil'
      : topics.includes('service en salle')
      ? 'le service'
      : topics.includes('repas')
      ? 'le repas'
      : 'votre passage chez nous';
    intro.push(direct ? regret + ' votre déception concernant ' + subject + '.' :
      regret + (alternate ? ' que ' : ' sincèrement que ') + subject + ' vous ait déçu.');
  }
  if (
    me && !has('habitué qui ne vient plus') &&
    (drink || has('plat pas assez chaud') || has('tarte al djote peu croustillante')) && !alternate
  ) {
    close.push(
      drink
        ? 'J’espère avoir l’occasion de vous recevoir dans de meilleures conditions à L’Union.'
        : 'Je tiens à ce que les plats arrivent à table comme ils le doivent, dès leur sortie de cuisine.',
    );
  } else if (me) {
    close.push(
      'J’espère avoir l’occasion de vous accueillir à nouveau et de vous laisser un meilleur souvenir de L’Union.',
    );
  }
  if (brief && welcome && drink) {
    return (direct ? 'Veuillez nous excuser' : alternate ? sorry : apology) + ' pour l’accueil et pour le chocolat servi ' +
      (cold ? 'froid' : 'tiède') + '.' +
      (wine ? ' Nous regrettons aussi que le vin chaud ne vous ait pas plu.' : '');
  }
  if (brief) {
    const lines = [...intro, ...middle].slice(0, 2);
    return lines.join(' ').split(/\s+/).length <= 35 ? lines.join(' ') :
      lines.find((v) => /excuse|désol|regret/i.test(v)) || lines[0];
  }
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
  if (!replace) return {draft,source:'ia'};
  // Derive the remaining house variants from the same closed brief. Switching
  // wording locally must never reserve another credit or resend any text.
  const alternatives = [...new Set([1,2].map(n =>
    greet + suggestion(info,style,(variant+n)%3) + sign
  ))].filter(text => text !== draft && text.length <= 1200);
  return {draft, source:'maison', alternatives};
}
module.exports = { request, render, styles };
