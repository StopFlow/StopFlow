# Inventaire par référence — Comptoir bleu, 5 décembre 2026

Branche exclusive : `pilot/stopflow-v1-20261117`. Supabase exclusif : `mmrdpyhoawwoplbzqwag`. R3 Réservations conservée : `e160453537460c5b05e501d68d2376724b030317`.

## Parcours livré

Cuisine/Salle → Inventaire → Commencer un inventaire → Compter librement ou Partir d’une liste. Les deux modes utilisent `pilot_inventory_runs`, le même enregistrement et le même calcul serveur. Recherche par nom, référence exacte ou fournisseur. Une quantité vide reste non comptée ; zéro est explicite. Saisies décimales, commentaire dans Détail, position de défilement conservée. Une seconde sélection rejoint la ligne existante. Les listes sont partagées dans le département et ordonnables ; leur réutilisation commence avec des quantités vides. Les inventaires datés et les anciens formats restent consultables.

Enregistrer l’inventaire ne prépare ni n’envoie de commande. Après confirmation/relecture, Préparer les commandes propose les besoins. Le jumelage est une décision humaine explicite entre références compatibles, sans fusion du catalogue ou des prix. Un membre non compté rend le calcul incomplet. Les stocks cibles manquants n’empêchent pas l’enregistrement du comptage.

Une quantité par colis doit être confirmée pour les offres provenant d’un bon : un prix au kg ne prouve pas qu’un colis de 1 kg est vendu. Prix issus des derniers bons contrôlés, comparés uniquement dans des unités et bases fiscales compatibles. Si HT/TTC n’est pas connu, aucun meilleur prix n’est annoncé. Les colis sont arrondis au supérieur, la commande reste ajustable avant transmission dans le circuit existant. Commandes ouvre les brouillons par date/fournisseur, modification des colis/note et PDF. Aucun envoi fournisseur automatique.

Articles/Fournisseurs réutilisent les fiches centrales. Origine de la fiche affichée ; retirer/restaurer une fiche ne supprime aucun bon, prix ou inventaire. La fiche manuelle « Pavé de bœuf » n’a pas été retirée pendant la livraison.

## Serveur et protections

Migration additive `supabase/pilot/inventory-reference-workflow.sql`, appliquée uniquement au pilote sous le nom `pilot_inventory_reference_workflow_20261205`. Cinq tables privées RLS (listes, groupes, cibles, colis, intentions), aucune lecture/écriture directe pour authenticated/anon. RPC vérifiant compte actif, département, permissions existantes, auteur/gestionnaire et versions. Journaux d’intention et verrous transactionnels : une reprise garde le même contenu ; un refus confirmé autorise une correction. Une réponse perdue suivie d’un refus conserve le reçu initial. Préparation atomique des brouillons par fournisseur. Prix relus avant préparation, empreinte incluant les valeurs réelles des offres. Aucun droit général ajouté.

## Vérifications réalisées

- PostgreSQL **18.6 jetable**, rôle d’installation non superutilisateur, Auth/permissions simulées : **35 contrôles PASS**, arrêt/nettoyage confirmés. Équivalence libre/liste, cible 10 − 2 − 3 = besoin 5 ; besoin 8, colis 2,5 → 4 colis/10 kg ; comparaison 5,75 €/2,5 kg = 2,30 €/kg ; vide/zéro ; groupe incomplet ; départements ; CAS ; confirmations concurrentes ; archivage/historique ; 65 lignes ; modification d’une ligne de commande remise à zéro.
- Vrais navigateurs **Chromium 156 / WebKit 27.2**, application complète, SDK réel et Auth/HTTP simulés : parcours libre/liste, sauvegarde/reprise, préparation/PDF, refus après réponse perdue, conservation des saisies, retrait annulé puis confirmé/restauré. Profils administrateur, Cuisine et Salle. Écrans 1024×768, 1180×820, 768×1024, 390×844, contrôle d’absence de débordement horizontal. Captures inspectées.
- Régressions Chromium : Général (11 fonctions), ancien format d’inventaire, Réservations (8 réservations, 25 tables/3 Emp), lunchs, suggestions, réception partagée et raccourcis : PASS avec HTTP simulé.
- Serveur **pilote PostgreSQL 17.12** : migration confirmée, lecture du contexte/catalogue autorisée, accès anonyme et accès direct aux tables privées refusés. Sauvegarde/relecture d’un comptage temporaire sous rôle authenticated, lien fournisseur BabyTop Cordier et référence exacte `V00002PN`, décimale `3,5` vérifiés dans une transaction **ROLLBACK**. Aucune quantité fictive conservée.
- Empreintes avant/après des produits, offres, prix, réceptions, plans, tables, réservations et permissions : identiques.

## Limites explicites

L’essai physique iPad et un nouveau comptage via une vraie session utilisateur ne sont pas déclarés validés. Les prix Cordier dont la base HT/TTC n’est pas renseignée restent non comparés ; les colis vendus doivent être confirmés par une personne disposant du droit Articles. Aucun rapprochement IA ni scan payant n’a été déclenché. Aucun e-mail fournisseur, accès Zenchef, production ou fusion main.

Les brouillons locaux sont séparés par utilisateur/département ; une sauvegarde serveur explicite permet de les retrouver sur un autre appareil. Les listes/jumelages en préparation ont aussi un secours local. Les reçus incertains doivent être réconciliés avant une nouvelle intention.

Contrôle complémentaire : module réel dans VM Node, changement de profil A → B pendant un brouillon de commande ; B ne voit pas le brouillon de A, le secours local de A est conservé. PASS.

[Captures navigateur de l’inventaire et des besoins (données fictives)](captures/inventaire-comptoir-20261205.jpg).
