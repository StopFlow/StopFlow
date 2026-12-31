# Réception de L’Union · Google et Facebook

Mise à jour du pilote du 31 décembre 2026. Utiliser un profil personnel de direction.

## Lire et reprendre

**Relation client → Tout actualiser** lance deux lectures indépendantes. Les totaux concernent la sélection chargée. Les avis sensibles sans réponse arrivent en premier. Les filtres permettent de séparer les réseaux, les avis positifs ou négatifs et les dossiers à vérifier. Les lecteurs dédiés donnent accès à davantage d’historique. Une lecture indisponible est signalée.

Le brouillon et les filtres restent dans la mémoire de l’onglet pendant dix minutes maximum après lecture. Quand tu changes d’onglet, le contenu disparaît de l’écran. Au retour, StopFlow vérifie le profil et l’association avant de restituer un brouillon. Les confirmations sont à renouveler. Recharger la page, fermer le module ou changer de profil efface les brouillons en cours. Si un envoi est interrompu, vérifie le fil et l’historique avant toute nouvelle action.

## Personnaliser la rédaction

Choisis **Consignes IA**. Décris qui répond, le ton, les mots souhaités ou à éviter, la langue, la longueur et la signature. La détection de langue utilise des mots fréquents et peut se tromper, en particulier sur les avis très courts. Trois exemples fictifs permettent de tester les réglages avant de les enregistrer. L’ancien texte reste accessible dans les notes internes. Le style d’origine est utilisé jusqu’au premier enregistrement.

Une génération utilise les thèmes reconnus, la note si disponible et les consignes explicites. Une variante reformule à partir des mêmes éléments. Une correction utilise le brouillon de l’auteur. Évite les coordonnées et les informations personnelles. Les notes internes restent hors du modèle. Chaque essai fait l’objet d’une réserve de 0,01 $ US dans le plafond actuel. Une génération seule ne publie rien.

## Valider et programmer

1. Coche jusqu’à dix retours éligibles dans la boîte commune. Un retour déjà traité ou incertain reste accessible dans son lecteur.
2. Choisis **Préparer les réponses**, puis écris les textes ou génère ceux qui manquent. Relis et corrige chaque réponse. Des formulations trop proches bloquent la programmation.
3. Valide les réponses une à une. Une critique de une ou deux étoiles ou une recommandation négative demande une confirmation supplémentaire. Modifier le texte retire sa validation.
4. Si nécessaire, utilise **Tester la programmation à vide** dans **Programmation et historique**. Ce test n’envoie rien aux plateformes. Le service doit avoir répondu dans les sept dernières heures.
5. Choisis 5, 10, 15, 30 ou 60 minutes. Confirme le nombre et l’intervalle. La file accepte vingt réponses au maximum, avec une première échéance à environ deux minutes si elle est vide. Ces délais sont indicatifs. Un espacement n’assure aucune exemption des limites des plateformes.
6. La file peut continuer après fermeture du navigateur tant que l’autorisation, la session et la connexion de la direction restent valables. Une déconnexion peut bloquer les envois restants. Une réponse programmée expire après douze heures.
7. Utilise **Actualiser**, **Mettre en pause**, **Annuler** ou **Reprendre** dans la file. La pause s’applique aux deux réseaux et l’annulation aux réponses encore en attente. En cas d’incertitude, contrôle d’abord la plateforme. L’envoi concerné ne sera pas rejoué à la reprise. Le statut de modération reflète le constat lors de l’envoi.

## Exploitation du pilote

- L’éditeur stocke un profil versionné dans le réglage existant, avec contrôle de révision. La génération prend uniquement les champs autorisés du profil.
- La table privée rc_outbox contient les enveloppes chiffrées des réponses validées, liées au compte, à la session, à la référence et au texte approuvé. Le navigateur n’a aucun accès direct. Les comptes rendus excluent le texte du client. L’enveloppe est supprimée au dénouement ou au nettoyage des expirations. La file montre les cent derniers résultats sur trente jours. Les événements terminés depuis plus de 90 jours sont purgés au passage du service.
- /api/reply-plan contrôle la branche, l’origine, la session et le service avant la mise en file. Vercel Queues transporte uniquement un signal de réveil signé. Le consommateur /api/reply-clock appelle stopflow-replies-clock en contexte serveur. Un contrôle à vide ne déclenche aucune publication. Les extensions pg_cron et pg_net installées sur le pilote ne sont pas utilisées par la file. Aucun secret serveur dans les tâches.
- Avant l’envoi, la fonction reprend les vérifications habituelles de la plateforme et bloque les doublons. Une panne après réservation laisse une ligne en cours. Après trois minutes, un contrôle la classe à vérifier et suspend les prochains envois. Une panne de la file peut retarder un réveil. Examiner les états, suspendre puis reprendre seulement les lignes toujours en attente.
- Vérification isolée avec `node --test tests/rc-outbox.mjs` et le scénario navigateur `STOPFLOW_GOOGLE_REPLY_SMOKE=1` de `tests/google-trial-browser.cjs`. Aucun vrai avis dans les scénarios.
