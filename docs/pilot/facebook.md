# Facebook dans Relation client

Le pilote permet à chaque administrateur actif de consulter à la demande les avis et les commentaires de la Page du restaurant. Chaque compte possède sa propre autorisation. Les droits d’un responsable ou d’un employé ne suffisent pas. L’aperçu ne crée aucun dossier et ne transmet rien à un service d’IA.

## Première connexion

1. Dans l’application Meta de développement, vérifier la configuration Facebook Login for Business avec jeton utilisateur et les droits `pages_show_list`, `pages_read_engagement` et `pages_read_user_content`. Utiliser un profil habilité dans l’application Meta et sur la Page.
2. Dans les paramètres de Facebook Login for Business, enregistrer cette URI de redirection OAuth valide, sans barre finale.

   `https://mmrdpyhoawwoplbzqwag.supabase.co/functions/v1/stopflow-facebook-retour`

3. Dans les secrets des fonctions Supabase du projet pilote, créer `STOPFLOW_FACEBOOK_APP_SECRET` avec la clé secrète de l’application Meta. La valeur reste côté serveur. Ne la copier ni dans une discussion, ni dans Git, ni dans le frontend.
4. Sur l’[adresse stable du pilote](https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app/), ouvrir **Relation client → Paramètres → Intégrations**. Sur téléphone, l’onglet s’appelle **Réglages**. Si nécessaire, cliquer sur **Vérifier la connexion**. Cliquer sur **Connecter Facebook**, puis **Continuer sur Facebook**.
5. Dans le nouvel onglet, autoriser uniquement la Page voulue. Aller jusqu’au message qui invite à fermer l’onglet. Revenir dans StopFlow et cliquer sur **Vérifier le retour**. Contrôler le nom renvoyé par Meta et le numéro, puis cliquer sur **Associer cette Page** avant l’heure indiquée. Un refus, une ambiguïté ou un droit de lecture manquant empêche l’association.
6. Quand le badge indique **Connecté**, conserver la connexion. Les raccourcis **Lire les avis** et **Lire les commentaires** mènent aux onglets correspondants.

## Lire les retours dans Relation client

Dans **Vue d’ensemble**, cliquer une première fois sur **Actualiser Facebook**. Le même bouton figure dans **Paramètres → Intégrations → Facebook** et dans le lecteur. Ouvrir la Vue d’ensemble rappelle les compteurs datés du dernier relevé, sans consulter Meta. Une Page associée reste connectée lors du changement d’onglet.

- La carte distingue les retours **À traiter**, **Ignorés**, **Traités** et, si nécessaire, **À vérifier**. Un clic sur un compteur ouvre la liste filtrée. Ces nombres concernent les retours accessibles lors de la dernière lecture. Ils sont indépendants des dossiers ouverts de l’équipe.
- Après actualisation, la vue affiche les retours **À traiter** en trois colonnes, ou trois onglets sur téléphone et tablette. **Avis** regroupe les notes sur cinq et les avis sans choix explicite. **Recommandations** reçoit les choix positifs ou négatifs sans note. **Messages** regroupe les commentaires publics. Un même retour reste dans une seule colonne. Le badge identifie sa plateforme.
- La navigation entre **Vue d’ensemble**, **Avis** et **Messages** réutilise la lecture visible. **Actualiser les dossiers** reste réservé au travail interne. Aucun minuteur ne synchronise les contenus sociaux.
- Dans **Intégrations**, les filtres **Toutes**, **Installées** et **À venir** séparent les services. Seul Facebook dispose ici d’une actualisation active. Les cartes des autres fournisseurs présentent les prérequis, sans connexion ni extraction.
- **Fil chronologique** mêle avis et commentaires du plus récent au plus ancien, en heure de Bruxelles. **Avis** distingue les recommandations positives, négatives et sans choix connu. Le texte peut exprimer une opinion différente du choix Facebook.
- **Messages** affiche les commentaires publics par date décroissante de publication, puis du commentaire. Si la date de la publication est absente, celle du commentaire sert de repère. Les conversations privées Messenger restent séparées.
- **Tout**, **Avis** et **Commentaires** réutilisent la même lecture quand le lecteur est ouvert. Le serveur impose cinq secondes entre deux lectures. Le lecteur annonce les données partielles. Un tiret remplace le nombre d’une liste indisponible.
- **Ignorer** retire le retour de la file à traiter. **Déjà traité** permet de noter une réponse faite ailleurs. Ces deux choix sont partagés entre les administrateurs de la Page et réversibles avec **Remettre à traiter**. Ils ne masquent et ne suppriment aucun contenu sur Facebook. Les réponses déjà publiées hors de StopFlow ne sont pas détectées automatiquement.
- Changer d’onglet dans le navigateur masque les retours et le brouillon. Une fois la lecture terminée, cet onglet peut les restituer pendant les dix minutes qui suivent la lecture. Au retour, StopFlow vérifie la session, les droits et la Page sans demander de contenu à Facebook et sans solliciter l’IA. Aucun texte n’est écrit dans le stockage du navigateur.
- Une réponse déjà relue revient dans l’éditeur sans la confirmation. Il faut la relire et la valider à nouveau. Si un envoi est en cours, vérifier le fil avant toute nouvelle action. Aucun envoi ne se relance au retour.
- **Dossiers**, la sortie du lecteur, la fermeture du module ou le rechargement de la page effacent les textes et les brouillons temporaires. Pour relire, utiliser **Actualiser Facebook**, **Lire les avis**, **Lire les commentaires** ou un compteur de lecture. **Nouveau** ouvre la saisie manuelle sans recopier de texte du client.

