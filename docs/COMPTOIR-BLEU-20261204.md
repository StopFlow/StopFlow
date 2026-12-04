# Comptoir bleu : réception et catalogue central

Branche unique : `pilot/stopflow-v1-20261117`. Projet unique : `mmrdpyhoawwoplbzqwag`.
Référence : `~/Downloads/StopFlow-Comptoir-bleu.html` (présentation seulement, aucune donnée illustrative importée).

## Parcours

- Charte commune : bandeau bleu, surfaces claires, cibles tactiles, menus et droits existants conservés. Le plan Restaurant & Taverne et l’éditeur ne changent pas.
- Contrôle sur toute la largeur. L’original privé s’ouvre en grand, avec zoom/rotation et pointage disponible, puis retour à la même ligne. Température et emballage restent directement accessibles ; un vide n’est pas zéro. Options secondaires regroupées.
- Articles/Fournisseurs : mêmes fiches et tables centrales que Général. Recherche référence/nom, filtres fournisseur/unité, tris, fiche et graphique sans données fictives ; accès aux articles inactifs conservé. Un point par bon, classé à la date du document. Les prix de bases fiscales inconnues sont indiqués comme tels, sans comparaison HT/TTC implicite.
- Les prix lus restent dans le brouillon. La publication serveur ne se produit qu’après finalisation confirmée du contrôle/PDF, avec les habilitations existantes. Un opérateur sans droit Articles peut terminer son contrôle ; le responsable peut reprendre séparément la publication. Aucun élargissement de droits.
- Même fournisseur pour toutes les pages. Correspondance unique exacte, ou création avec le droit Fournisseurs ; ambiguïtés laissées à confirmer. Les références conservent leurs lettres et zéros initiaux. Aucun rapprochement fondé sur la seule désignation.

## Persistance

`receipt-central-catalogue.sql` ajoute une publication idempotente et un point d’entrée restreint de reprise. Le contrôle finalisé est sa source immuable. Le verrou du document et celui du couple fournisseur/référence protègent deux publications concurrentes. Une erreur catalogue n’annule pas un contrôle déjà valide ; elle laisse une trace sûre et une reprise distincte. Un ancien bon ne remplace pas le dernier prix d’un bon plus récent. La base fiscale absente reste NULL.

`receipt-central-supplier-contact.sql` transmet uniquement les cinq champs de coordonnées acceptés par l’API centrale existante. Les instantanés de contrôle, PDF et originaux ne sont pas modifiés lors d’un rattachement tardif.

## Cordier 808758

Contrôle terminé le 04/12/2026, document daté du 19/11/2026. Publication autorisée réalisée sur le pilote : un fournisseur Cordier Food Group, neuf produits et neuf relevés de prix, aucun manquant ni consigne ajouté aux articles. Réf. 189020 : 6,68 EUR/pièce, sac de 2,5 kg conservé dans la désignation. HT/TTC absent de la lecture : aucun HT inventé.

Empreintes identiques avant/après publication : lecture, brouillon de contrôle, toutes les versions de contrôle et tous les fichiers. Aucun scan payant, aucune température fictive ni modification d’original.

## Qualification

Tests isolés : PostgreSQL 18.6 jetable, Auth simulée, rôle d’installation non superutilisateur ; 19 contrôles dont finalisation, permissions, concurrence, ordre des dates et absence de doublons. Nettoyage confirmé. Modèle catalogue : 9 contrôles ; réconciliation : 17 contrôles.

Navigateur complet : Chromium 156 et WebKit 27.2, données et HTTP Auth/REST/Storage simulés, SDK réel. Les essais physiques iPad restent distincts et ne sont pas annoncés comme réalisés. Les contrôles pilote de rattachement/catalogue et de conservation des données sont réels via SQL sous l’identité applicative existante, sans nouvelle connexion ni scan.
