# Scan IA : validation et reprise explicite — 2 décembre 2026

Branche pilote uniquement : `pilot/stopflow-v1-20261117`, Supabase `mmrdpyhoawwoplbzqwag`.

## Constat réel

La tentative du 2 décembre à 15:07:37 Europe/Brussels est `uncertain`, code `AI_OUTPUT_INVALID`, sans réponse conservée, sans tokens ni estimation, avec 400 000 microdollars réservés. Aucun journal de validation exploitable n’a été retrouvé sur la fenêtre 14:06–14:09 UTC. La cause exacte historique reste indéterminée ; ne pas la présenter comme un échec de géométrie démontré sur Cordier.

Le code précédent échouait notamment sur une boîte inversée ou de surface nulle, même lorsque tous les champs de l’article étaient lisibles. Ce défaut est reproduit sur une réponse fictive au format Cordier puis corrigé : l’article et son lot sont conservés, sans géométrie inventée, avec « Pointage indisponible ». Les références, prix et quantités restent soumis aux validations prévues.

## Diagnostic et comptage

Chaque refus fournit seulement `stage`, `row` (numéro de ligne dans la réponse), `field` et `reason` parmi des valeurs autorisées. Ni les valeurs de champs, ni la réponse brute, ni l’image, ni les secrets ne sont journalisés. Exemple : `ROW / 2 / quantity / TYPE`. Une erreur de géométrie non bloquante est signalée dans le résultat sauvegardé.

Les tokens et le coût estimé sont enregistrés **avant** la normalisation métier. Une fiche rejetée conserve donc les métriques reçues. Une perte de réponse lors de cet enregistrement est également couverte par la finalisation `uncertain` avec les mêmes métriques. Les valeurs d’usage déjà enregistrées ne peuvent pas être remplacées par un comptage contradictoire.

## Brouillon et relance

Le brouillon relit son dernier état IA sans télécharger la photo ni contacter OpenAI. Il présente l’heure, le code, le diagnostic disponible et le coût connu ou la réservation inconnue. « Actualiser l’état » est une lecture seule. La reprise habituelle conserve le même identifiant et n’engage pas un deuxième appel.

« Relancer l’analyse IA » demande une confirmation StopFlow explicite. Annuler ne crée aucune intention. Valider crée un nouvel identifiant persistant, lié à la tentative précédente. Deux confirmations concurrentes ne produisent qu’un successeur et un seul appel. Une tentative encore `reserved` ne peut pas être remplacée. Une tentative incertaine garde son état, ses métriques et sa réservation inconnue ; aucun effacement, remboursement automatique ou remise à zéro du budget. Les plafonds 10 bons / 5 $ sont revérifiés atomiquement avant le nouvel appel.

La photo, les corrections, températures et choix catalogue sont conservés et passent par le rapprochement de rescan existant. Une réouverture ou un PDF ne déclenche jamais une nouvelle analyse payante.

## Livraison

Migration additive `supabase/pilot/receipt-ai-response-recovery.sql`, gardée par l’empreinte de la fonction précédente. L’ancien SQL n’est ni modifié ni rejoué sur le pilote. Aucun changement de rôle ni d’habilitation métier. Édition frontend/PWA `20261202-ai2`.

Les tests utilisent des documents, comptes et réponses OpenAI fictifs. Aucun scan réel Cordier ni autre appel OpenAI n’a été exécuté pour cette correction. Le prochain scan réel reste à l’initiative de Quentin.

## Résultats de qualification

- Normalisation : PASS, 57 assertions ; boîtes inversées, de surface nulle, hors image, non numériques, vides ou absentes ; article et lot conservés. Référence de ligne et de champ vérifiée sans valeur privée.
- API locale : PASS, 12 groupes ; jetons conservés avant un refus de fiche ; état d’origine relu sans POST OpenAI supplémentaire ; relance non confirmée refusée ; double appui protégé. Réponses OpenAI simulées, Sharp et lecture de PDF réels.
- PostgreSQL 18.6 jetable : PASS, 33 contrôles ; installation non superutilisateur ; relances concurrentes, absence de nouveau coût sans confirmation, ancienne réservation inconnue conservée, métriques contradictoires refusées. Arrêt et suppression du cluster confirmés.
- Chromium 156.0.8078.4 / WebKit 27.2 : PASS, 11 groupes chacun avec page complète et SDK réel, Auth/Storage/PostgREST et OpenAI simulés. Reprise d’une tentative à 15:07, Annuler sans appel, confirmation d’un seul nouvel appel, température 3,5 et correction conservées, PDF sans nouveau scan.
- Pilote réel : migration ciblée installée ; nombre, état, code, tokens inconnus et réservation de la première tentative inchangés. Empreintes du document et des colonnes historiques du registre identiques avant/après. Aucun appel OpenAI réel pendant cette correction.

Une réponse perdue après commit est réconciliée par relecture du registre : un résultat déjà enregistré est renvoyé comme succès sans nouvel appel OpenAI.

L’actualisation de l’état ne reconstruit que son panneau : les champs, le focus et la photo ne sont pas recréés.
