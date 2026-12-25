# StopFlow · Relevé ergonomique du 25 décembre 2026

Référence avant correction `7ad09ee`. Essais locaux sur le pilote avec des profils, clients et réservations fictifs. Les dimensions sont indiquées en pixels CSS.

## Anomalies reproduites avant modification

| Zone | Cas observé | Critère de vérification |
| --- | --- | --- |
| Bandeau des modules | Après le retour de l’accueil, deux marques se partagent la ligne avec le titre et la cloche. Débordement du titre sur téléphone, y compris à 390 px. | Un seul titre lisible, Accueil et outils accessibles, y compris avec encoche simulée. |
| Menu du compte | À 320 px, son bord gauche sort de 18 px. Juste après la connexion, la restauration différée de l’accueil peut aussi refermer le menu. | Toutes les commandes dans la fenêtre. Le menu reste ouvert au rappel différé et se ferme au second appui. |
| Cartes tactiles | Un seul appui peut ouvrir Inventaires puis déclencher Commandes. Équipe ouvre parfois l’ancien écran et le QR code peut sauter une étape. | Une seule destination par appui. Un glissement ne valide rien. |
| Menus Cuisine et Général | Le bouton + flotte sur des cartes du bas. Une page ouverte après défilement peut conserver la position précédente. | Personnalisation accessible sans masquer une action. Début de page visible à l’ouverture. |
| Réservations · date | À 320 px, la flèche du lendemain sort du cadre. Sur tablette de 768 px, Nouvelle réservation dépasse de 80 px. | Date, calendrier, deux flèches, services et création accessibles. |
| Réservations · plan | Sans tables liées, le pied à hauteur fixe coupe la légende et les boutons de 44 px à 320 px et de 10 px à 390 px. Le dessin dépasse sur les écrans bas. | Légende lisible avec et sans lien, zoom et agrandissement accessibles. |
| Réservations · liste et saisie | Peu de hauteur disponible pour les dernières lignes et les actions en bas des panneaux. | Dernière réservation et fin du formulaire atteignables par défilement. |
| Accueil, formulaires, réglages et plan | Plusieurs boutons, dont les services, le zoom et les résumés dépliables, mesurent moins de 44 px. | Agrandir les cibles courantes en gardant les groupes de commandes utilisables. |
| Lunchs et fournisseurs | À 320 px, la caméra gêne le titre du plat et une tuile carrée peut couper un nom long. | Titre et photo côte à côte, cartes adaptées à leur contenu. |
| Équipe | Sélection des droits uniquement ligne par ligne. | Sélection totale, partielle ou vide par module, tout changement soumis à enregistrement. |
| Général | Sur un téléphone, les icônes de Commandes, Anomalies et Checklists recouvrent le premier mot. | Placer l’icône dans le flux du texte et espacer les onglets de gestion. |
| Application installée | L’encoche de 47 px décale deux fois le bandeau du service. Le haut du calendrier devient inaccessible. | Compter la marge système une seule fois. Laisser le bouton de signalement dans la zone de titre de l’éditeur. |
| Éditeur du plan | À 320 px, les actions de la première barre se chevauchent et Centrer se lit lettre par lettre. | Donner la largeur disponible aux six boutons. Réserver une bande au zoom et laisser le bouton Propriétés accessible. |
| Assistant téléphonique | Plusieurs raccourcis sont trop petits et les boutons de validation des coûts manquent de place. | Cibles de 44 px et retour à la ligne sur petit écran. |
| Signalement | Après défilement, le bouton de signalement peut sortir de la fenêtre QR ou du panneau de personnalisation. Sur tablette il peut couvrir la cloche de Téo. | Réserver une place dans chaque fenêtre et garantir un accès séparé à la cloche. |
| Températures | Après passage du téléphone à une largeur de tablette dans WebKit, un appui sur ± pouvait ne pas inverser le signe. Petite croix du pavé numérique. | Conserver le clic tactile. Vérifier la saisie négative, positive puis négative avant enregistrement simulé. Croix de 44 px. |

## Correctifs et utilisation

Le navigateur termine le geste avant d’ouvrir la page. Les cartes conservent leur garde contre les glissements. Le titre du service est abrégé en « Réservations » sur téléphone. Le pied du plan s’ajuste à la largeur du panneau, aux tables liées et à la zone basse réservée par le système. Les commandes de fin de fiche mesurent au moins 48 px.

Dans **Général → Équipe**, choisir une personne et toucher **Tout le module**. Un trait signifie que le bloc est partiellement sélectionné. Une pression sur une case partielle coche le bloc complet. Une pression sur une case pleine vide ce bloc. Le compteur indique le nombre de droits inclus. Ajuster les exceptions avant d’enregistrer.

Les sélections Cuisine, Salle, Entretien & hygiène, Général, les trois blocs Gestion et Réservations sont distinctes. Les dépendances de consultation et modification des lunchs, suggestions et réservations sont reflétées à l’écran. La sélection seule n’appelle aucun enregistrement, ne confère aucun rôle administrateur et ne modifie aucun autre profil. Les règles du serveur restent en place.

## Contrôles sur données fictives

- **Téléphone** · 320 × 568, 375 × 667, 390 × 844, 430 × 932 et 844 × 390. Simulation supplémentaire de l’application installée à 390 × 844 avec 47 px en haut et 34 en bas, ainsi qu’un essai du bandeau à 402 × 870.
- **Tablette** · 768 × 1 024, 834 × 1 194 et 1 024 × 768.
- **Ordinateur** · 1 366 × 768 et 1 440 × 900.
- **Parcours** · Connexion, accueil, outils, cuisine et salle, réception, inventaires, commandes, checklists, températures, historique, lunchs, suggestions, remontées d’idées, messages, paramètres, anomalies, fiches fournisseurs, articles, équipe et QR. Les six onglets de l’assistant ont été ouverts sans appel. Pour les réservations, contrôle du haut et du bas de l’écran, des deux services, des annulations, des notes, de la fiche, du placement, de la saisie, du plan agrandi, de l’éditeur, des fermetures, des clients et de la gestion. Les entrées indisponibles ou en travaux ne sont pas activées.
- **Tests rejouables** · `tests/harmony-browser.cjs` examine notamment le bandeau, les icônes, l’ouverture tactile d’Équipe, la date et le pied du plan. `tests/pilot-team-permissions.cjs` contrôle les huit sélections et 14 décisions simulées, avec relecture des exceptions et traitement d’une réponse divergente. `tests/pilot-service-shell-browser.cjs` couvre les actions, placements, notes et facturation. `tests/pilot-release.cjs` vérifie le paquet.
- **Limites** · Chromium et WebKit avec données simulées, écrans redimensionnés et entrées tactiles. Les scénarios ne couvrent pas toutes les combinaisons de données, tous les claviers ou un appareil iOS physique. Aucun plan, appel, profil, client ou service réel n’est modifié par ces tests.
