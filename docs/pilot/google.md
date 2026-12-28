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

Lancer les tests Node `tests/google-{trial,interface,relation}.mjs` et le scénario Playwright `tests/google-trial-browser.cjs`. Les données Google sont simulées, y compris les refus et les réponses incomplètes. Le test `tests/relation-client-browser.cjs` vérifie les parcours habituels avec ou sans le module selon la compilation. Suivre la procédure PostgreSQL isolée de la mémoire technique. Ne jamais exécuter ces tests sur la base du restaurant.

## Parcours prévu après accord

**Relation client → Intégrations → Google → Connecter Google**. Sélectionner le compte gestionnaire. Après l’autorisation, fermer l’onglet de retour et choisir **Vérifier le retour**. Si plusieurs comptes de fiches apparaissent, choisir celui de L’Union. Le serveur consulte uniquement ce répertoire. Il exige une fiche unique dont le nom contient « Union » et dont l’adresse se situe Grand-Place à 1400 Nivelles, Belgique. Une adresse écrite différemment peut nécessiter un contrôle humain. Les répertoires incomplets ou ambigus bloquent la lecture.

Relire le nom et l’adresse puis choisir **Confirmer cette fiche**. Dans Réception, cliquer une seule fois sur **Actualiser Google**. Comparer les cinq avis au maximum avec la fiche Google, dans l’ordre des dernières modifications. Vérifier les étoiles, les dates en heure de Bruxelles, le texte et la réponse de L’Union. Les compteurs se limitent à cet échantillon.

| État | Affichage |
| --- | --- |
| Avis complet sans réponse visible | À traiter |
| Réponse approuvée avec texte et date | Traités |
| En attente, refusée, incomplète ou inconnue | À vérifier, avec le texte disponible |
| Avis sans texte | Étoiles et indication « Note sans commentaire » |
| Total explicitement nul | Aucun avis reçu |
| Quota, accès, fiche ou lecture en erreur | Message spécifique, aucun nouvel essai automatique |

Le serveur utilise OAuth en ligne avec PKCE. L’échange du code est le seul POST vers Google. Les trois opérations métiers sont la liste des comptes, la liste des fiches du compte sélectionné et la page d’avis. Ce sont des GET, sans relance ni pagination automatique. Le dernier requiert un clic. Les champs demandés excluent les auteurs. Le texte des avis et des réponses reste temporaire en mémoire. Un changement de vue, le passage en arrière-plan, la fermeture ou dix minutes au maximum effacent l’aperçu. Aucun archivage, classement persistant, envoi, traitement IA ou collecte planifiée.

**Fin de l’essai.** Choisir **Terminer l’essai** dans Intégrations pour effacer la session locale côté serveur. Aucun jeton de renouvellement n’est demandé. Le délai de confirmation est de dix minutes et l’accès Google temporaire utilisable pendant au plus 55 minutes après l’échange. Les éléments techniques chiffrés expirés deviennent inaccessibles, puis sont supprimés lors du contrôle de la session ou au début d’une nouvelle tentative. Pour retirer le consentement chez Google, utiliser le compte Google. Pour désactiver le module, retirer d’abord le paramètre d’activation serveur puis celui de l’aperçu, contrôler les sessions résiduelles et vérifier Facebook. La mise en service générale attend la comparaison et une décision séparée.

## Références techniques

[Prérequis Google](https://developers.google.com/my-business/content/prereqs) · [OAuth Web](https://developers.google.com/identity/protocols/oauth2/web-server) · [Comptes](https://developers.google.com/my-business/reference/accountmanagement/rest/v1/accounts/list) · [Fiches](https://developers.google.com/my-business/reference/businessinformation/rest/v1/accounts.locations/list) · [Avis v4](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews/list) · [États des réponses](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.reviews) · [Secrets Supabase](https://supabase.com/docs/guides/functions/secrets)
