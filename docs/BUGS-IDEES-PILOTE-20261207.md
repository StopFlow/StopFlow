# Bugs & idées · pilote du 27 décembre 2026

Branche de travail : `pilot/stopflow-v1-20261117`. Référence V1 sauvegardée et conservée : `sauvegarde/v1-2026-12-07`, commit `96744b6eb9e86608d3451344acdcb7a8588124ae`. Projet Supabase exclusif : `mmrdpyhoawwoplbzqwag`.

## Parcours

Une icône de bug de 44 × 44 px reste dans le bandeau commun après connexion. Ce bandeau reste visible pendant le défilement. Une copie de la commande est accessible au même endroit au-dessus des fenêtres natives, des fenêtres de température et de l’éditeur plein écran, avec un emplacement réservé dans sa barre. Le formulaire ne demande que « Qu’est-ce qui n’a pas fonctionné ? ». Annuler rend l’écran et les saisies ; une réponse enregistrée et relue donne « Bug signalé, merci ». Une erreur garde la note et Réessayer, avec le même identifiant. Le texte est verrouillé pendant l’envoi et pendant la vérification d’un résultat incertain pour éviter de remplacer son contenu initial.

Le contexte est figé au toucher, avant le formulaire : module, écran, fenêtre et dernière action identifiables, catégorie du message d’erreur affiché, date/heure et révision/édition. Ces valeurs utilisent un vocabulaire fermé. Les textes arbitraires de la page, les champs métier, coordonnées client, URL, mots de passe, clés, console et photos ne sont pas joints. Les éléments inconnus restent vides. Les erreurs sont restituées sous une forme normalisée afin de ne pas transmettre des données privées éventuellement présentes dans un message. La note saisie est nettoyée des motifs identifiables de clé/jeton, URL, e-mail, téléphone ou mot de passe explicitement étiqueté.

**Général → Bugs & idées → Retours de l’équipe** montre les signalements et les idées à tous les membres actifs et approuvés. Filtrer par module, type ou statut. Le filtre **Traité ou résolu** conserve les solutions accessibles. **Mes retours** sélectionne les fiches de la personne connectée. Tout membre actif peut signaler un bug. La permission existante `ideas.share` continue de contrôler la création d’idées.

La direction seule modifie le statut et répond. Le statut apparaît à tout le monde. Avant de valider, choisir **Toute l’équipe** ou **Auteur et direction uniquement**. Une réponse partagée apparaît dans le suivi daté de la fiche. Une réponse individuelle, y compris une réponse antérieure à cette évolution, reste privée. L’action ne diffuse aucune alerte ou banderole. Les collègues ne reçoivent ni identité de l’auteur ni contexte technique. Éviter les renseignements personnels dans un texte partagé.

## Serveur

La migration `20261227101422_stopflow_pilot_feedback_team.sql` ajoute la lecture partagée via la fonction existante. Les deux valeurs de `view` sont `team` et `mine`. Les anciens appels restent compatibles et un ancien envoi ne peut pas rendre une réponse collective en l’absence du champ `audience`. Les règles de lecture directe des tables sont conservées. Les contrôles croisés sont dans `tests/feedback-team-pg.cjs` sur une base jetable en boucle locale et `tests/feedback-receipt-scenario.cjs` avec réponses fictives.

### Historique du 7 décembre

Migration générée avec Supabase CLI 3.4.0 en environnement jetable : `supabase/migrations/20261207090617_pilot_feedback.sql`. Installation additive sur le pilote sous le nom `pilot_feedback_20261207`. Colonnes ajoutées à `pilot_ideas`, RLS de lecture personnelle et administrateur, journal d’intentions privé. Aucune écriture directe accordée aux employés sur les retours, aucun accès anonyme, aucun droit sur les modules métier ajouté. Statuts versionnés, reprise idempotente et verrou transactionnel par identifiant de demande.

Les champs d’origine de l’idée existante ainsi que les empreintes des produits/offres/prix/réceptions/plans/tables/réservations/permissions sont identiques avant/après installation. Les essais de signalement sur le serveur pilote ont été annulés par ROLLBACK : 1 idée historique reste enregistrée, aucun signalement fictif ni intention de test conservé.

## Vérifications initiales du 7 décembre

- **25 contrôles SQL PASS**, PostgreSQL 18.6 jetable, installation par rôle non superutilisateur ; Auth/approbations simulées. Dix transactions concurrentes pour la même demande : une seule ligne. Reprise, séparation des auteurs, lecture administrateur, filtres, classement CAS, refus anonyme/en attente/désactivé, impossibilité d’écrire directement, contexte et journal sans secrets testés. Arrêt et nettoyage confirmés.
- **4 groupes de modèle PASS**, sans réseau : vocabulaire fermé, normalisation d’erreur, exclusion de champs privés et nettoyage de note.
- **Chromium 156 et WebKit 27.2 réels, HTTP/Auth/Storage simulés**, application complète : une température déjà saisie, refus du véritable gestionnaire de fin de réception face au point HTTP fictif, signalement, Annuler, réponse perdue après enregistrement et double appui, reprise avec le même identifiant ; température, emballage, remarques et position inchangés. Un seul bug dans la liste administrateur. Ancienne idée consultable. Filtres/classement, accès au-dessus d’une confirmation et du clavier de température, paysage 1024×768, portrait 768×1024 et téléphone 390×844, sans débordement horizontal.
- Le déplacement de 24 px au retour du formulaire a été reproduit puis corrigé : position capturée avant le focus de l’icône, bandeau maintenu visible et restauration des défilements avec ancrage sur une ligne de réception.
- Régression Chromium de l’application complète : inventaire, commandes/PDF, fiches centrales, idées, 11 fonctions Général, 25 tables/3 Emp et 8 réservations : PASS avec HTTP simulé.
- **Serveur pilote PostgreSQL 17.12** : création/relecture et idempotence d’un signalement sous rôle authenticated, liste administrateur et refus de l’accès anonyme/écriture directe contrôlés dans une transaction annulée.

[Captures réelles de navigateur, données fictives](captures/bugs-idees-20261207.jpg).

L’essai physique iPad et l’envoi depuis une vraie session employé dans Safari restent à essayer. Aucun scan payant, changement de température réelle, accès Zenchef, modification de production ou fusion main.