La fenêtre couvre jusqu’à 10 avis et 20 commentaires, parmi les 10 derniers commentaires de chacune des 5 dernières publications renvoyées. Les auteurs, leurs identifiants et les pièces jointes sont exclus. Les textes eux-mêmes peuvent contenir des informations personnelles. Les compteurs peuvent changer quand de nouveaux retours remplacent les plus anciens dans cette fenêtre.

## Préparer une réponse avec l’IA

1. Dans **Vue d’ensemble**, **Avis** ou **Messages**, ouvrir le retour avec **Répondre** ou **Préparer une réponse**. Cette étape reste possible avec une Page en lecture seule.
2. Contrôler les détails reconnus. Le style par défaut **Direction · je** écrit à la première personne et signe « La direction de L’Union ». Les styles **Chaleureux**, **Court** et **Professionnel** utilisent « nous » pour parler au nom de l’équipe. Cliquer sur **Générer une réponse par IA**. Confirmer la réservation sur le budget. On peut aussi écrire soi-même, sans utiliser le service.
3. Corriger le texte proposé, en particulier si l’analyse est approximative. **Générer une autre réponse** demande un nouvel essai en variant l’angle, sans transmettre le brouillon précédent. **Rétablir mon texte** récupère le texte précédent dans la même fenêtre. Un échec de génération préserve le texte saisi.
4. Pour retoucher son propre brouillon, cliquer sur **Corriger mon texte par IA**. Relire le brouillon pour enlever noms, coordonnées et citations du client. Après accord, le modèle reçoit le texte rédigé par l’opérateur. Il n’obtient ni avis en pièce jointe, ni référence de retour, ni profil client. L’écran conserve l’original à côté de la proposition. **Garder mon texte** ou **Appliquer la correction** est obligatoire avant la relecture. **Rétablir mon texte** permet de revenir en arrière.
5. Les contrôles de correction rejettent notamment les changements de chiffres, les réécritures importantes et certaines inversions de sens. Ils ne détectent pas tous les changements de signification. Vérifier les noms et le fond avant d’utiliser une proposition.
6. Si le droit de réponse manque, **Gérer les droits Facebook** ouvre les réglages. Avec un brouillon, StopFlow propose de le copier dans le presse-papiers de l’appareil au préalable. En cas d’échec, le texte reste dans l’éditeur. L’ouverture des réglages ne demande aucun droit à Meta.

