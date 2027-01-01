# Recettes et Cha-Croque · 1er janvier 2027

## Parcours en cuisine

Depuis Cuisine → Recettes, sélectionnez **Nouvelle recette**. Renseignez le nombre d’unités réellement obtenues et choisissez portion, pièce ou barquette. Ajoutez les articles par nom, fournisseur ou référence. Le choix reste lié à cette offre fournisseur. Les deux accès ouvrent le même livre de recettes.

- Pour une offre au poids ou au volume, choisissez g, kg, ml, cl ou l selon la dimension de l’achat.
- Pour une boîte, une pièce ou un autre format ambigu, indiquez le contenu du **colis total** auquel s’applique le prix. Exemple fictif, 30 pièces pour la boîte entière, ou 2,5 kg pour un sachet. Il ne faut pas multiplier ce contenu par le conditionnement une seconde fois. Si l’unité ou la taille facturée change, la conversion doit être revue.
- Dans **Main-d’œuvre et autres frais**, saisissez le temps de travail du lot en minutes entières. Deux personnes occupées 45 minutes représentent 90 minutes. Une cuisson sans intervention ne compte pas comme du travail actif.
- Les personnes qui modifient la recette et voient les coûts peuvent saisir un forfait horaire pour cette seule recette. Le champ reste vide par défaut. Si le temps est positif et le tarif absent, la recette peut être enregistrée, mais le total, le coût unitaire et la marge sont suspendus. Il s’agit d’une estimation, indépendante des salaires des collaborateurs. Avec zéro minute, aucun coût de travail ne s’ajoute. La fiche de cuisine et le PDF peuvent indiquer le temps cumulé, sans divulguer le tarif.
- Utilisez les autres frais HTVA pour l’énergie et les emballages. Si un montant inclut déjà la main-d’œuvre, retirez-la avant d’inscrire un temps pour éviter un double comptage. Le prix de vente HTVA est un montant par unité produite. Laissez-le vide si le tarif reste à décider.
- Dans la fiche enregistrée, changer **Quantité à préparer** ajuste les ingrédients, les matières et les frais à titre indicatif. La fiche de référence ne change pas. Pour corriger le rendement réel, modifiez la fiche.
- Les quantités ne sont pas arrondies à des colis entiers. Le cuisinier décide du traitement des fractions de pièce.
- Quand le rendement est exprimé en barquettes, les quantités de la recette doivent couvrir l’ensemble de ces barquettes. Il n’y a pas de conversion automatique entre barquettes et pièces.

La fiche utilise le prix du colis HTVA déjà remisé. Elle suit les factures appliquées et les bons appliqués ou réceptionnés, datés au plus tard du jour belge. Les pièces écartées ne contribuent pas au calcul. À date égale, la facture passe en premier, puis la source courante d’Articles départage les prix divergents. Une ambiguïté persistante, un prix absent, nul ou TVAC, une conversion manquante ou une référence inactive empêchent de présenter un coût total. La lecture se refait à l’ouverture, après enregistrement et lors de l’actualisation. Une consultation visible hors saisie se met à jour au retour de fenêtre et chaque minute. Aucun prix calculé n’est inscrit dans les achats ou la fiche.

Main-d’œuvre = minutes cumulées × forfait horaire / 60. Coût de fabrication = matières + main-d’œuvre + autres frais saisis. Coût unitaire = coût de fabrication / rendement. Ratio matière = 100 × coût matière unitaire / vente HTVA. Marge unitaire = vente HTVA − coût unitaire. Les calculs gardent les décimales jusqu’à l’affichage. La marge ne couvre que les frais renseignés. Une simulation fait varier le temps et les frais proportionnellement à la quantité. Pour une fabrication réelle plus rapide ou plus lente, corrigez le temps dans la fiche.

## Préparation et fiche PDF

1. Dans **Nouvelle recette** ou **Modifier**, écrivez la préparation. Un retour à la ligne crée une étape. N’indiquez aucune donnée privée ou financière dans les champs visibles en cuisine.
2. Pour une relecture facultative, cliquez sur **Corriger et mettre en page avec l’IA**. Confirmez uniquement si le texte de préparation peut être envoyé à OpenAI. Le catalogue et les champs financiers restent dans StopFlow.
3. Vérifiez le sens, les ingrédients, les gestes, les durées, les quantités et les températures. Le contrôle automatique de certaines mesures ne garantit pas la fidélité de la proposition. **Garder mon texte** écarte la proposition. **Utiliser ces étapes** la copie dans le brouillon. **Rétablir mon texte** permet de revenir immédiatement au texte initial avant une nouvelle saisie.
4. Adaptez si nécessaire puis choisissez **Enregistrer**. Si l’IA est indisponible, la rédaction et la sauvegarde manuelles restent possibles. Pour modifier ensuite, rouvrez la recette, cliquez sur **Modifier**, corrigez et enregistrez une nouvelle version.
5. Le bouton **Fiche PDF** ouvre la version enregistrée au rendement d’origine, y compris si une autre quantité est simulée à l’écran. Le PDF ne reprend aucun champ financier. Le serveur lit les données techniques et conserve le PDF en privé. En cas d’interruption après la sauvegarde, **Fiche PDF** permet de produire le document manquant. Seule la version courante est accessible. Une copie téléchargée peut être modifiée en dehors du logiciel sans changer le document dans StopFlow.

