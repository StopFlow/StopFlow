# Avis Google dans StopFlow

**28 décembre 2026 · Pilote uniquement.** L’installation permet à la direction d’effectuer un essai manuel. Attendre son accord avant de demander le consentement Google ou de lire des avis réels. Ne jamais utiliser un compte partagé de la salle pour cet essai.

## Configuration et contrôles

- Le projet Google Cloud utilise un client Web avec l’audience externe en mode Test. Le compte choisi pour le consentement doit gérer la fiche et figurer parmi les utilisateurs de test. L’adresse de retour est `https://mmrdpyhoawwoplbzqwag.supabase.co/functions/v1/stopflow-google-retour`, sans barre finale.
- Le serveur utilise My Business Account Management API pour le répertoire, My Business Business Information API pour identifier l’établissement et Google My Business API pour les avis. La portée `business.manage` permet aussi des écritures chez Google. Les seules actions sur les données de l’établissement sont des lectures. Une erreur de quota interrompt la lecture.
- Conserver `STOPFLOW_GOOGLE_CLIENT_ID` et `STOPFLOW_GOOGLE_CLIENT_SECRET` exclusivement dans les secrets des fonctions du pilote. L’option `STOPFLOW_GOOGLE_LOCATION_ID` permet de limiter la recherche à une fiche dont l’identifiant numérique a été vérifié.
- Dans Vercel, limiter `STOPFLOW_GOOGLE_TRIAL` à la branche pilote en Preview. Sa valeur est le numéro du projet Google approuvé. Le serveur a sa propre liste d’activation dans `rc-google-runtime.ts`, limitée au projet Supabase du pilote. La variable serveur du même nom est prioritaire. La régler sur `0` coupe l’accès. Pour retirer l’interface, désactiver aussi la variable de la branche et reconstruire l’aperçu.
- Côté Supabase, la migration crée uniquement la table privée temporaire des demandes OAuth. La fonction `stopflow-google` exige un JWT, le rôle de direction, les droits de connexion et de consultation et une session active. Le retour `stopflow-google-retour` sans JWT exige un état à usage unique pour enregistrer un retour. Seule la session d’origine peut ensuite procéder à l’échange.
- Le diagnostic de démarrage indique uniquement si les paramètres attendus sont présents et de forme compatible. Il ne valide pas les identifiants auprès de Google.

## Essais isolés

Lancer les tests Node `tests/google-{trial,interface,relation}.mjs` et le scénario Playwright `tests/google-trial-browser.cjs`. Exécuter le scénario dans Chromium puis avec `GOOGLE_ENGINE=webkit`. Les données Google sont simulées, y compris 805 avis sur 17 pages, les refus et les réponses incomplètes. Le test `tests/relation-client-browser.cjs` vérifie les parcours habituels avec ou sans le module selon la compilation. Suivre la procédure PostgreSQL isolée de la mémoire technique. Ne jamais exécuter ces tests sur la base du restaurant.

## Consultation par la direction

**Relation client → Intégrations → Google → Connecter Google**. Sélectionner le compte gestionnaire. Après l’autorisation, fermer l’onglet de retour et choisir **Vérifier le retour**. Si plusieurs comptes de fiches apparaissent, choisir celui de L’Union. Le serveur consulte uniquement ce répertoire. Il exige une fiche unique dont le nom contient « Union » et dont l’adresse se situe Grand-Place à 1400 Nivelles, Belgique. Une adresse écrite différemment peut nécessiter un contrôle humain. Les répertoires incomplets ou ambigus bloquent la lecture.

Relire le nom et l’adresse puis choisir **Confirmer cette fiche**. Les deux cartes connectées présentent la dernière actualisation, les autorisations et un accès à Réception. Le menu **…** de Google rappelle l’adresse complète et donne accès à la vérification de la connexion.

1. Dans **Réception**, choisir **Actualiser Google**. Cette action ouvre une nouvelle lecture des 50 avis les plus récemment mis à jour au maximum. La moyenne et le total de la fiche proviennent de Google quand ils sont disponibles.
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

Le serveur utilise OAuth en ligne avec PKCE. L’échange du code est le seul POST vers Google. Les trois opérations métiers sont la liste des comptes, la liste des fiches du compte sélectionné et la page d’avis. Ce sont des GET. L’action historique `read` reste compatible avec l’ancien aperçu de cinq avis. L’action `history` lit au plus 50 avis par requête. Seul le clic de la direction peut lancer la lecture des pages suivantes en série. Le curseur chiffré est lié au compte StopFlow, à la session et à la tentative confirmée. Chaque page fait l’objet d’un contrôle des droits et de l’association. Une clé de comparaison temporaire par avis évite de compter deux fois une même référence entre les pages. Ni les références d’avis ni les jetons Google bruts ne sont transmis à l’interface. Les champs demandés excluent les auteurs. Le texte des avis et des réponses reste temporaire en mémoire. Un changement de vue, le passage en arrière-plan, la fermeture ou dix minutes au maximum effacent l’aperçu. Aucun archivage, classement persistant, envoi, traitement IA ou collecte planifiée.

**Fin de l’essai.** Choisir **Intégrations → Google → … → Terminer l’essai** pour effacer la session locale côté serveur. Aucun jeton de renouvellement n’est demandé. Le délai de confirmation est de dix minutes et l’accès Google temporaire utilisable pendant au plus 55 minutes après l’échange. Les éléments techniques chiffrés expirés deviennent inaccessibles, puis sont supprimés lors du contrôle de la session ou au début d’une nouvelle tentative. Pour retirer le consentement chez Google, utiliser le compte Google. Pour désactiver le module, retirer d’abord le paramètre d’activation serveur puis celui de l’aperçu, contrôler les sessions résiduelles et vérifier Facebook. La mise en service générale attend la comparaison et une décision séparée.

## Références techniques

[Prérequis Google](https://developers.google.com/my-business/content/prereqs) · [OAuth Web](https://developers.google.com/identity/protocols/oauth2/web-server) · [Comptes](https://developers.google.com/my-business/reference/accountmanagement/rest/v1/accounts/list) · [Fiches](https://developers.google.com/my-business/reference/businessinformation/rest/v1/accounts.locations/list) · [Avis v4](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews/list) · [États des réponses](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews) · [Secrets Supabase](https://supabase.com/docs/guides/functions/secrets)
