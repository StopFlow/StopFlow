# Avis Google dans StopFlow

**31 décembre 2026 · Pilote uniquement.** Chaque membre de la direction autorise lui-même la connexion sur son profil StopFlow. Il la retrouve à sa prochaine session. L’ouverture du module ne lit aucun avis. Utiliser uniquement un profil personnel de direction.

## Accueil partagé

Dans **Réception**, choisir **Tout actualiser** pour consulter les deux réseaux. **Ouvrir Google** donne accès aux filtres et à l’historique complet. [Consignes, validations, programmation et reprise dans Safari](reponses.md).

## Durée de la connexion

La connexion renouvelable existante reste utilisable. Si tu utilises encore l’ancien essai temporaire, reconnecte Google dans Intégrations pour répondre. Le serveur renouvelle ensuite l’accès à la demande au moment de consulter les avis. Il ne planifie aucune lecture. La fiche reste associée au même profil StopFlow, y compris après sa déconnexion du navigateur.

**Limite de Google.** Avec l’audience externe en mode Test et la portée `business.manage`, [Google limite le jeton de renouvellement à sept jours](https://developers.google.com/identity/protocols/oauth2#expiration). Une révocation peut aussi interrompre cet accès avant terme. Le statut « Connecté » indique qu’une association est enregistrée. Google peut signaler une expiration au prochain clic sur **Actualiser Google**. Si StopFlow demande de se reconnecter, reprendre **Connecter Google**. Ne pas publier l’application Google ni modifier les autorisations du projet pour cette installation.

## Configuration et contrôles

- Le projet Google Cloud utilise un client Web avec l’audience externe en mode Test. Le compte choisi pour le consentement doit gérer la fiche et figurer parmi les utilisateurs de test. L’adresse de retour est `https://mmrdpyhoawwoplbzqwag.supabase.co/functions/v1/stopflow-google-retour`, sans barre finale.
- Le serveur utilise My Business Account Management API pour le répertoire, My Business Business Information API pour identifier l’établissement et Google My Business API pour les avis. La portée `business.manage` permet aussi des écritures chez Google. La seule écriture disponible est une réponse publique à l’avis sélectionné, après confirmation du responsable. Une erreur de quota interrompt la lecture.
- Conserver `STOPFLOW_GOOGLE_CLIENT_ID` et `STOPFLOW_GOOGLE_CLIENT_SECRET` exclusivement dans les secrets des fonctions du pilote. L’option `STOPFLOW_GOOGLE_LOCATION_ID` permet de limiter la recherche à une fiche dont l’identifiant numérique a été vérifié.
- Dans Vercel, limiter `STOPFLOW_GOOGLE_TRIAL` à la branche pilote en Preview. Sa valeur est le numéro du projet Google approuvé. Le serveur a sa propre liste d’activation dans `rc-google-runtime.ts`, limitée au projet Supabase du pilote. La variable serveur du même nom est prioritaire. La régler sur `0` coupe l’accès. Pour retirer l’interface, désactiver aussi la variable de la branche et reconstruire l’aperçu.
- Côté Supabase, la table privée temporaire `rc_google_trial` accueille la demande pendant dix minutes. La table privée `rc_google_connection` conserve une association chiffrée par utilisateur après confirmation explicite de la fiche. Les rôles de l’application ne disposent d’aucun accès direct. La suppression du compte StopFlow retire cette association. La fonction `stopflow-google` exige un JWT, le rôle de direction, les droits de connexion et de consultation et une session active. Le retour `stopflow-google-retour` sans JWT exige un état à usage unique pour enregistrer un retour. Seule la session d’origine peut ensuite procéder à l’échange.
- Le diagnostic de démarrage indique uniquement si les paramètres attendus sont présents et de forme compatible. Il ne valide pas les identifiants auprès de Google.

## Essais isolés

Lancer les tests Node `tests/google-{trial,interface,relation,connection,replies}.mjs` et le scénario Playwright `tests/google-trial-browser.cjs`. La variante `STOPFLOW_GOOGLE_REPLY_SMOKE=1` vérifie la rédaction, la comparaison, la confirmation, la modification et la modération avec des données fictives. Elle s’exécute pendant la construction du pilote. Exécuter le scénario dans Chromium puis avec `GOOGLE_ENGINE=webkit`. Les données Google sont simulées, y compris 805 avis sur 17 pages, les refus et les réponses incomplètes. Le test `tests/relation-client-browser.cjs` vérifie les parcours habituels avec ou sans le module selon la compilation. Suivre la procédure PostgreSQL isolée de la mémoire technique. Le test `tests/google-connection-db.cjs` utilise PostgreSQL 18 sur 127.0.0.1, le port 55321, l’utilisateur fixture et la variable `STOPFLOW_RC_LOCAL_TEST=1`. Utiliser les variables PGHOST, PGPORT, PGUSER et le paquet postgres 3.4.7. Préparer les rôles anon, authenticated et service_role dans cet environnement jetable. Le test vérifie l’isolement des comptes, la rotation simultanée, le retrait des droits, la déconnexion et la suppression du compte. Ne jamais exécuter ces tests sur la base du restaurant.

## Consultation par la direction

**Relation client → Intégrations → Google → Connecter Google**. Sélectionner le compte gestionnaire. Après l’autorisation, fermer l’onglet de retour et choisir **Vérifier le retour**. Si plusieurs comptes de fiches apparaissent, choisir celui de L’Union. Le serveur consulte uniquement ce répertoire. Il exige une fiche unique dont le nom contient « Union » et dont l’adresse se situe Grand-Place à 1400 Nivelles, Belgique. Une adresse écrite différemment peut nécessiter un contrôle humain. Les répertoires incomplets ou ambigus bloquent la lecture.

Relire le nom et l’adresse puis choisir **Confirmer cette fiche**. Les deux cartes connectées présentent la dernière actualisation, les autorisations et un accès à Réception. Le menu **…** de Google rappelle l’adresse complète et donne accès à la vérification de la connexion.

1. Dans **Réception**, choisir **Ouvrir Google → Actualiser Google**. Cette action ouvre une nouvelle lecture des 50 avis les plus récemment mis à jour au maximum. La moyenne et le total de la fiche proviennent de Google quand ils sont disponibles.
2. Choisir **Charger tout l’historique** pour parcourir les pages suivantes jusqu’à la dernière. Le compteur indique la progression. **Suspendre** arrête le chargement. Un nouveau clic reprend à la dernière page obtenue. En cas de quota, patienter avant de reprendre. Si les pages se chevauchent ou si le total change, l’interface le signale et ne confirme pas un historique complet.
3. Choisir **Sans réponse** puis **Avec commentaire** pour isoler les textes sans réponse. **Note seule** conserve les évaluations sans texte. Les autres filtres portent sur les étoiles et les mots des avis ou des réponses, avec ou sans accents. Sur téléphone, ouvrir **Filtrer et trier**. Les compteurs des onglets tiennent compte de la sélection parmi les avis chargés. **Effacer** rétablit les critères par défaut.
4. Parcourir les résultats par groupes de 25. Le tri initial suit la date de publication décroissante. Les autres tris portent sur les avis les plus anciens, la note ou la dernière modification. Le détail affiche les dates en heure de Bruxelles, le texte disponible et la réponse de L’Union avec son état.

| État | Affichage |
| --- | --- |
| Avis complet sans réponse visible | Sans réponse, repère orange dans la liste et le détail |
| Réponse approuvée avec texte et date | Avec réponse, mention « Réponse publiée » |
| En attente, refusée, incomplète ou inconnue | À vérifier, avec le texte disponible |
| Avis sans texte | Étoiles et indication « Note sans commentaire » |
| Total explicitement nul | Aucun avis reçu |
| Quota, accès, fiche ou lecture en erreur | Message spécifique, aucun nouvel essai automatique |

La demande `link` utilise PKCE, l’accès hors connexion et un consentement explicite. L’ancienne demande `start` conserve son accès temporaire sans renouvellement. Seuls l’échange du code et le renouvellement utilisent POST chez Google. Les comptes, les fiches du compte sélectionné, les pages d’avis et le détail d’un avis sont consultés par GET. L’action historique `read` reste compatible avec l’ancien aperçu de cinq avis. L’action `history` lit au plus 50 avis par requête. Seul le clic de la direction peut lancer la lecture des pages suivantes en série. Le curseur chiffré est lié au compte StopFlow, à la session et à la tentative confirmée. Chaque page fait l’objet d’un contrôle des droits et de l’association. Une clé de comparaison temporaire par avis évite de compter deux fois une même référence entre les pages. Ni les références d’avis ni les jetons Google bruts ne sont transmis à l’interface. Les champs demandés excluent les auteurs. Le texte des avis et des réponses reste temporaire en mémoire. Un changement de vue, le passage en arrière-plan, la fermeture ou dix minutes au maximum effacent l’aperçu. Aucun archivage des textes ni collecte planifiée.

## Répondre et modifier

1. Dans **Réception**, choisir **Actualiser Google**, puis **Sans réponse**. Ouvrir un avis et choisir **Répondre**. Pour une réponse déjà publiée, aller dans **Avec réponse** et choisir **Modifier la réponse**.
2. Rédiger le texte ou demander **Générer avec l’IA**. Pour relire un brouillon, choisir **Corriger avec l’IA**. Comparer les versions et choisir **Utiliser cette version** ou **Garder mon texte**. Rester dans la vue pendant la rédaction. Le texte en cours est temporaire.
3. Choisir **Vérifier ma réponse**. Contrôler l’avis, le texte et l’établissement, cocher la confirmation puis choisir **Publier sur Google** ou **Mettre à jour sur Google**. Un retour à la rédaction annule la confirmation.
4. Si Google approuve la réponse et que StopFlow retrouve le texte exact, l’avis passe dans **Avec réponse**. Une réponse en attente ou refusée reste dans **À vérifier**. En cas d’interruption ou de désaccord entre les deux lectures, actualiser Google et vérifier le fil. StopFlow ne renvoie jamais le texte automatiquement.

### Contrôles de publication

La fonction `stopflow-google` exige une association renouvelable personnelle, une session de direction active et les droits `connections`, `reviews` et `publish`. Une référence chiffrée lie l’avis à sa version, à la session et à la connexion pendant dix minutes maximum. L’action `prepare_reply` relit l’avis et délivre une confirmation liée au texte exact pendant deux minutes au plus. Seule `publish_reply` avec confirmation explicite peut appeler `PUT /reply` après une nouvelle lecture. Une modification détectée interrompt le remplacement. Une autre modification chez Google entre la dernière vérification et l’écriture reste possible. Une relecture confirme le résultat.

La migration `20261230230930_stopflow_google_reply_guard.sql` ajoute une empreinte unique de la version et une échéance dans le schéma privé. Le verrou est partagé entre responsables pendant onze minutes. Les empreintes expirées sont purgées lors de la prochaine tentative. Aucun texte ni identifiant Google en clair dans cette table. Les réponses programmées passent par une autorisation distincte, attachée à la révision relue et au texte validé. La suppression reste indisponible.

### Aide à la rédaction

L’API de rédaction commune utilise le canal Google et une autorisation serveur `draft_claim`. Le modèle reçoit la note et des thèmes issus d’une liste fermée pour la génération. Pour une correction, le responsable vérifie que son texte ne contient aucune donnée personnelle et autorise son envoi à OpenAI. Limite de 1 200 caractères pour corriger, de 4 096 octets pour publier. Chaque aide confirmée réserve 0,01 $ US sur le plafond mensuel de Relation client, partagé avec Facebook. `STOPFLOW_GOOGLE_AI=disabled` désactive cette aide à la prochaine construction sans désactiver la rédaction manuelle.

**Protection du renouvellement.** La tentative reste liée à la session qui l’a initiée. La confirmation transfère l’association dans le stockage privé avec un chiffrement distinct de celui de la session. Le serveur contrôle les droits et la session active à chaque lecture. Le secret du client reste côté serveur. Sa rotation nécessite de préparer une nouvelle autorisation. Le serveur utilise un verrou par association lors du renouvellement et conserve le nouveau jeton si Google en renvoie un. Une erreur 401 prématurée provoque au maximum un renouvellement et une seconde lecture. Une erreur de réseau ou un quota conserve la connexion. Un refus définitif du renouvellement demande une nouvelle autorisation.

**Déconnexion.** Choisir **Intégrations → Google → … → Déconnecter Google**, puis confirmer. StopFlow supprime l’association chiffrée du profil. La fiche, les avis et les réponses restent chez Google. Pour retirer aussi le consentement chez Google, utiliser [les connexions du compte Google](https://myaccount.google.com/connections). Pour un ancien essai encore actif, choisir **Terminer l’essai** avant de se reconnecter. L’arrêt du module par configuration suspend son accès et ne supprime pas les associations. Avant un retrait définitif, les déconnecter et vérifier les accès résiduels.

## Références techniques

[Prérequis Google](https://developers.google.com/my-business/content/prereqs) · [OAuth Web](https://developers.google.com/identity/protocols/oauth2/web-server) · [Comptes](https://developers.google.com/my-business/reference/accountmanagement/rest/v1/accounts/list) · [Fiches](https://developers.google.com/my-business/reference/businessinformation/rest/v1/accounts.locations/list) · [Avis v4](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews/list) · [États des réponses](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews) · [Secrets Supabase](https://supabase.com/docs/guides/functions/secrets)