## Accès

La direction ouvre Équipe, choisit la personne et règle **Recettes** ou **Cha-Croque**. Aucune affectation de compte n’est effectuée à l’installation. L’administration conserve son accès intégral habituel.

| Droit global | Portée |
| --- | --- |
| recipes.view | Lecture des fiches et des PDF, adaptation temporaire des quantités. |
| recipes.manage | Création, modification technique et correction IA avec consultation. Recherche des offres Cuisine, et Salle si le catalogue Salle est accessible. |
| recipes.costs | Consultation des prix et coûts. Avec modification technique, saisie des frais du lot. |
| recipes.margin | Lecture du tarif, du ratio et de la marge avec accès aux coûts. |
| recipes.sales | Lecture et modification du prix de vente avec consultation. |
| chacroque.view | Accès à l’atelier en travaux. L’outil commun nécessite également la consultation des recettes. |

La case **Tout le module** porte sur le groupe concerné. Cumuler la consultation des coûts et la modification des tarifs donne les deux montants utiles au calcul de la marge. Les notes de préparation sont visibles de tous les lecteurs, il faut en exclure les données financières confidentielles.

## Installation et contrôles

- Base Git de cette évolution, 4544ca99. Seul le pilote est concerné. Vérifier la migration enregistrée sous le nom stopflow_recettes_chacroque avant toute intervention. Ne pas rejouer le fichier déjà installé.
- Complément depuis 29d1fcc8, migration stopflow_recipe_sheets après stopflow_recettes_chacroque. PDF privés, contrôle de la révision et journal des consommations sans les brouillons. Le point d’entrée /api/recipe-sheet vérifie la session via la fonction pilot_recipe_sheet et la preuve du serveur déjà utilisée pour les menus. Le PDF fonctionne sans clé OpenAI. Aucune nouvelle variable pour le pilote.
- Une confirmation par appel IA. La réservation et le suivi de consommation sont propres aux recettes. Plafond d’essai estimatif cumulé de 0,50 USD, sans renouvellement automatique. Les demandes incertaines conservent une réservation prudente si la consommation est inconnue. Aucune relance automatique. Avant de modifier le modèle ou le plafond, réévaluer les montants de la migration avec la direction.
- Complément depuis 99647ea0, migrations stopflow_recipe_labour puis stopflow_recipe_rate_optional après stopflow_recipe_sheets. Les anciens clients qui omettent les champs préservent les valeurs. L’édition technique autorise workMinutes. L’édition technique et le droit de voir les coûts sont requis ensemble pour écrire hourlyRate. Seul le temps de travail passe dans le PDF.
- Table privée pilot_recipes, règles de consultation et d’écriture côté serveur, version de fiche obligatoire. Le navigateur n’enregistre aucune recette dans son stockage persistant. Les modifications simultanées sont refusées. Les montants masqués ne sont ni renvoyés ni écrasés par l’éditeur technique.
- Les fonctions publiques pilot_recipe_book et pilot_recipe_save s’exécutent sous le rôle de l’appelant. La lecture limitée et l’écriture contrôlée passent par les fonctions privées sf137_book et sf137_save. Les droits restent ceux de profile_permissions et du contrôle des comptes actifs.
- Tester avec Node 22 ou supérieur et @electric-sql/pglite 0.6.3 dans un dossier de dépendances isolé et accessible par NODE_PATH. Exécuter `node --test tests/recipes.cjs tests/recipe-sheets.cjs tests/pilot-team-ui.cjs`. Pour les parcours tactiles, définir STOPFLOW_AUTH_DIRECTORY vers l’application assemblée et utiliser playwright-core et Chromium. Exécuter `node tests/recipes-browser.cjs` et `node tests/pilot-team-permissions.cjs`. CHROMIUM_PATH peut indiquer le binaire pour le test Recettes. Les demandes de connexion, les données de l’équipe et les réponses IA sont simulées. Les opérations des recettes passent par PostgreSQL en mémoire et le rendu PDF utilise pdf-lib du projet.
- En cas de retour au code antérieur, préserver les fiches et les droits en base. Vérifier la compatibilité des formulaires Équipe avant toute modification des accès via une version plus ancienne.

Le suivi historique des coûts, les sous-recettes, la gestion commerciale, la production, les lots, les livraisons, Octopus et les publications de marque restent hors de cette première livraison. Aucune commande, facture ou publication externe n’est émise.
