# Réception — progression sur smartphone, 8 décembre 2026

Base pilote 9a3083be9d80ae578cd87739bf114274e8297a65 ; branche pilot/stopflow-v1-20261117, Supabase mmrdpyhoawwoplbzqwag uniquement. Aucune migration, écriture métier ou extraction.

## Comportement

À 600 px maximum en portrait, une température requise et vide porte un contour bleu et le libellé « Température à saisir ». La mesure facultative reste neutre. Le prédicat temperaturePending est appelé à la fois par le rendu et par problem(), utilisé lors de Terminer la réception. Les conditions précédentes sont conservées : produit/catalogue/choix opérateur, manquants exclus, zéro valide, vide distinct de zéro.

La progression conserve l’ensemble des contrôles existants. Un produit complet affiche ✓ Contrôlé et son nom en vert. Un emballage non conforme reste signalé en rouge même lorsque sa remarque a permis de compléter le contrôle. Sans remarque nécessaire, il reste à contrôler. Les mises à jour d’une saisie modifient le badge et la classe en place ; les rendus du clavier et des choix conservent le mécanisme de restauration de la position.

Les couleurs et le nouveau libellé sont limités au smartphone. Présentation tablette/ordinateur conservée. Lecture, prix, catalogue, PDF, droits et reprises réseau inchangés.

## Preuves

- PASS : 10 groupes ciblés du modèle, mesures requises/catalogue/facultatives, 3,5/−18/0, vide/valeur invalide, emballage et remarque, produit manquant.
- PASS : modèle de progression existant, 47 contrôles ; modèle de prix smartphone, 10 groupes ; régressions de reprise/références/saisies.
- PASS WebKit 27.2 en sandbox isolée : 9 groupes navigateur, 375×812 et 390×844, 29 produits, contour et libellé, facultatif neutre, vert, anomalie persistante, saisies/position, sauvegarde/reprise, original et options. Contrôles de conservation à 834×1112, 1024×768 et 1440×900.
- Capture réelle du navigateur inspectée : captures/20261208-receipt-temperature-phone.jpg, données fictives.
- Le build pilote conserve le contrôle Chromium du même scénario et ajoute le test de règle au contrôle de livraison.

Auth, RPC et Storage simulés ; SDK et navigateur réels, gestionnaires API locaux. Aucun scan payant, aucune donnée du bon METRO réel modifiée. Essai physique iPhone/iPad non réalisé.

Le premier build a refusé une assertion historique de receipt-kitchen-scenario : textContent concaténait le libellé masqué du smartphone à celui de la tablette. L’assertion contrôle désormais le texte des enfants visibles, avec les mêmes valeurs attendues (libellé, facultatif et mesure). Aucun contrôle supprimé et aucun code applicatif modifié pour ce correctif de test.

Le second build a reproduit la même assertion : le relevé Chromium isolé a identifié un état transitoire avant visibilité/style (getComputedStyle vide), puis, une fois la fiche prête, le libellé smartphone était bien masqué. Le scénario attend désormais une fiche visible et la règle de masquage active, puis vérifie innerText sans les sauts de ligne. Aucune temporisation arbitraire, aucun contournement de l’assertion. Le parcours Cuisine complet a été exécuté dans le navigateur Chromium 156.0.8078.4 isolé : PASS, 9 groupes, notamment mesure/emballage, sauvegarde/reprise, original, fournisseur et page supplémentaire. Le code applicatif est inchangé depuis le premier PASS WebKit/Chromium smartphone.
