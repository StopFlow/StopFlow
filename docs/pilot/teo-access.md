# Accès à Téo dans le pilote de L’Union

Dans **Assistant téléphonique → Accès**, le propriétaire choisit un membre actif, coche les droits utiles, puis clique sur **Enregistrer les accès**. Pour retirer tous les droits, choisir **Tout décocher** puis enregistrer. Un nouveau compte démarre sans droit. Les responsables et les administrateurs autres que le propriétaire suivent les mêmes règles.

| Droit | Effet | Condition |
|---|---|---|
| Journal d’appels | Lecture des appels entrants des 14 derniers jours, nom, motif, durée, résultat et quatre derniers chiffres. | Pouvoir consulter les réservations de L’Union. |
| Conversation et numéro complet | Transcription et coordonnées dans la fiche d’un appel. | Journal |
| Coûts | Montants disponibles et simulation du budget. | Journal |
| Entraînement | Exercices écrits, microphone et retour sur ses propres essais. | Indépendant du journal |

Seul le propriétaire gère les autorisations, les notes de suivi, les paramètres du simulateur et la relecture des essais de l’équipe. L’activité du compte et les droits sont vérifiés sur le serveur. Le modèle de droits précédent reste limité au propriétaire. Le pilote ne conserve aucune conversation client dans le stockage local du navigateur. Les droits du module Réservations restent distincts.

## Exercice vocal

Utiliser des données fictives. Chaque lancement vocal requiert une confirmation et un microphone accessible. L’exercice utilise du crédit Vapi. Trois minutes maximum par session, trois minutes entre deux démarrages par personne et dix tentatives par journée civile à Bruxelles pour toute l’équipe, y compris si Vapi échoue après attribution d’une place. Aucun redémarrage automatique. Fermer l’exercice coupe le micro.

La version d’exercice possède ses propres consignes. Elle ne reçoit aucun outil de réservation, accès au carnet ou destinataire téléphonique. StopFlow conserve la référence de la session, la note, la remarque et son état de relecture. La transcription est lue à la demande depuis Vapi. Les corrections éventuelles des consignes en ligne restent une décision du propriétaire. La simulation écrite fonctionne sur l’appareil.

## Vérification technique

Appliquer une fois la migration du pilote `teo-access.sql` après `teo-journal.sql`. Ne pas la rejouer sur une base déjà migrée. Les routes de lecture et d’exercice de L’Union Connect utilisent deux signatures distinctes. Les secrets restent côté serveur.

Les tests hors ligne sont dans `tests/teo-journal.test.mjs`, `tests/teo-browser.cjs` et `tests/teo-permissions.pglite.mjs`. Le dernier nécessite uniquement une installation isolée de `@electric-sql/pglite` 0.3.14. Avec `TEO_MIC_CHECK=mock`, le test navigateur utilise une piste silencieuse et une connexion simulée. La validation d’un exercice vocal réel requiert un essai Vapi facturable distinct.
