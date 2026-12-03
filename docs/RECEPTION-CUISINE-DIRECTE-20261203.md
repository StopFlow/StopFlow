# Réception marchandises — mesure sur la ligne — 3 décembre 2026

Branche pilote `pilot/stopflow-v1-20261117`, base `06a87e8`, édition `20261203-cuisine1`, Supabase `mmrdpyhoawwoplbzqwag` uniquement. R3 conservée. Aucun SQL, rôle, seuil de température ou budget modifié.

## Parcours réalisé

- Une fiche fournisseur non modale au niveau du bon, préremplie avec les coordonnées réellement disponibles. Le rapprochement unique utilise les identifiants fournisseur et les noms exacts, bloque les contradictions de TVA ou de destinataire et ne crée jamais une fiche automatiquement. L’enregistrement explicite réutilise la RPC et les droits existants. Nom commercial et raison sociale restent distincts dans la lecture persistée ; les coordonnées partagées utilisent les champs fournisseur existants. Les champs corrigés restent conservés.
- Une page complémentaire hérite du fournisseur. Une contradiction explicite est conservée à part dans le brouillon : ses produits ne sont pas ajoutés, le contrôle reste utilisable et la finalisation demande une vérification humaine. Une confirmation de rattachement réutilise la lecture déjà obtenue.
- Température directement à côté du nom des produits frais/surgelés reconnus, même sans fournisseur ou catalogue. Pavé existant, virgule et signe moins ; valeur vide par défaut. Papier WC, sacs-poubelle et consignes sans commande ; catégorie indéterminée avec « Ajouter une température ». Les catégories et mesures humaines restent prioritaires.
- Emballage Oui/Non directement sur chaque produit ; Non ouvre la remarque. Les détails, écarts et contrôle humain existants sont conservés.
- Catalogue : ✓ Enregistrée / ✕ Nouvelle ; À vérifier uniquement pour une référence absente, incertaine ou ambiguë. Fournisseur manquant signalé une fois. Enregistrement explicite et prix existants préservés.
- Photo à gauche, toucher bref pour ouvrir l’original ; glisser/pincer n’ouvre pas la visionneuse. Rotation et pointage conservés. Options du document regroupe la page supplémentaire, le scan classique, la réutilisation et la relance payante confirmée.
- Fiche compacte, rubriques accessibles, sauvegarde et reprise existantes. Nouvelle lecture réussie ramenée en mode contrôle ; aucune relance automatique.

## Résultat Cordier existant et limites

Brouillon réel relu en lecture seule, révision 10 au départ : **9 produits livrés, 1 manquant, 2 consignes**. Aucune mesure fictive ni fournisseur créé dans ce dossier. Le rejeu d’une copie locale du brouillon retrouve la température et l’emballage après sérialisation/réouverture ; la source est inchangée.

Le résultat IA enregistré ne comporte que le nom fournisseur, sans adresse/TVA/coordonnées structurées. Ces valeurs ne sont pas inventées ni recherchées chez un tiers. Le contrat d’une prochaine lecture explicite accepte ces informations d’émetteur ; les anciens résultats restent compatibles et réutilisables, sans changement d’empreinte de cache ni de plafond. Aucun appel OpenAI réel pendant cette mission.

## Vérifications

- Modèles : fournisseur unique/ambigu/contradictoire, destinataire distinct, page complémentaire, reconnaissance des produits froids/non alimentaires, références et préservation de corrections ; ancien contrat IA compatible.
- Page complète + SDK réel : Chromium 156 et WebKit 27.2, neuf groupes ciblés sur un document fictif de structure comparable : température BabyTop directe sans catalogue, 3,5 puis −18, emballage/remarque, brouillon/reprise/rechargement, fournisseur unique/référence mémorisée, original au toucher, portrait, contradiction de page sans appel payant.
- Auth, REST, Storage et OpenAI simulés dans ces navigateurs. Photographie de substitution fictive, pas l’original Cordier envoyé à la sandbox. Générateur PDF réel vérifié dans les régressions associées.
- Régressions Chromium : guide 18 groupes sur 30 lignes et au moins cinq articles complets visibles, mémoire 12, bacs 8, API/lecture IA 19. Les sélecteurs suivent Options du document et les contrôles réellement visibles.
- Aucun essai physique iPad effectué par Codex ; zoom, clavier et défilement restent à confirmer sur l’appareil.

## Essai iPad court

Cuisine → Réception marchandises → Reprendre le bon 808758. Sans scanner : toucher « Saisir la température » du BabyTop, saisir uniquement une mesure réellement effectuée, choisir l’emballage, garder en brouillon puis reprendre. Vérifier 9 / 1 / 2 et la mesure retrouvée. Les nouvelles coordonnées fournisseur absentes de l’ancien résultat restent à vérifier sur l’original avant enregistrement.
