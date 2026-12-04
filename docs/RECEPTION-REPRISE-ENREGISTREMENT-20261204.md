# Réception : confirmation automatique et reprise séparée du fournisseur

Pilote uniquement : `pilot/stopflow-v1-20261117`, Supabase `mmrdpyhoawwoplbzqwag`.

## Constat et reproduction

Lecture seule du Cordier 808758 : brouillon révision 12, original présent dans le stockage, aucun contrôle ni PDF enregistré. Les sauvegardes de lecture sont présentes. Le message exact et les reçus locaux de la session iPad ne sont pas accessibles ; les anciens logs runtime sont hors rétention. Aucun échec PDF précis n’est inventé.

Une incohérence serveur est démontrée : `pilot_documents(receipt)` filtre `document_%`, alors que les sauvegardes de lecture sont enregistrées sous `reading_%`. La recherche ne pouvait donc pas reconnaître ces sauvegardes. Une action de lecture dédiée dans `pilot_document_reading` filtre maintenant utilisateur, département et document, sans écriture.

Deux défauts supplémentaires reproduits sur copie : une intention fournisseur incertaine dans le journal partagé empêche la sauvegarde suivante ; une réponse perdue après sauvegarde ou génération attendait une reprise manuelle, avec cumul de plusieurs bandeaux. Un ancien reçu de génération pouvait aussi être présenté sur un autre document.

Le rejeu local de la copie des données Cordier conserve les neuf produits, sept températures et neuf emballages. Aucune saisie, validation, photo ni analyse IA du vrai document n’est modifiée.

## Correction

- Journal fournisseur distinct, conservant son identifiant et son payload initial. Migration locale des anciens reçus sans les effacer ; aucune création fournisseur déclenchée par la fin du contrôle. Accès facultatif via le bouton Fournisseur. Un reçu devenu inapplicable est conservé dans son historique après preuve de version ; après clôture, le rattachement passe par la correction versionnée existante, sans remplacer le PDF précédent.
- Journaux PDF distincts par document, avec reprise des anciens reçus.
- `Terminer la réception` recherche les sauvegardes déjà acquittées, reprend la même intention si nécessaire, vérifie la version et conserve les saisies récentes. Une version différente n’est acceptée automatiquement que si les contenus compatibles permettent de prouver l’absence de conflit ; les modifications concurrentes divergentes restent refusées.
- Après réponse PDF perdue, vérification automatique en lecture seule : reçu, version terminée, PDF privé et empreinte. Retour à l’accueil seulement après confirmation. Si la liste d’historique seule ne se rafraîchit pas, une validation déjà prouvée n’est plus annoncée en échec.
- Résultat encore inconnu : un seul message près du bouton, une seule action de vérification ou de reprise du même envoi. Aucun nouveau contrôle ni nouvel identifiant à l’aveugle.
- En-tête sans bandeaux de reprise superposés ; panneau fournisseur fermé par défaut ; produits et défilement tactile conservés.
- Route `receipt-control-pdf` : action `status` sans préparation, génération, upload ni écriture. Si un ancien envoi ne peut plus être appliqué du fait de sa version, vérification après relecture du document et recherche du reçu avant classement local comme obsolète. Le journal d’origine reste conservé en historique.

## Vérifications

- Tests locaux de réconciliation : 15 cas synthétiques ; 17 avec la copie Cordier. Aucun réseau ni écriture dans le vrai brouillon.
- API HTTP simulée + générateur PDF réel : statut terminé, absence de reçu, reprise idempotente et refus sans Auth/hors pilote.
- Page complète, SDK réel, Chromium et WebKit : fournisseur incertain séparé, perte de réponse suivie de confirmation automatique sans second appui, échec persistant avec message unique et liste défilable, reprise du même identifiant et un seul contrôle.
- Régressions directement liées : Cuisine, bon de 30 lignes, mémoire et parcours IA simulé dans la qualification Preview.

Migration ciblée du seul accès au reçu de lecture, validée par 12 contrôles sur PostgreSQL 18.6 jetable. Son exécution en READ ONLY sur le pilote retrouve le reçu existant (révision 12), sous une identité applicative simulée et sans session Auth créée. Propriétaire, ACL et search_path inchangés. Aucune modification de données, de droits, opération sur Zenchef ou analyse OpenAI payante. Les essais navigateur émulent une tablette ; l’iPad physique n’est pas déclaré testé.
