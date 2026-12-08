# Réception marchandises — smartphone, 8 décembre 2026

Branche pilote `pilot/stopflow-v1-20261117`, base `12f9742e6852dec0b7ce321a90f7d5c497aeeb8b`. Référence V1 et R3 préservées.

## Cause et correction

Lecture ciblée READ ONLY sur le pilote mmrdpyhoawwoplbzqwag : METRO 047/188, référence 3119930, quantité 1, unit_price 4,150 EUR et unité vide, signalée incertaine dans la lecture et le brouillon. Le montant était conservé ; le formateur destiné à la comparaison des prix masquait tout le prix lorsqu’il refusait l’unité. Aucun document, contrôle ou catalogue n’a été modifié.

Le formateur d’affichage smartphone conserve le montant déjà lu, sans inventer d’unité ni calculer un prix depuis le montant total. Un montant absent affiche « Prix à vérifier ». Le moteur de comparaison et les règles de catalogue restent inchangés.

À 600 px maximum en portrait, en-tête ‹ / Fournisseur / Bon, puis titre et métadonnées sur une ligne. Boutons de 44 px. Options conservées dans ⋯ sous la rangée. Le retour tactile utilise le clic natif pour éviter une seconde navigation lors du changement de DOM. Les références longues peuvent se replier. Les styles plus larges sont préservés.

## Vérifications

- Modèle : PASS, 10 groupes ciblés (prix absent, zéro, montant sans unité, unités corrigées, conditionnement, HT/TTC, absence de mutation).
- Régressions du modèle de reprise : PASS (références, lots, saisies, menus, zéro distinct du vide).
- WebKit 27.2 réel en sandbox isolée : PASS, 8 groupes, 375×812 et 390×844, 29 produits, températures 3,5/−18/0, emballages, remarque, position, sauvegarde/reprise, original et options. Auth, Storage et RPC simulés, données fictives ; aucun scan payant.
- Tablette 1024×768 et 834×1112, ordinateur 1440×900 : contrôles de présentation conservée réussis dans ce même scénario.
- Capture `captures/20261208-receipt-compact-phone.jpg` inspectée visuellement.
- Le build pilote exécute également le scénario sous Chromium avant publication de l’aperçu.

Aucun essai physique iPhone/iPad réalisé. Aucune migration, nouvelle extraction, écriture métier ou changement de droits. La lecture existante sera affichée sans nécessiter de rescan.
