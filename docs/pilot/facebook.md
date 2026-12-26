# Facebook dans Relation client

Le pilote permet à chaque administrateur actif de consulter à la demande les avis et les commentaires de la Page du restaurant. Chaque compte possède sa propre autorisation. Les droits d’un responsable ou d’un employé ne suffisent pas. L’aperçu ne crée aucun dossier et ne transmet rien à un service d’IA.

## Première connexion

1. Dans l’application Meta de développement, vérifier la configuration Facebook Login for Business avec jeton utilisateur et les droits `pages_show_list`, `pages_read_engagement` et `pages_read_user_content`. Utiliser un profil habilité dans l’application Meta et sur la Page.
2. Dans les paramètres de Facebook Login for Business, enregistrer cette URI de redirection OAuth valide, sans barre finale.

   `https://mmrdpyhoawwoplbzqwag.supabase.co/functions/v1/stopflow-facebook-retour`

3. Dans les secrets des fonctions Supabase du projet pilote, créer `STOPFLOW_FACEBOOK_APP_SECRET` avec la clé secrète de l’application Meta. La valeur reste côté serveur. Ne la copier ni dans une discussion, ni dans Git, ni dans le frontend.
4. Sur l’[adresse stable du pilote](https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app/), ouvrir **Relation client → Paramètres → Connexions**. Sur téléphone, l’onglet s’appelle **Réglages**. Si nécessaire, cliquer sur **Vérifier la connexion**. Cliquer sur **Connecter Facebook**, puis **Continuer sur Facebook**.
5. Dans le nouvel onglet, autoriser uniquement la Page voulue. Aller jusqu’au message qui invite à fermer l’onglet. Revenir dans StopFlow et cliquer sur **Vérifier le retour**. Contrôler le nom renvoyé par Meta et le numéro, puis cliquer sur **Associer cette Page** avant l’heure indiquée. Un refus, une ambiguïté ou un droit de lecture manquant empêche l’association.
6. Cliquer sur **Lire les avis et commentaires**. Vérifier séparément les deux listes. Un avertissement dans une liste indique un accès incomplet ou une erreur du fournisseur. Une liste vide signifie que l’API a répondu sans renvoyer d’élément.

L’aperçu est limité à 10 recommandations et 20 commentaires, parmi les 10 derniers commentaires de chacune des 5 dernières publications renvoyées. Les auteurs, leurs identifiants et les pièces jointes sont exclus. Les textes eux-mêmes peuvent contenir des informations personnelles. L’aperçu s’efface en quittant l’écran ou en masquant l’onglet. La consultation n’entraîne aucune publication, réponse ou suppression sur Facebook.

## Si la demande reste en attente

La demande dure dix minutes, confirmation comprise. StopFlow affiche l’heure limite de Bruxelles fournie par le serveur. Revenir dans l’onglet ou cliquer sur **Actualiser** vérifie l’état de la demande sans prolonger le délai. Si le navigateur est resté ouvert, StopFlow vérifie aussi son état à l’échéance. Ces vérifications n’interrogent pas Facebook.

- **En attente** indique que StopFlow attend encore la réponse. Utiliser **Continuer sur Facebook** ou terminer dans l’onglet déjà ouvert. Si le lien a disparu après un rechargement et que l’onglet Facebook est fermé, annuler la demande puis recommencer.
- **Retour reçu** indique que la réponse est arrivée. Cliquer sur **Vérifier le retour**, puis vérifier la Page avant de l’associer.
- Si la demande a expiré, cliquer sur **Connecter Facebook** pour obtenir un nouveau lien. Fermer tout ancien onglet d’autorisation.

## Vérification de la Page

Dans **Meta Business Suite → Paramètres → Comptes → Pages**, sélectionner la Page du restaurant. Comparer le numéro sous son nom avec celui de StopFlow. Les identifiants de l’application, de la configuration et du portefeuille sont distincts.

