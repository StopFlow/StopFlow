# Comptoir bleu — menus et parcours quotidiens — 4 décembre 2026

Branche exclusive : `pilot/stopflow-v1-20261117`. Base exclusive : `mmrdpyhoawwoplbzqwag`. R3 de référence préservée : e160453537460c5b05e501d68d2376724b030317.

## Livré

- Lunch en carte, Entrées / Plat 1 / Plat 2 / Desserts. Suggestions en trois catégories de trois cases. Enregistrement partiel, modification, effacement de la seule période affichée ; les périodes servent d’historique.
- Les textes anciens, dont les textes libres et les menus multiples d’une période, sont conservés. Une sélection permet de retrouver chaque enregistrement. Aucune conversion automatique des données, aucun changement des statuts de validation serveur ou des permissions. L’édition utilise les habilitations `lunchs.manage` et `monthly_suggestions.manage` existantes ; les profils de consultation restent en consultation.
- RPC additive `pilot_kitchen_menus` : version optimiste, verrou par période et reçu d’intention. Un refus confirmé autorise une correction après relecture ; une réponse perdue conserve le même identifiant/payload. L’effacement archive uniquement l’enregistrement choisi, sans suppression physique.
- Aide IA sur appui explicite, propositions comparées et sélectionnées par le cuisinier. Aucun enregistrement automatique du menu. Appels concurrents protégés par un journal serveur, sans relance automatique. Modèle identique au lecteur déjà configuré ; pas de transmission de photos. Budget texte distinct, borné à 20 intentions et 0,50 USD maximum ; ne modifie pas le plafond des scans de documents. Aucune dépense IA durant les vérifications. Vérifier les ingrédients et préparations avant de retenir une reformulation : la conservation des chiffres/prix est contrôlée, l’équivalence culinaire reste soumise au choix humain.
- Réception : même composant et parcours Cuisine/Salle, filtrés par droits.
- Inventaire : Créer un inventaire → recherche nom/référence → ajout d’un article → quantité décimale/commentaire → sauvegarde/reprise. Double sélection rejoint la ligne existante ; retrait disponible. Fournisseur non obligatoire pour compter/sauvegarder. Les choix fournisseurs et commandes existants restent accessibles avec libellés sans numéros.
- Accès rapides : encart commun, icônes et personnalisation ajouter/retirer/monter/descendre, mémorisée par utilisateur sur cet appareil, re-filtrée selon les droits. Personnalisation des cartes existante conservée.
- Entretien & hygiène : tuile maintenue selon la visibilité autorisée, inactive avec En travaux. Données et droits inchangés.

## Vérifications

- Modèle et API IA simulée : 13 groupes PASS, dont dix appels concurrents → un seul appel fournisseur simulé, réutilisation, prix et clés de champs conservés, refus production.
- Migrations SQL réellement exécutées sur PostgreSQL 18.6 jetable : 15 groupes PASS, Auth simulée, concurrence entre deux clients SQL indépendants, droits, périodes, effacement, reprise et budget. Arrêt et nettoyage confirmés. Aucun claim de qualification PostgreSQL 17 pour ce nouveau lot.
- Chromium 156 et WebKit 27.2 : page complète avec SDK réel, Auth/REST/IA interceptés, profils synthétiques Administrateur/Cuisine/Salle. Menus historiques, partiels, aide IA, réponse perdue, inventaire, composants Réception partagés, restrictions et raccourcis. Captures 1024×768, 1180×820, 768×1024, 390×844, inspectées visuellement. Le chevauchement entre + et Commentaire reproduit a été corrigé par des largeurs propres au nouveau tableau.
- Régression de l’enveloppe : onze fonctions Général, brouillons et reprise après réponse perdue, commandes/PDF, idées, huit réservations, 25 tables et trois Emp : PASS Chromium synthétique.
- Pilote : deux migrations additives installées ; empreintes des menus, permissions, tables, positions et réceptions inchangées avant/après. Aucune ligne de démonstration ni menu fictif créé sur le pilote ; journal IA vide. Accès anonyme aux nouvelles RPC refusé.
- Appel OpenAI réel et essai physique sur iPad/iPhone : non effectués. Les tests navigateur sont une émulation tactile, pas un essai d’appareil physique.

Les captures et le résultat navigateur du build sont disponibles dans `/pilot-touch/menus/` de l’aperçu. Publication exclusivement Preview ; aucun accès production/Zenchef.
