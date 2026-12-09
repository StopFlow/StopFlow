# Réservations — facturation et notes, 9 décembre 2026

Branche pilote pilot/stopflow-v1-20261117 ; base 6f95346572dfe4a3f1fa40055ac4e76340852f52. Projet Supabase mmrdpyhoawwoplbzqwag uniquement. Références R3 et V1, plan, capacités, positions et droits préservés.

## Parcours livré

- Deux choix par réservation : Paiement sur facture (désactivé par défaut), puis Client déjà encodé dans Restomax. Désactiver le paiement sur facture retire l’indicateur et remet le second choix à faux.
- Aucun champ ou statut Restomax fiable n’était présent dans le schéma du pilote inspecté en lecture seule. La source est donc le renseignement de l’équipe, sans appel ni synchronisation Restomax. Le vert indique la fiche client en ordre, jamais une facture payée.
- Un seul SVG feuille + €, rouge ou vert par la couleur uniquement. La bulle de note utilise le texte existant, y compris pour un client payant sur place ; aucune icône si la note est vide.
- Cibles distinctes de 44 px, hors du bouton principal de la réservation. La note s’ouvre dans un dialogue natif stylé StopFlow avec nom, arrivée, couverts, texte complet et croix de 48 px. Fermer ou Échap retrouve focus et défilement sans rendre à nouveau la liste ni modifier date/service/plan.
- La note ne déclenche aucune écriture. Les nouvelles cases font partie du payload et de la vérification par relecture : aucune confirmation affichée avant persistance vérifiée.

## Serveur

Migration additive 20261209142655_reservations_invoice_indicators.sql : deux booléens par réservation et contrainte empêchant une fiche prête sans paiement sur facture. Même RPC reservations_service_confirm, mêmes droits, propriétaire, search_path, verrouillages, versions, reçus et transaction. Les champs absents d’un ancien payload conservent leur valeur ; les anciens reçus restent inchangés. Aucun état de paiement créé.

Préconditions sur empreinte de la fonction précédente et absence des colonnes ; délais bornés. Après migration, comparaison de toutes les valeurs préexistantes, du propriétaire et des ACL dans la transaction. Aucune réécriture des notes, horaires, attributions, présences ou plans. Aucune modification Auth, de rôle, d’appartenance ou de droits d’équipe.

## Vérifications

- Modèle : PASS, 5 contrôles des trois états, valeurs booléennes strictes.
- PostgreSQL 17.11 jetable : PASS, 23 contrôles, Auth simulée. Défauts, rouge/vert, relecture agenda/unitaire, historique inchangé, anciens payloads et reçus, doubles clics, types invalides, concurrence, versions, refus lecteur/anonyme/autre établissement/écriture directe. Cluster arrêté et répertoire supprimé.
- Le PostgreSQL natif Mac était bloqué par shmget/Operation not permitted ; son répertoire temporaire a été nettoyé. Qualification exécutée dans une sandbox avec source officielle PostgreSQL 17.11 et SHA-256 vérifié, sans écoute TCP.
- Navigateur complet + SDK réel : Chromium 156.0.8078.4 et WebKit 27.2 ; compte employé fictif, Auth/HTTP/RPC simulés. Création rouge, modification verte, rechargement, retour sur place ; même dessin, note hors facture et absence si vide ; ouvertures/fermetures à 1024×768, 390×844 et 375×812 sans déplacement de la liste ni écriture. Formulaire tactile à 390 px, abandon sans écriture.
- Défaut reproduit et corrigé : la règle SVG générale du plan imposait min-height:200px aux petites icônes ; elles interceptaient les lignes voisines. Taille limitée à 28 px uniquement dans les indicateurs, point de toucher vérifié.
- Capture réelle inspectée : captures/20261209-service-invoice-notes.jpg. Données fictives uniquement.

La livraison passe également les gardes Chromium existants du build pilote. Aucun essai physique iPhone/iPad réalisé. Aucun compte réel ni réservation réelle utilisé pour les essais, aucun appel Zenchef, aucun envoi Restomax, aucune publication de production.

Contrôles supplémentaires : deux défauts reproduits sur le nouveau formulaire téléphone ont été corrigés. Les règles partagées imposaient width:100% aux cases et à leur indentation ; dimensions locales renforcées, sans changement des autres champs. Le bouton Annuler utilisait un clic synthétique au pointerup, suivi d’un vrai clic sur le fond du dialogue qui le refermait immédiatement (trace : close isTrusted=false, dialogue isTrusted=true). Le bouton du formulaire utilise désormais le clic natif uniquement ; l’abandon reste explicitement confirmé. Le dialogue de note est également fermé sans restauration de focus lors d’un changement d’identité.

Installation pilote : migration confirmée, md5 de la fonction c61cc875d7dce4b40f1901b6f2752e60, propriétaire/ACL et RLS inchangés, pas d’UPDATE direct authenticated ni d’exécution anon. Aucun nouvel avis de sécurité par rapport aux quatre avis préexistants. Un retour à l’ancien aperçu reste compatible avec ces colonnes additives ; aucune suppression de colonnes n’est nécessaire.

Qualification finale : PASS Chromium et WebKit, 10 groupes chacun avec le formulaire téléphone, l’abandon confirmé sans écriture, la fiche Restomax et la note. Les contrôles précédents de version et de reprise sont conservés. Version de migration attribuée par le serveur : 20261209142655 ; le fichier versionné a été aligné sur cet identifiant, contenu SQL testé strictement inchangé (SHA-256 dans service-invoice-release.json).
