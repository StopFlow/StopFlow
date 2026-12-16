# StopFlow V1 · Guide du pilote

**Mis à jour le 16 décembre 2026.** Commencer par [MEMOIRE_STOPFLOW.md](../../MEMOIRE_STOPFLOW.md) pour retrouver le fonctionnement de L’Union, les points de reprise du code et les problèmes encore ouverts.

> **Le pilote contient des données réelles.** Les réservations importées de Zenchef coexistent avec les réservations locales. Le libellé historique « Données fictives » du manifeste et les anciens jeux d’essai ne décrivent plus le contenu de la base. Ne jamais charger les fixtures, rejouer les migrations installées ou réinitialiser cette base pour des tests.

## Cible de travail

- Branche `pilot/stopflow-v1-20261117` du dépôt `StopFlow/StopFlow`.
- [Adresse stable du pilote](https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app/) sur Vercel, projet `stopflow-app`.
- Seul backend autorisé pour le pilote, `https://mmrdpyhoawwoplbzqwag.supabase.co`.
- Référence historique du plan R3, `e160453537460c5b05e501d68d2376724b030317`.

La synchronisation Zenchef est une tâche externe. Sa configuration et le plan de salle ne sont pas à modifier pour livrer une correction d’interface.

## Construction de l’aperçu

Utiliser Node.js 22 ou plus récent. La commande `node scripts/build-pilot.cjs` produit `.stopflow-dist`. Sur Vercel, le script exige `VERCEL_ENV=preview`. Conserver les protections d’accès et la séparation des environnements. Ne pas promouvoir cet aperçu en production.

| Paramètre | Usage |
| --- | --- |
| `STOPFLOW_ENVIRONMENT` | `development` |
| `STOPFLOW_SUPABASE_URL` | URL exacte du seul projet pilote |
| `STOPFLOW_SUPABASE_PUBLIC_KEY` | Clé publique du projet pilote |
| `STOPFLOW_APP_ORIGINS` | Liste JSON, `[]` en configuration minimale. Le build ajoute les origines prévues par le pilote. |
| `STOPFLOW_VERCEL_PROJECT_ID` | Identifiant du projet Vercel vérifié |
| `VERCEL_GIT_COMMIT_SHA` | Révision du code utilisée en priorité |
| `STOPFLOW_PILOT_COMMIT` | Révision de repli quand Vercel ne fournit pas le SHA Git |

Le build remplace le profil historique et limite les connexions du navigateur au backend autorisé. Aucune clé serveur, session ou identité de connexion dans le frontend. Une connexion Vercel peut précéder la connexion employé. Conserver cette protection lors des essais.

### Vérifier la version

Dans [pilot-release.json](https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app/pilot-release.json), comparer `pilot_commit` au déploiement Vercel qui porte l’adresse stable. `source_commit` et `r3_reference` désignent la base historique R3. Le champ `edition` seul ne permet pas de dater les derniers correctifs.

Le [manifeste de livraison](../../tools/pilot/touch-release.json) recense les empreintes des fichiers source contrôlés (66 au 16 décembre). Le build publie également les empreintes des fichiers distribués et du SDK. Lorsqu’un fichier suivi change volontairement, examiner le diff et le [script d’actualisation](../../scripts/refresh-pilot-touch.cjs) avant de renouveler ses empreintes. Examiner tout écart inattendu. Les fichiers Markdown ne font pas partie de cette liste.

Le contrôle tactile du build est activé avec `STOPFLOW_TOUCH_UI_CHECK=1`. Il utilise des réponses serveur simulées. Distinguer ce contrôle d’une connexion réelle et d’un essai sur appareil physique.

## iPhone, iPad et installation

Le build conserve le service worker et le manifeste. Il produit les icônes PNG de 180, 192 et 512 px. Le lien Apple Touch pointe vers le fichier statique de 180 px. Le QR `pilot-install.svg` ouvre l’accueil et `pilot-inscription.svg` ouvre la demande d’accès. Une installation existante doit rester sur l’adresse stable.

Vérifier sur téléphone en portrait et iPad en paysage le bandeau, les zones tactiles et l’accès à la dernière ligne. Les tests de paquet ne valident pas à eux seuls l’installation physique.

## Informations privées

Conserver hors de Git les éléments locaux de `.pilot-private`, les reçus Auth, les identifiants, les configurations privées et les lanceurs qui en dépendent. Ne jamais transmettre un jeton ou une clé dans une conversation. Le build ne doit ni créer des comptes, ni appliquer des migrations, ni donner des droits.

## Archives des essais de novembre 2026

Le jeu d’essai initial comportait deux salles, huit tables et dix réservations fictives, avec les identifiants et positions R3. Il fonctionnait alors sans connexion Zenchef. Ce jeu sert uniquement de référence pour une simulation isolée.

Le reçu privé `PASS_AUTH_HTTP_PILOTE` relevait une connexion Auth réelle, une lecture des réservations, l’envoi puis la relecture d’un retour utilisateur et la fermeture de session. L’accueil et la carte Réservations avaient été testés en simulation. Ces constats historiques ne vérifient pas l’état actuel de la tablette.

### Connexion du pilote · 20 novembre 2026

Référence avant correctif `e1ec098`. La page réelle démarre dans des profils
neufs Chromium 156 et WebKit 27.2 avec le SDK CDN 2.119.2. Cela ne démontre
pas la cause réseau précise sur l’iPadOS 26.6 signalé. En cas de SDK absent ou d’échec de l’initialisation, le client restait nul et le bouton de connexion demeurait actif. L’interface affichait ensuite un message générique avant tout envoi Auth.

Le SDK officiel 2.119.2 est désormais téléchargé au build seulement, contrôlé
par SHA-512 pour l’archive npm et SHA-256 pour le fichier UMD, puis servi par
le même domaine que l’application. Aucun script npm n’est exécuté. Les
références sont dans `tools/pilot/supabase-sdk.json`. Un écart refuse le build.
La licence accompagne le fichier distribué.

Le bouton reste désactivé pendant la préparation. Les échecs distinguent
chargement, délai, format, initialisation et vérification de session. Le code
technique, la phase et le type d’exception sont affichés sans message brut,
identifiant, clé ni jeton. Réessayer conserve les champs, déduplique les
préparations et ne renvoie aucun identifiant automatiquement. Le client
initialisé est aussi partagé avec les extensions historiques.

`tests/pilot-auth-startup-browser.cjs` charge la page complète et le SDK réel,
sans injecter de client. Les douze cas sous Chromium et WebKit couvrent le démarrage
normal, SDK retardé, refusé, invalide, expiré et exception d’initialisation,
avec reprise et conservation de la saisie. Seules les réponses HTTP de
connexion sont simulées. Aucun compte ni mot de passe réel n’est utilisé.
Vérifier le rapport du build concerné avant de conclure à l’exécution du test Chromium.

Éditeur tactile, bouton œil, plan, RPC, données et droits sont conservés.
L’essai physique Safari et application installée sur iPadOS 26.6 reste
distinct et non confirmé. Aucune modification du compte n’est requise.
