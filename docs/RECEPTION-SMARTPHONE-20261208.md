# Réception marchandises — smartphone portrait

Pilote uniquement : `pilot/stopflow-v1-20261117`, base `9152a88911d35215de68ce3ce08f1161f47fe236`, Supabase `mmrdpyhoawwoplbzqwag`. Aucun SQL, droit ou donnée métier modifié. Référence V1 `96744b6` préservée.

## Défauts reproduits et correction

Sous WebKit à 375 px, les filtres occupaient un cadre de 44 px alors que leur contenu mesurait 87 px : le premier produit était recouvert. La barre d’enregistrement atteignait environ 245 px, avec des textes compressés. Des placements de grille pour tablette restaient appliqués sur téléphone.

Une présentation limitée aux smartphones en portrait (600 px maximum) organise chaque produit : nom entier, référence/quantité/prix, température et emballage à portée de doigt. La référence catalogue conserve un accès compact à sa carte et ses actions ; les détails s’ouvrent toujours au toucher. Les compteurs ont leur propre espace au-dessus de la liste. La fiche est le seul conteneur de défilement du travail ; la barre « Brouillon / Terminer la réception » mesure 54 px dans les deux formats testés. Un espace de fin adapté à la hauteur de la fiche permet de garder le dernier produit au même endroit lorsqu’une remarque est repliée.

Un défaut tactile a aussi été reproduit : le pont mobile créait un clic synthétique au `pointerup`, puis le clic natif de WebKit pouvait rouvrir le champ de température sous le pavé fermé. Trace obtenue : `temperature-ok` synthétique, puis `sheet-temperature` natif. Le pavé et ses boutons d’ouverture utilisent maintenant le clic natif comme seul propriétaire, avec le marqueur d’exclusion déjà prévu par l’application. Les anciens outils mobiles ne sont pas modifiés.

## Vérifications

Application complète, SDK réel, WebKit 27.2 en émulation tactile, 375 × 812 et 390 × 844. Auth, RPC et stockage HTTP simulés, réception fictive de 29 produits, original fictif, aucun appel IA.

- Chaque produit, du premier au 29e, et ses trois cibles de contrôle sont accessibles au-dessus de la barre ; pas de débordement horizontal ni de défilement de la page extérieure.
- Compteurs séparés ; noms longs entièrement lisibles ; boutons de barre sur une seule ligne et cibles de 44 px minimum.
- Mesures `3,5`, `−18`, `0 °C`, Oui puis Non, remarque : produit maintenu à sa place, y compris au dernier article lorsque la remarque disparaît. Une température vide reste distincte de zéro.
- Sauvegarde/reprise du brouillon : 29 lignes, températures, emballages, remarques et original conservés, sans scan.
- À 1024 × 768 : grille tablette à trois colonnes, police et libellé « Garder en brouillon » conservés.

Rapport : `docs/tests/reception-smartphone-20261208.json`. Captures réelles de cette interface sur données fictives : `docs/captures/reception-smartphone-20261208.jpg`.

Les captures ont été inspectées visuellement, notamment les cibles Oui/Non et le dernier nom long. Ce n’est pas un essai sur iPhone/iPad physique. Le bon METRO réel n’a été ni ouvert, ni modifié, ni rescanné.
