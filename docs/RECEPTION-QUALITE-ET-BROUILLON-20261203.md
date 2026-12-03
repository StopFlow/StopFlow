# Réception : qualité de lecture et reprise — 3 décembre 2026

Branche `pilot/stopflow-v1-20261117`, Supabase pilote `mmrdpyhoawwoplbzqwag` uniquement. Base de livraison : `8b4163d2554d5559cfc4730206ac42a50d888169`. Édition `20261203-quality1`. Aucune migration, modification des droits ni analyse OpenAI réelle pendant cette correction.

## Résultat existant, lu sans modification

La tentative du 3 décembre à 09:37:51 Europe/Brussels est terminée. Son résultat normalisé contient déjà seulement **6 produits et 1 consigne**. Trois entrées annoncées comme manquantes sont en réalité deux sous-totaux et un titre de rubrique. Le rendu précédent déplaçait ces trois entrées dans les produits : le compteur apparent de neuf ne prouvait donc pas neuf articles livrés.

Le numéro extrait ressemble au numéro de TVA plutôt qu’au numéro du bon. Une désignation de second article figure parmi les lots du premier, et un lot est tronqué. Les références, valeurs et produits absents ne peuvent pas être reconstruits à partir du résultat normalisé. La réponse brute du fournisseur IA et les images préparées de cette tentative n’ont pas été conservées.

Le rejeu local du résultat existant, sans écriture ni dépense, conserve **6 produits, 1 consigne**, écarte les trois faux articles et signale le mélange article/lot. Les anciennes lignes et leurs éventuelles saisies restent dans `excluded_lines` ; rien n’est fabriqué pour atteindre le nombre attendu.

Attendu communiqué pour le prochain essai Cordier : 9 produits livrés, 1 article manquant sur le papier et 2 consignes. Cela **reste à confirmer par la prochaine lecture réelle**. Gouda absent, article regroupé avec un lot, bas du tableau omis, quantité livrée nulle et deuxième consigne ne sont pas déclarés corrigés sur l’image historique.

## Original et orientation : limite explicite

Métadonnées de l’original `image.jpg` : 2 529 037 octets, SHA-256 `89d3b1fdbc5417389b691dc8da01421787fdfd4e01a2af89a37aec6b30fa9ef5`. Recherche par taille dans tout Téléchargements : aucun candidat, aucune entrée illisible. `IMG_2422.HEIC` est une photo de l’écran, pas cet original.

Le connecteur Supabase disponible permet la lecture SQL, mais pas le téléchargement authentifié de Storage. Aucun contournement de ce stockage privé n’a été ajouté. L’orientation textuelle et la lisibilité des petites cellules de la photo historique **n’ont pas été inspectées**. La rotation enregistrée de 0° ne prouve pas une image textuellement droite.

La préparation respecte désormais, avec tests d’image : orientation EXIF, puis rotation explicite de l’opérateur. Une vue entière est accompagnée, pour une grande image, de détails locaux à plus haute résolution couvrant le haut, le milieu et le bas. Il s’agit du même document dans **un seul** appel ; les recouvrements ne doivent pas créer de doublons. Les coordonnées restent relatives à la vue entière, ou indisponibles en cas de doute. Les dimensions, rotations et empreintes des images préparées sont conservées dans le résultat et la page. `text_orientation_verified=false` évite de prétendre à une détection automatique du sens du texte.

Le modèle, le plafond de sortie, les réservations budgétaires, l’identifiant d’envoi, le cache et la confirmation de relance payante restent inchangés. Aucun changement de version de fingerprint ne force un nouveau scan. Le prochain essai payant appartient à Quentin.

## Corrections génériques

- Les libellés de comptabilité et titres sont exclus même précédés de ponctuation. Les articles réels sans référence, répétés, non alimentaires ou de quantité nulle restent présents.
- Les articles imprimés comme manquants restent dans une rubrique distincte. Un signalement humain « manquant » conserve son parcours et ses mesures sauvegardées.
- Un texte ressemblant à une autre désignation dans les lots est conservé comme texte à rapprocher ; il n’est plus présenté comme lot confirmé. Aucun chiffre n’est complété.
- Le numéro possiblement fiscal est signalé. Une nouvelle lecture différente du numéro ou de la date est proposée explicitement ; elle ne remplace pas une saisie humaine silencieusement.
- Les instructions de lecture imposent le bas complet du tableau, les lots intégraux et la cohérence de chaque ligne, sans catalogue ni valeurs figées propres à Cordier.

## Brouillon et original

« Garder en brouillon » attend la sauvegarde, la relecture du document et la liste actualisée. Il retourne ensuite à Réception marchandises avec « Brouillon enregistré » et Reprendre. Une saisie plus récente que l’instantané sauvegardé garde la fiche ouverte. Un échec garde les saisies et propose Réessayer ; un résultat incertain reprend l’intention initiale, sans doublon.

Le test a reproduit la reconstruction de la fiche au blur d’un champ de correction, qui détachait le bouton touché avant son clic. Le refresh du catalogue ne remplace plus ce bouton pendant son activation.

« Ouvrir l’original » présente une grande fenêtre avec Télécharger l’original et Fermer. La photo privée déjà vérifiée est réutilisée. Le téléchargement conserve les octets originaux et vérifie leur taille/SHA-256 ; ni transformation graphique, ni URL publique, ni sauvegarde ou scan déclenchés. Ouvrir/fermer conserve le brouillon.

## Qualification

- Rejeu du résultat réel en local : 6 produits / 1 consigne / 3 faux articles exclus / 1 mélange de lot signalé ; source inchangée, aucun appel IA.
- Normalisation synthétique : PASS, 24 assertions ; 9 produits, 1 manquant et 2 consignes sur une autre structure fictive, répétitions, référence absente, zéro, nettoyage idempotent et saisies conservées.
- Préparation d’images Sharp réelle : PASS, 21 assertions ; rotation 0/90°, EXIF, couverture et recouvrement des détails, conservation du bas et largeur accrue des petites colonnes. Aucune affirmation de lecture sémantique du bon réel.
- Modèle/API : PASS, 57 assertions et 12 groupes, fournisseur OpenAI simulé ; cache, usage, budget, réponse perdue et refus préservés.
- Page complète, SDK réel, Chromium 156.0.8078.4 / WebKit 27.2 : 18 groupes chacun. Auth/PostgREST/Storage/OpenAI simulés ; save→accueil, reload→reprise, photo/température/correction, refus puis réessai, perte après commit sans doublon, saisie récente conservée, original téléchargé à empreinte identique, titres exclus et manquant séparé, PDF réel.
- Régressions directement concernées : guide Cuisine 18 groupes et carte mémoire 12 groupes sous Chromium, avec PDF généré réellement et services HTTP simulés.
- Aucun essai physique iPad ni téléchargement réel de cet original Cordier effectué par Codex. L’exactitude 9/1/2, le lot complet et la correspondance des colonnes nécessitent le prochain essai réel du propriétaire.

Les résultats et originaux métier ne sont pas inclus dans le commit ou la sandbox. La base pilote n’a été consultée qu’en lecture seule.
