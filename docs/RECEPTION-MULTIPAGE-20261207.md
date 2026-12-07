# Réception marchandises — scan IA de toutes les pages

Branche : `pilot/stopflow-v1-20261117`. Base préservée : `3deb97cb443e34518bf7551d5b5b408f4ea18cf3`, descendante du pilote Bugs & idées. Référence V1 `96744b6` inchangée.

## Cause et correction

Dans l’aperçu d’un document enregistré, le bouton « Scanner avec l’IA » lançait `ai-retry`, limité à la photo affichée (`onlyFile`). Le chemin de réutilisation était lui aussi limité à cette photo. Une lecture valide de totaux (zéro article) restait traitée comme une page manquante.

Le bouton principal lance maintenant `ai-scan` sur tous les originaux, dans l’ordre des pages. Il réutilise les lectures compatibles avec leur empreinte et orientation, y compris les pages de totaux déjà analysées et les lectures classiques. Les pages encore non lues passent par le même serveur IA, ses droits, son budget et ses identifiants idempotents. Les relances explicites d’une page restent séparées et confirmées.

Chaque page est sauvegardée avant de passer à la suivante. Une interruption conserve donc les résultats déjà obtenus et les contrôles humains. Les rapprochements de rescan, les refus de version et les résultats incertains gardent leurs protections.

Une page de totaux valide n’empêche plus la création de la fiche si une autre page contient des articles. Si toutes les pages lues sont sans articles, le message est : « Ajoutez une photo de la page où figurent les articles. » Une erreur technique conserve un message distinct.

## Vérifications acquises

- `tests/receipt-multipage.cjs` : PASS, 7 groupes sur les vrais modules, transports simulés : deux pages avec totaux affichés, dix appuis concurrents, réutilisation, contrôles conservés, reprise d’une ancienne lecture des totaux, zéro article, sauvegarde intermédiaire avant une interruption, anciennes lectures classiques/bacs, identifiant conservé après réponse incertaine.
- `tests/receipt-retry-state.cjs` : PASS, 12 contrôles liés à la reprise et aux saisies.
- `tests/receipt-reuse-model.cjs` : PASS, rapprochements et conservation des corrections/contrôles.
- Application complète en Chromium 156.0.8078.4 et WebKit 27.2 à 1024 × 768 : PASS, 4 parcours dans chaque moteur. Page 2 des totaux affichée au départ ; 3 articles fictifs de la page 1 relus dans l’ordre ; une seule réception. Température 3,5 °C et emballage retrouvés après sauvegarde/réouverture ; aucune analyse supplémentaire lors de la réutilisation. Ancien résultat serveur récupéré sans appel fournisseur. Deux pages de totaux seules : message attendu, aucune fiche vide ni relance.
- Le navigateur et le gestionnaire HTTP/validation/préparation d’image sont réels ; Auth, RPC, stockage et fournisseur OpenAI sont simulés. Le test est exécuté sans réseau externe après la préparation des dépendances.

Rapport navigateur : `docs/tests/reception-multipage-20261207.json`.

Aucun scan payant n’a été lancé. Le bon METRO réel, ses deux photos et ses saisies n’ont pas été ouverts ni modifiés pendant ces tests. Aucun SQL, droit ou catalogue n’est modifié par cette livraison. L’essai physique iPad et la lecture réelle du bon METRO restent à constater, sans en annoncer le succès.
