# Réception marchandises — Cordier et brouillons — 1er décembre 2026

Branche unique : `pilot/stopflow-v1-20261117`. Base préservée : `a6f70232202aed69ea60457cd4ad3fe6a88c8024`. Projet Supabase : `mmrdpyhoawwoplbzqwag`. Référence R3 conservée : `e160453537460c5b05e501d68d2376724b030317`.

## Cause établie

Le bon 808758 est présent, révision 6 : 20 lignes dans `reading.lines` et `receipt_draft.lines`, aucun bac. La réf. 201 « BAC VIANDE ROUGE EU2 - CAUTION » est déjà enregistrée comme `product`, quantité `200`, sans `quantity_evidence`, sans géométrie de cellule. La réf. 226 « EPS VERT 246 / 24603 CAUTION » est aussi classée en produit. Les versions antérieures n'étaient pas reclassées lors de la reprise, y compris depuis le secours local. La lecture actuelle comportait de plus un critère trop large « bac/caisse » qui pouvait classer un aliment conditionné en bac parmi les consignes.

Le relevé conservé ne démontre pas à quelle étape historique la virgule a disparu : absence de texte brut et de preuve de cellule. Aucun `/100` ni arrondi automatique n'est introduit. L'original binaire privé n'a pas été accessible avec une session utilisateur autorisée ; aucune utilisation d'une capture de l'ancien écran comme original. Le document réel n'a été ni rescanné ni modifié.

## Correctifs

- Classification partagée entre extraction, lecture du serveur, secours local, sauvegarde et rescan : les libellés de bacs/cautions explicites vont une seule fois dans `containers`. Un aliment « Fromage frais en bac » reste un produit. Les répétitions imprimées de même référence restent distinctes si leur identité source diffère.
- Les identifiants source, corrections, températures, observations et comptages sont préservés. Un ancien `200` sans preuve reste `200` dans les données et affiche « À vérifier » dans Annoncés. La correction explicite à 2 est conservée à la relecture et au rescan. Un vrai 200 reste 200.
- La fiche et les cartes mémoire existantes sont utilisées depuis Accueil → Cuisine → Réception → Reprendre et depuis un nouveau scan. Pas de deuxième parcours.
- Corbeille séparée de Reprendre ; confirmation StopFlow avec fournisseur et numéro. Annuler n'écrit rien. La suppression est versionnée, tracée, idempotente et réconciliable après réponse perdue. Seuls les brouillons sans contrôle/PDF/version antérieure ni référence catalogue sont supprimables ; les autres restent conservés avec un refus explicite.
- Suppression logique côté serveur : plus de reprise/listage/lecture directe/écriture/accès Storage via le document supprimé. Les originaux et l'audit restent privés pour la traçabilité, sans suppression en cascade. Les anciennes copies locales ne ressuscitent pas un document supprimé après rechargement.
- Correction d'une référence `token` hors portée dans le rafraîchissement du pointage après rotation/zoom.

## Vérifications réellement effectuées

1. **OCR réel local Tesseract.js 6.0.1 / fra**, image fictive reprenant les colonnes Cordier, 20 lignes imprimées : **18 produits + 2 types de bacs**, sous-total exclu. Réf. 201 : **imprimé 2,00 → OCR brut 2,00 → relecture cellule 2,00 → valeur 2**, caution **2,00 €** séparée. Le produit alimentaire en bac reste dans les 18 produits.
2. **Chromium 156.0.8078.4 et WebKit 27.2**, page complète, SDK réel, tactile émulé, **7 groupes PASS par moteur**. Auth/REST/Storage sont simulés et entièrement interceptés ; aucun accès réseau externe pendant ces parcours. Vérifiés : reprise d'un ancien brouillon, compte 18/2, correction, rescan, température/observations/reçus/rendus, nouveau document distinct, détails/carte mémoire sans écriture, portrait, corbeille Annuler/Supprimer, réponse perdue et reçu, rechargement avec secours périmé. Les captures sont de l'application, avec données fictives, pas de l'original Cordier.
3. **SQL en PostgreSQL 18.6 jetable : 22 contrôles PASS**, migration installée par un rôle non superutilisateur ; Auth simulée. Refus anonyme/autre département/lecture seule, version périmée, double appui, réception perdue, liste et relecture directe, audit unique, états terminés/PDF/source catalogue protégés. Cluster arrêté et répertoires supprimés. PostgreSQL natif du Mac refusait `shmget` dans la session ; aucune modification de ses droits n'a été effectuée.
4. **Serveur Supabase pilote réel** : migration additive `receipt_draft_delete_audited` appliquée. Brouillon SQL fictif testé dans une transaction intégralement annulée : suppression, répétition même intention, absence dans la liste, lecture directe refusée, un audit et un reçu. Identité JWT simulée par claims SQL, ce n'est pas une nouvelle connexion Auth/HTTP. Le contrôle final confirme zéro brouillon jetable persistant.
5. Bon Cordier réel et métadonnées de son original : empreintes inchangées après migration/test, révision toujours 6. Aucun changement de plan, de droits, de compte ou de catalogue réel.
6. Tests ciblés Node : reprise/classification/rescan 36 assertions ; quantités 39 ; mémoire 36 ; géométrie/lecture 12 ; progression/prix 43 ; colonnes Cordier 16 ; reprise/erreurs 12 groupes ; versions de lecture 6. Les fixtures existantes de bacs gris/bleus et de la carte mémoire sont conservées. Les audits sans rapport n'ont pas été relancés manuellement.

## Captures inspectées

- [Brouillons avec corbeilles — 1024 × 768](preuves-reception-20261201/chromium-01-brouillons-corbeilles.png)
- [Réf. 201 dans les bacs, Annoncés = 2, 18 produits — 1024 × 768](preuves-reception-20261201/chromium-03-ref201-bacs-2-apres-reprise.png)

Original à gauche, fiche à droite, aucun débordement horizontal constaté sur les champs ; vérification portrait à 768 × 1024. Les essais physiques iPad restent distincts de cette émulation.

## À confirmer sur le bon réel / iPad

L'ancien brouillon 808758 doit afficher ses bacs à la reprise et « À vérifier » pour la réf. 201, tant qu'aucune correction humaine ou lecture fiable n'a été enregistrée. Les tests de substitution ne prouvent pas que la photo réelle permet une lecture fiable de 2,00. Aucune valeur réelle n'a été changée pour la capture.

Essai court : Cuisine → Réception marchandises → Reprendre le bon 808758 → Bacs et consignes → Voir et corriger la quantité si nécessaire. Pour la suppression, utiliser uniquement un brouillon jetable. OneDrive et import historique restent désactivés.

## Contrôle de livraison

Le premier build a reproduit une course du scénario après rechargement : le test touchait une carte derrière l’écran de démarrage. Il attend désormais le marqueur public `data-sf80-startup-ready=1` et la disparition de cet écran avant de naviguer. Aucun délai arbitraire ni contournement du clic n’est ajouté ; le code applicatif reste inchangé pour cette correction du test.