**Contrôle du brouillon.** Le serveur vérifie notamment les formulations culpabilisantes, les excuses pour un message, le ton et les détails associés aux produits. Si le texte échoue à ces contrôles, une **Proposition maison** peut prendre le relais sans deuxième appel payant. Ce texte est assemblé localement à partir des observations reconnues. Les contenus refusés par les contrôles de sécurité, les pannes de service et les erreurs de budget conservent le brouillon précédent. La relecture humaine reste indispensable. Aucune réponse n’est publiée par la génération.

Le serveur du pilote extrait une tonalité et jusqu’à quatre observations précises ou, à défaut, jusqu’à quatre thèmes généraux. Par exemple, la température d’une boisson et l’appréciation d’une autre sont traitées séparément. Il privilégie la formulation de l’avis quand elle contredit la recommandation. Lors de la génération, les données client transmises à OpenAI se limitent à ces catégories prédéfinies. Le style et le choix de tutoyer ou de vouvoyer complètent la consigne. Ce parcours exclut l’avis original, les noms, les références Facebook, les notes internes et la saisie de la direction. La correction suit le parcours distinct décrit ci-dessus. La signature est ajoutée localement. Le vouvoiement et la signature sont proposés par défaut. Les consignes « tutoyer » et « sans signature » permettent de les adapter.

**Paramètres → Coûts et alertes** affiche une réservation forfaitaire de 0,01 $ US par essai accepté par le serveur, y compris si le prestataire ne répond pas. Ce compteur prudent est distinct de la facture du prestataire. La limite mensuelle, partagée entre administrateurs et calculée à Bruxelles, est réglable de zéro à cinq dollars. Zéro coupe les générations et les corrections. Aucune relance automatique et aucune publication pendant la génération.

## Publier sous l’avis ou le commentaire

Les associations existantes conservent la lecture seule. La publication exige le droit StopFlow `publish` et une autorisation distincte pour le compte courant.

1. Vérifier que la configuration Facebook Login for Business prévue pour les réponses permet les droits de lecture et `pages_manage_engagement`. Sur la Page déjà associée, le connecteur exige une tâche de modération explicite, `MODERATE` ou `PROFILE_PLUS_MODERATE`. Il vérifie la Page directement puis, si nécessaire, la même Page dans `/me/accounts`. La gestion du portefeuille ou des messages ne suffit pas. En cas de refus, la connexion de lecture existante est conservée.
2. Dans **Paramètres → Intégrations → Facebook**, cliquer sur **Demander le droit de répondre**, puis **Continuer sur Facebook**. Autoriser uniquement la Page habituelle. Revenir au même onglet et cliquer sur **Vérifier le retour**. Contrôler le nom et le numéro de Page avant **Activer les réponses**.
3. Pour une cible autorisée, écrire puis cliquer sur **Relire ma réponse**. Vérifier le retour, la Page et le texte final. Cocher la confirmation et cliquer sur **Publier sur Facebook**. Une modification nécessite une nouvelle relecture. Le délai de validation est de deux minutes dans la limite de dix minutes après la lecture.
4. Si Facebook ne confirme pas la possibilité de répondre, **Copier la réponse** avant **Ouvrir Facebook**. Après publication manuelle, revenir sur le retour et le marquer **Déjà traité**.

Pour un avis ou une recommandation, la lecture de `/{page}/ratings` doit fournir un fil unique via `open_graph_story.id`. À la relecture puis à l’envoi, le serveur recherche cet avis sur la même Page, contrôle son empreinte et exige `summary.can_comment` égal à vrai sur le fil. L’envoi utilise `/{story}/comments`. Aucune écriture sur `/ratings`. Si le champ manque ou si l’autorisation n’est pas confirmée, la copie reste possible. L’existence d’un avis dans la liste ne garantit pas la possibilité de publier une réponse.

Pour un commentaire, le serveur vérifie le rattachement à la publication, son contenu et la permission de répondre. Une seule réponse confirmée par cible est possible dans StopFlow. Avant l’envoi, le serveur contrôle aussi la session, la Page, les droits et le texte validé. Une modification de la cible bloque l’envoi. En cas de résultat incertain, vérifier le fil Facebook et le classement **À vérifier**. Le serveur bloque un deuxième envoi pour éviter un doublon.

