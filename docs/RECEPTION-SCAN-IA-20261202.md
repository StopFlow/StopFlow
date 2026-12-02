# Réception marchandises — essai IA borné, 2 décembre 2026

Branche unique : `pilot/stopflow-v1-20261117`. Projet unique : `mmrdpyhoawwoplbzqwag`. R3 Réservations et permissions métier conservées.

## Parcours

Après photo/import : **Scanner avec l’IA**, puis **Scan classique**. Même choix sur un brouillon ; une nouvelle lecture explicite passe par le rapprochement existant. Les corrections humaines, températures, observations et choix catalogue sont conservés ; un rapprochement ambigu demande une vérification. La fiche commence repliée, conserve le pointeur de progression et présente les lots avec leur article. Original privé inchangé ; rotation appliquée à une image dérivée. PDF natif accepté jusqu’à 20 pages ; un PDF tourné manuellement exige une photo de page ou son orientation d’origine.

Un clic IA seulement transmet le document à OpenAI. Aucun appel à l’ouverture, à la réouverture ou pour le PDF. Les lots sont enregistrés dans le brouillon et le contrôle canonique, puis imprimés dans le PDF versionné. Le catalogue est interrogé après extraction.

## Serveur et budget

Responses API, modèle épinglé `gpt-5.4-mini-2026-03-17`, sortie JSON stricte, `store:false`, sans relance HTTP automatique. Image JPEG orientée, maximum 2048 px ; PDF original passé comme fichier. Le pointage IA est approximatif, pas une cellule OCR précise. Les géométries précises déjà disponibles restent conservées à orientation identique.

Tarifs standard consultés : entrée 0,75 $/million de tokens, sortie 4,50 $. Le coût enregistré est une estimation conservatrice sans déduction de cache. Sortie limitée à 16 000 tokens. Une réservation atomique de **0,40 $ avant chaque appel** couvre même 400 000 tokens d’entrée + 16 000 de sortie (0,372 $). Budget total fixé à **5 $**, maximum **10 bons distincts** ; un rescan consomme une nouvelle analyse du même bon. Le verrou PostgreSQL sérialise les réservations concurrentes. Les analyses incertaines gardent leur réservation ; aucune remise à zéro ni remboursement automatique.

Le serveur authentifie l’utilisateur avec son JWT et les droits département existants. Un secret technique distinct, limité au serveur Preview, protège le registre : son empreinte seule est conservée en base. Aucun rôle privilégié Supabase ni secret OpenAI n’est placé dans le frontend. Les tables de suivi privées ne sont pas lisibles directement. Administration dans Général → Paramètres et dans Réception marchandises pour l’administrateur : scans, tokens connus, coûts estimés et budget engagé, par bon et au total.

## Activation de la clé

Vercel → **stopflow-app → Settings → Environment Variables** : nom `OPENAI_API_KEY`, type **Sensitive**, environnement **Preview**, branche **pilot/stopflow-v1-20261117 uniquement**. Ne pas sélectionner Production. Utiliser une clé d’un projet OpenAI dédié et configurer aussi ses alertes de dépenses. Ne pas communiquer la clé dans le chat ou la committer. Un nouveau déploiement Preview est nécessaire après ajout pour que la fonction la reçoive.

Sans clé, le bouton explique le blocage, n’effectue aucune analyse et ne consomme aucun budget ; Scan classique reste utilisable.

## Références officielles

- https://developers.openai.com/api/docs/models/gpt-5.4-mini
- https://developers.openai.com/api/docs/guides/images-vision
- https://developers.openai.com/api/docs/guides/structured-outputs

## Limites de preuve

Aucun appel OpenAI facturé pendant la préparation : clé absente. La fixture structurée reprend un document fictif de 30 produits, avec BabyTop Black Angus et lot 276727 sur une seule ligne, Gouda réf. 200001 et cautions 201/226 séparées. Elle valide l’intégration, pas l’exactitude du moteur sur le Cordier original. L’original privé du bon 808758 n’a pas été téléchargé ni modifié par ces tests ; sa transcription réelle reste à vérifier avec une session pilote autorisée et la clé configurée. Aucun essai physique iPad réalisé.

## Vérifications exécutées

- Modèle/normalisation : PASS, 30 assertions synthétiques.
- API réelle en processus local : PASS, 8 groupes, HTTP OpenAI simulé ; transformation Sharp et lecture de PDF réelles. Deux demandes concurrentes : un seul POST fournisseur.
- PostgreSQL 18.6 jetable : PASS, 20 contrôles du SQL réel, rôle d’installation non superutilisateur et Auth simulée ; plafonds, concurrence, droits, cache, budget incertain, lots canoniques. Cluster arrêté et répertoires supprimés.
- Chromium 156.0.8078.4 et WebKit 27.2 : PASS du parcours IA complet (8 groupes par navigateur), page complète avec SDK réel, Auth/Storage/PostgREST et réponse OpenAI interceptés. Import d’une image fictive de 30 produits, 2 bacs ; rescan préservant température 3,5 °C et correction ; réouverture ; refus budget/clé ; suivi administrateur ; génération PDF réelle avec lots et annexe ; portrait. Toucher émulé, aucun iPad physique.
- Régressions ciblées : versions/lecture partagée 6, reprise 12, anciennes cautions 36, progression/prix 43 ; PASS. Carte mémoire : PASS navigateur Chromium sur fixtures.
- Projet pilote réel : migration additive installée ; budget 10 bons/5 $, zéro scan engagé, aucune lecture directe du registre par authenticated, aucune exécution anon. Empreinte du Cordier inchangée avant/après migration. Aucun nouvel avertissement de sécurité Supabase ; deux informations RLS sans politique correspondent aux nouvelles tables privées volontairement inaccessibles directement.

Régressions navigateur liées : fiche guide Chromium PASS 18 groupes ; carte mémoire Chromium PASS 12 groupes. Captures inspectées à 1024 × 768.
