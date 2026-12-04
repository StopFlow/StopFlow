# Réception marchandises — terminer le contrôle sur iPad

Branche : `pilot/stopflow-v1-20261117`. Cible unique : Supabase `mmrdpyhoawwoplbzqwag`.
Référence conservée : R3 `e160453537460c5b05e501d68d2376724b030317`.

## Corrections

- Un seul libellé de température, valeur immédiatement visible et corrigeable avec le pavé existant ; mesure optionnelle signalée uniquement lorsque pertinente. Vide et zéro restent distincts.
- Emballage conforme Oui/Non : état neutre, vert ou rouge. Remarque directement sur la ligne en cas de Non. Une anomalie renseignée peut être terminée.
- Le compteur dépend des renseignements humains présents, y compris sur les anciens brouillons. « Suivant à contrôler » ne confirme ni ne sauvegarde un produit : il déplace volontairement la sélection. Les attestations physiques requises par le serveur sont préparées ensemble lors de la validation finale, sur l’instantané effectivement sauvegardé.
- Ancrage visuel de la ligne lors d’un rendu ou d’une mesure ; les champs manquants sont nommés et accessibles directement.
- Options du document dans un panneau borné et défilable. Coût dans le suivi administrateur ; confirmation d’analyse payante conservée. L’état d’une tentative incertaine reste consultable.
- Le rattachement fournisseur omettait `version` dans l’appel `pilot_document_reading('supplier')`. Le serveur refuse avant d’atteindre la branche fournisseur avec `READING_VERSION` / `40001`. La version du bon sauvegardé est maintenant transmise. Message local de réussite ou de refus/réessai ; même reçu conservé si résultat incertain.
- « Terminer la réception » ne demande plus de confirmation intermédiaire pour la fiche guidée. Sauvegarde, PDF, relecture du contrôle et rafraîchissement de l’historique précèdent le retour à l’accueil avec le numéro enregistré. Double appui et réponse perdue réutilisent l’identifiant de génération. Une saisie plus récente empêche de terminer un instantané périmé.
- Aucun choix catalogue n’est appliqué implicitement à la validation de la réception. Les actions explicites de mémorisation restent disponibles.

## Serveur

Migration ciblée `supabase/pilot/receipt-finish-without-catalogue.sql` : deux changements dans la fonction existante, source vérifiée par empreinte. Un fournisseur identifié par son nom lu sur le document suffit sans création obligatoire d’une fiche catalogue. Le PDF garde ce nom. Fournisseur complètement inconnu, droits insuffisants, version périmée, mesures/emballages incomplets et anomalie sans remarque restent refusés. Propriétaire, ACL et `search_path` inchangés. Aucun changement de tables, de rôles ni d’Auth.

## Vérifications et limites

- Cordier 808758 : lecture seule de l’état actuel ; 9 produits, 7 températures, 9 emballages. Une copie en mémoire est reconnue à 9/9 sans confirmation par ligne. Aucune température fictive ni validation écrite dans cette réception.
- Tests modèles ciblés : progression, vide/zéro, anomalies, rapprochement et conservation des saisies.
- Test SQL ciblé sur PostgreSQL 18.6 jetable : 13 contrôles ; fonction réelle conservée, schémas représentatifs et Auth/permissions simulés. Nettoyage confirmé. Ce résultat n’est pas un nouveau PASS PostgreSQL 17 ni une connexion Auth réelle.
- Page complète, SDK réel, Chromium 156 et WebKit 27.2 : scénario de fin de réception sur données fictives, Auth/REST/Storage HTTP simulés, générateur et lecture PDF réels. Aucun appel OpenAI réel.
- Régressions directement liées : bon de 30 lignes, rescan, mémoire catalogue, reprise et PDF. Les captures sont des navigateurs à dimensions tablette ; elles ne constituent pas un essai physique sur iPad.
- Le vieux test `receipt-control-browser.cjs` utilise encore l’entrée retirée « Photo / importer un document » : son arrêt sur ce sélecteur n’est pas un défaut reproduit du parcours guidé. Le parcours courant est couvert par `receipt-guide-browser.cjs` et le nouveau scénario de fin.

L’essai physique iPad (clavier système, geste de défilement dans Options et confort tactile) reste à constater. Aucun scan payant lancé ; document, originaux, réservations, plan et droits existants préservés.