Quand le numéro a été vérifié et renseigné côté serveur, le connecteur interroge directement cette Page avec le jeton utilisateur. Si le jeton de Page manque ou que la requête directe est indisponible, il vérifie aussi la liste des Pages accessibles. Seul le numéro enregistré est accepté, même en cas d’homonymie. Une erreur de session ou de quota interrompt la demande. Le nom renvoyé par Meta est affiché avant confirmation, puis mis à jour à la confirmation.

Si la liste est vide ou si Facebook ne fournit aucun jeton de Page, vérifier dans Meta les accès du profil à la Page et les autorisations de l’intégration StopFlow. Ne pas élargir les droits à toutes les Pages. Après un échec, reprendre depuis **Connecter Facebook** car le code de retour est à usage unique.

## Déploiement et exploitation

- La migration `20261226132810_stopflow_facebook_lecture` complète `20261226102740_stopflow_relation_client` dans le schéma privé. Le paramétrage de la ligne unique de `rc_fb_config` est séparé du code public. Il contient l’identifiant d’application, l’identifiant de configuration et le nom attendu de la Page. Privilégier le numéro vérifié dans `pinned_page` avant la première connexion. S’il est absent, une seule correspondance au nom attendu est admise et la première confirmation fixe le numéro. Le navigateur ne peut pas choisir le numéro interrogé.
- Déployer les deux fonctions et leurs sources `_shared` sur Supabase de développement. `stopflow-facebook` exige le JWT et vérifie l’origine, la session active, l’identité et les droits avec la politique de Relation client. Seul `stopflow-facebook-retour` accepte un retour public, protégé par un état aléatoire à usage unique. Il ne consulte pas Graph et ne crée aucune association.
- L’échange du code, la vérification des droits et la recherche de la Page se déroulent sur le serveur. Les seuls appels Graph en écriture HTTP sont les échanges OAuth. Les appels métier utilisent GET avec des champs limités. Le code transitoire et le jeton de Page sont chiffrés. Le jeton utilisateur ne persiste pas. Les demandes expirées sont ignorées et purgées au prochain appel de gestion autorisé. Aucun texte Facebook n’est enregistré en base.
- **Déconnecter de StopFlow** retire le jeton et les demandes du compte courant. Retirer également l’autorisation côté Meta si une révocation complète est souhaitée. L’identifiant de Page reste fixé pour éviter une substitution. Un changement de Page nécessite un contrôle explicite. Après rotation de la clé Meta, déconnecter et réassocier les comptes concernés.
- Pour interrompre la connexion, retirer le secret du projet de développement. Le traitement des dossiers manuels demeure disponible. Pour revenir à l’interface précédente, annuler le commit sur la branche pilote. Ne pas réinitialiser la base du restaurant.

## Tests reproductibles

Utiliser une instance PostgreSQL 17 jetable en boucle locale. Définir `STOPFLOW_RC_LOCAL_TEST=1`, `PGPORT` et `PGUSER` comme dans les tests Relation client. Installer les dépendances des tests en dehors du paquet livré, notamment `pg`, `postgres@3.4.7`, `@types/node`, Deno 2, Playwright et ses navigateurs.

- `node tests/facebook-local.cjs` applique les migrations sur une base temporaire, vérifie les protections des trois tables et appelle le gestionnaire réel avec un transport Meta et une validation JWT simulés. Le processus Deno ne peut contacter que la base locale.
- `node tests/relation-client-db.cjs` contrôle les dossiers et les droits sur quatre profils fictifs.
- `node tests/relation-client-browser.cjs` utilise une compilation de test avec le SDK local, des comptes fictifs et une interception réseau. Les scénarios couvrent la configuration, les erreurs, le retour, le choix de Page, l’affichage du texte non fiable et la déconnexion.
- `node tests/pilot-release.cjs` contrôle le paquet Vercel. Sur le déploiement, vérifier à part l’origine CORS, le rejet des requêtes sans session et le refus des retours sans état. Ces contrôles ne valident pas les autorisations réelles de Facebook.
