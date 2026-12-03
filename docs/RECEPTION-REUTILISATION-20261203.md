# Réutiliser la lecture, les références et les prix — 3 décembre 2026

Pilote seulement : branche `pilot/stopflow-v1-20261117`, Supabase `mmrdpyhoawwoplbzqwag`. Base : `163b098`. Édition : `20261203-reuse1`.

## Acquis et état réel

Quentin a confirmé sur iPad l’ouverture/téléchargement de l’original, la sauvegarde/reprise et le rescan. Ces essais physiques ne sont pas déclarés refaits par Codex.

Résultat existant du 3 décembre à 12:27:09 Europe/Brussels : terminé, 9 produits livrés, 1 manquant et 2 consignes ; 11 307 tokens entrants, 1 108 sortants, coût estimé **0,013467 $ US**. Aucun appel OpenAI réel pendant cette mission.

Le numéro 808758 est présent dans ce résultat, mais l’ancienne fiche portait encore un identifiant TVA. Le résultat était retenu dans une comparaison comportant 7 anciennes lignes et 11 nouvelles (produits + consignes), avec des demandes inutiles pour de simples différences de texte.

Le rejeu local sur les données existantes retrouve **9 / 1 / 2**, sans comparaison bloquante et avec le numéro 808758. Ce rejeu n’écrit ni dans le brouillon serveur ni dans le catalogue. Le navigateur reprend le résultat à l’ouverture, préserve le secours local et marque les changements à enregistrer normalement.

**Point de départ catalogue réel : aucune fiche fournisseur Cordier ni offre associée n’est encore enregistrée.** Une seule confirmation de la fiche fournisseur est donc nécessaire dans « Fiche fournisseur ». Aucun fournisseur, article ou prix réel n’a été créé par Codex. Sans fournisseur confirmé, « ? Référence à vérifier » explique cette étape ; une référence n’est jamais prétendue connue sur le seul nom du produit.

## Rapprochement et contrôle

- Même document/fournisseur et référence fiable unique : rapprochement automatique, identité de ligne, températures, emballages, écarts, remarques et corrections manuelles conservés.
- Références répétées : les lots permettent de distinguer les occurrences quand la correspondance est unique. Une ambiguïté impliquant une saisie humaine, ou une ancienne saisie absente, reste à décider explicitement.
- Le panneau ne présente que ces cas à risque. Les lignes nouvelles et les correspondances évidentes n’affichent plus un menu chacune.
- Une correction manuelle du numéro/date est suivie explicitement. Les numéros non fiscaux déjà corrigés sont conservés ; l’ancien numéro fiscal non corrigé reçoit la proposition lue.
- Un secours local d’une version plus ancienne reste signalé ; la protection de version serveur demeure active.

## Catalogue et prix

Le statut utilise fournisseur + référence : ✓ vert connue, ✕ rouge nouvelle référence lisible, ? référence/fournisseur à vérifier avec explication et action utile. Une ressemblance de nom n’attribue jamais le statut connu. « Enregistrer le produit » est une action explicite unique, conservant les informations lues. Les droits Articles du département restent nécessaires.

À la validation du contrôle, les prix lisibles et comparables des références déjà connues sont confirmés avec la date du bon et le document source. Les références nouvelles demandent d’abord l’enregistrement explicite du produit. Une température vide, une quantité ambiguë/nulle ou un prix fiscalement non identifié ne sont pas complétés artificiellement.

La comparaison conserve les bases HT/TTC distinctes et convertit seulement des unités physiques compatibles (par exemple ml vers L). Des prix du même jour sans ordre de confirmation fiable restent signalés comme non comparables.

La migration ciblée réutilise le verrou du document et le verrou fournisseur/référence. Un rescan, un double appui ou de nouveaux identifiants de lignes ne créent pas un deuxième prix identique du même bon, pour la même offre, unité, conditionnement et base. Le fournisseur d’une offre mémorisée ne peut pas être remplacé silencieusement. Aucun rapprochement entre fournisseurs sur le nom.

## Défilement

La fiche possède un défilement vertical unique. Les accès Produits livrés / Articles manquants / Bacs et consignes restent disponibles pendant une comparaison. La hauteur du poste de travail est calculée sur la surface disponible, y compris les changements de hauteur du clavier ; la barre d’enregistrement reste hors du contenu défilant et ne masque pas ses actions.

## Protection des scans

La reprise et « Réutiliser la lecture enregistrée » ne réservent aucun nouvel appel. Le serveur refuse une première analyse sans intention payante explicite et une relance forcée sans confirmation liée à la tentative précédente. Les anciens reçus locaux sont convertis en réutilisation, sans nouvelle facturation implicite.

« Relancer un scan payant » est séparé et ouvre une confirmation. Le résultat précédent, les métriques et les réservations inconnues restent conservés. Une relance confirmée possède un seul successeur de la tentative d’origine : dix demandes simultanées, une deuxième tablette ou une reprise après commit retrouvent cet identifiant, même si leurs identifiants HTTP diffèrent. Aucune répétition automatique après erreur. Plafonds 10 bons / 5 $ US inchangés.

## Vérification

- Rejeu du résultat réel en lecture seule : 9 produits / 1 manquant / 2 consignes ; neuf références distinctes ; numéro corrigé dans la copie de test.
- Modèle : 17 contrôles de rapprochement, lots, conservation des saisies, fournisseurs distincts ; 3 comparaisons d’unités/base fiscale ; 3 assertions sur les seuls menus de rapprochement à risque ; 4 cas de saisies absentes préservées, dont le zéro et le choix « bon uniquement ».
- API locale : 15 groupes, OpenAI et stockage simulés, cache et dix reprises sans appel supplémentaire.
- PostgreSQL **18.6 jetable** : 13 contrôles concurrence/budget/accès ; 10 contrôles références/prix, dont double appui, rescan, historique unique, fournisseurs distincts et refus employé sans droit Articles. Arrêt et suppression confirmés.
- Page complète + SDK réel : Chromium 156 / WebKit 27.2, 19 groupes chacun sur 30 lignes fictives, dont enregistrement de référence, statut vert, sections, reprise, prix, PDF et absence d’appel IA implicite. Chromium : geste tactile CDP ; WebKit : touchers et défilement programmatique. Aucun iPad physique manipulé par Codex.
- Guide Cuisine : 18 groupes Chromium, huit lignes complètes visibles dans la fixture 1024 × 768 et accès au reste par défilement.
- Les données métier du pilote sont conservées ; les seules installations serveur concernent les fonctions ciblées, sans modification de rôles ni remise à zéro du budget.

## Parcours iPad

Cuisine → Réception marchandises → Reprendre le bon. Vérifier 808758 et 9 / 1 / 2. Toucher directement Bacs et consignes. Confirmer une fois Cordier dans Fiche fournisseur, puis enregistrer explicitement les produits souhaités ; ils deviennent verts et seront reconnus sur le prochain bon. Garder en brouillon, puis Reprendre. Ne pas utiliser Relancer un scan payant pour ces vérifications.