## Si la demande reste en attente

Une extension de droits ne retire pas l’association en lecture. Pendant la demande, **Actualiser Facebook** reste disponible. **Reporter l’activation** annule seulement la demande. Après expiration d’une extension, la lecture précédente reste disponible. En cas de doute, vérifier le statut avant de relancer une demande. Ne jamais déconnecter la Page pour résoudre cette attente.

La demande dure dix minutes, confirmation comprise. StopFlow affiche l’heure limite de Bruxelles fournie par le serveur. Revenir dans l’onglet ou cliquer sur **Actualiser les dossiers** vérifie l’état de la demande sans prolonger le délai. Si le navigateur est resté ouvert, StopFlow vérifie aussi son état à l’échéance. Ces vérifications n’interrogent pas Facebook.

- **En attente** indique que StopFlow attend encore la réponse. Utiliser **Continuer sur Facebook** ou terminer dans l’onglet déjà ouvert. Si le lien a disparu après un rechargement et que l’onglet Facebook est fermé, annuler la demande puis recommencer.
- **Retour reçu** indique que la réponse est arrivée. Cliquer sur **Vérifier le retour**, puis vérifier la Page avant de l’associer.
- Si la première association a expiré, cliquer sur **Connecter Facebook** pour obtenir un nouveau lien. Fermer tout ancien onglet d’autorisation.

## Vérification de la Page

Dans **Meta Business Suite → Paramètres → Comptes → Pages**, sélectionner la Page du restaurant. Comparer le numéro sous son nom avec celui de StopFlow. Les identifiants de l’application, de la configuration et du portefeuille sont distincts.

Quand le numéro a été vérifié et renseigné côté serveur, le connecteur interroge directement cette Page avec le jeton utilisateur. Si le jeton de Page manque ou que la requête directe est indisponible, il vérifie aussi la liste des Pages accessibles. Seul le numéro enregistré est accepté, même en cas d’homonymie. Une erreur de session ou de quota interrompt la demande. Le nom renvoyé par Meta est affiché avant confirmation, puis mis à jour à la confirmation.

Si la liste est vide ou si Facebook ne fournit aucun jeton de Page, vérifier dans Meta les accès du profil à la Page et les autorisations de l’intégration StopFlow. Ne pas élargir les droits à toutes les Pages. Après un échec, reprendre depuis **Connecter Facebook** car le code de retour est à usage unique.

## Déploiement et exploitation

