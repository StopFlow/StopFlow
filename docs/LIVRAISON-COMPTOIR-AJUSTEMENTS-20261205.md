# Comptoir bleu — trois ajustements iPad — 5 décembre 2026

Branche exclusive : `pilot/stopflow-v1-20261117`, descendant de 7fd6b873c484b1e9abd2b134e9227c075ff36fc6. Aperçu exclusif du projet Supabase pilote mmrdpyhoawwoplbzqwag. Aucune migration, écriture métier ou modification des habilitations.

## Accès rapides

Un cadre commun contient le titre, Modifier et quatre emplacements égaux en grille 2×2. Chaque case vide ouvre les destinations actuellement autorisées ; la sélection remplit la case et mémorise le choix pour ce compte sur cet appareil. Modifier permet de remplacer, retirer et déplacer les destinations. La configuration v1 reste conservée ; la v2 maintient les cases vides et les positions. Les éventuels anciens raccourcis au-delà des quatre premiers restent conservés et disponibles dans le choix des destinations. Les droits sont vérifiés de nouveau au clic et à l’enregistrement ; la personnalisation n’accorde aucun accès.

## Lunch

Numéro ISO de semaine et dates entre les flèches. Les nouveaux lunchs contiennent les textes fixes « Croquettes au choix à la carte » et « Mousse au chocolat ou crème brûlée ». Seuls Plat 1 et Plat 2 sont à saisir ; un seul plat suffit. Les textes fixes seuls ne créent pas un lunch vide. L’aide IA ne reçoit que les plats remplis. Marqueur de présentation optionnel dans le contenu JSON existant, sans évolution SQL. Les anciennes semaines gardent intégralement leurs entrées, desserts et textes libres ; aucune réécriture automatique. Suggestions mensuelles inchangées. Le formulaire normal et Enregistrer tiennent à 1024×768 ; les propositions IA et les longs textes historiques peuvent défiler verticalement.

## Administration du scan

Suppression du panneau du parcours Réception Cuisine/Salle, y compris pour un administrateur qui travaille dans cet écran. Le suivi existant reste dans Général → Paramètres, exclusivement pour l’administrateur. Aucun changement de l’API, des plafonds, des identifiants d’analyse ou des protections de reprise/double appui. Aucun appel payant pendant le développement.

## Vérifications

- 16 groupes modèle/API simulée PASS : nouvelle carte fixe, ancien contenu préservé, semaines ISO à cheval sur l’année, menu partiel et anti-double appel.
- Page complète + SDK réel, Auth/REST/IA simulés : Chromium 156 et WebKit 27.2, profils Administrateur/Cuisine/Salle. Quatre cases et dimensions identiques, migration sans écraser v1, ajout/retrait, réouverture, routes autorisées/refusées, menu partiel, IA limitée aux plats, anciennes semaines et suggestions conservées. Paysage 1024×768 et 1180×820, portrait 768×1024, téléphone 390×844. Captures inspectées visuellement.
- Réception : contrôle complet sur fixtures de 30 lignes, session/storage simulés, API locale réelle avec fournisseur IA simulé et PDF réel. Le suivi est accessible depuis Paramètres et absent de la réception. Un contrôle WebKit prenait initialement la mesure du footer avant le recalcul sur animation frames (bas à 770 puis 754 px, fenêtre 768 px). Attente de deux images dans le scénario corrigée, seuil inchangé ; aucun changement applicatif pour ce point.
- Paquet Preview : 4 groupes PASS. Empreintes et versions actualisées, référence R3 e160453 conservée.
- Aucune validation physique iPad/iPhone et aucun appel OpenAI réel revendiqués.

Les captures synthétiques du build restent accessibles sous `/pilot-touch/menus/` dans l’aperçu. Vérifier READY et les fichiers effectivement servis avant d’annoncer la livraison.