- La migration `20261226132810_stopflow_facebook_lecture` complète `20261226102740_stopflow_relation_client` dans le schéma privé. Le paramétrage de la ligne unique de `rc_fb_config` est séparé du code public. Il contient l’identifiant d’application, l’identifiant de configuration et le nom attendu de la Page. Privilégier le numéro vérifié dans `pinned_page` avant la première connexion. S’il est absent, une seule correspondance au nom attendu est admise et la première confirmation fixe le numéro. Le navigateur ne peut pas choisir le numéro interrogé.
- Appliquer ensuite `20261226184907_stopflow_facebook_reponses` sur le pilote. Elle ajoute deux colonnes facultatives ou désactivées par défaut et les tables privées `rc_fb_replies` et `rc_fb_overview`. Les classements portent sur des empreintes de cibles de la Page. Le dernier relevé par administrateur contient une date, les totaux, un indicateur de lecture partielle et au maximum 30 empreintes. Il disparaît à la déconnexion. Les statuts partagés restent pour éviter un nouvel envoi après reconnexion.
- Appliquer ensuite `stopflow_facebook_brouillons`. Seules la référence de demande, la référence de l’administrateur, la période et l’heure de réservation entrent dans la table privée `rc_fb_ai_slots`. Le verrou sur `rc_config` sérialise les réservations. Aucun changement de plafond ou d’autorisation Facebook.
- La route Vercel `/api/facebook-draft` est réservée à l’origine du pilote, en preview sur la branche pilote. Elle utilise les paramètres Supabase du pilote et les secrets serveur existants `STOPFLOW_AI_LEDGER_TOKEN` et `OPENAI_API_KEY`. La fonction de développement valide la preuve du serveur, la référence de lecture, la session, les droits et le budget avant tout appel à l’API Responses (`gpt-5.4-mini`, `store: false`). Définir `STOPFLOW_FACEBOOK_AI` à `disabled` et redéployer pour couper la route.
- Pour une configuration de réponse séparée, renseigner `STOPFLOW_FACEBOOK_REPLY_CONFIG_ID` sur le serveur. Sinon la demande d’extension utilise la configuration enregistrée. Un identifiant de configuration ne garantit aucun droit. Pour suspendre les envois et les nouvelles autorisations de réponse, définir `STOPFLOW_FACEBOOK_PUBLIC_REPLIES` à `disabled`.
- Déployer les deux fonctions et leurs sources `_shared` sur Supabase de développement. `stopflow-facebook` exige le JWT et vérifie l’origine, la session active, l’identité et les droits avec la politique de Relation client. Seul `stopflow-facebook-retour` accepte un retour public, protégé par un état aléatoire à usage unique. Il ne consulte pas Graph et ne crée aucune association.
- L’échange du code, la vérification des droits et la recherche de la Page se déroulent sur le serveur. La lecture utilise GET avec des champs limités. Hors échanges OAuth, seule l’action `reply_publish` peut transmettre un POST Graph sur le fil exact de l’avis ou du commentaire validé. Le navigateur ne fournit jamais d’identifiant cible libre. Le code transitoire et le jeton de Page sont chiffrés. Le jeton utilisateur ne persiste pas. Les demandes expirées sont ignorées et purgées au prochain appel de gestion autorisé. Aucun texte Facebook n’est enregistré en base.
- **Déconnecter de StopFlow** retire le jeton et les demandes du compte courant. Retirer également l’autorisation côté Meta si une révocation complète est souhaitée. L’identifiant de Page reste fixé pour éviter une substitution. Un changement de Page nécessite un contrôle explicite. Après rotation de la clé Meta, déconnecter et réassocier les comptes concernés.
- Pour interrompre la connexion, retirer le secret du projet de développement. Le traitement des dossiers manuels demeure disponible. Pour revenir à l’interface précédente, annuler le commit sur la branche pilote. Ne pas réinitialiser la base du restaurant.

## Tests reproductibles

Utiliser une instance PostgreSQL 17 jetable en boucle locale. Définir `STOPFLOW_RC_LOCAL_TEST=1`, `PGPORT` et `PGUSER` comme dans les tests Relation client. Installer les dépendances des tests en dehors du paquet livré, notamment `pg`, `postgres@3.4.7`, `@types/node`, Deno 2, Playwright et ses navigateurs.

- `node tests/facebook-proofread.cjs` couvre la correction, la préservation des chiffres et de la formulation, les refus et les erreurs avec un service simulé.
- `node tests/facebook-draft.cjs` vérifie le consentement, le filtrage des données et la gestion des refus avec un modèle simulé.
- `node tests/facebook-local.cjs` applique les migrations sur une base temporaire, vérifie les protections des tables privées et les transitions de classement et de publication et appelle le gestionnaire réel avec un transport Meta et une validation JWT simulés. Le processus Deno ne peut contacter que la base locale.
- `node tests/relation-client-db.cjs` contrôle les dossiers et les droits sur quatre profils fictifs.
- `node tests/relation-client-browser.cjs` utilise une compilation de test avec le SDK local, des comptes fictifs, une origine en boucle locale et des fournisseurs simulés sous le domaine réservé `.invalid`. Les remplacements d’hôtes sont limités aux réponses du banc de test. Les scénarios couvrent la configuration, les erreurs, le retour, le choix de Page, l’affichage du texte non fiable, l’actualisation, les compteurs, le tri, la rédaction, la confirmation simulée et la déconnexion.
- `node tests/pilot-release.cjs` contrôle le paquet Vercel. Sur le déploiement, vérifier à part l’origine CORS, le rejet des requêtes sans session et le refus des retours sans état. Ces contrôles ne valident pas les autorisations réelles de Facebook.
