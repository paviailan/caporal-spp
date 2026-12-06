# Schéma SQL QCM — Caporal SPP

Statut : migrations exécutées avec succès sur PostgreSQL 16 jetable dans GitHub Actions (CI du 6 décembre 2026). Aucun projet Supabase distant n'a été modifié.
Périmètre : banque éditoriale QCM, sessions d'entraînement, tentatives et signalements.

## Fichiers

Ordre d'application prévu :

1. `202612060001_qcm_core.sql` — tables, clés étrangères, index et activation RLS.
2. `202612060002_qcm_integrity.sql` — intégrité des quatre choix, réponse correcte et validations éditoriales avant publication.
3. `202612060003_qcm_transactional_guards.sql` — cohérence émission/tentative/signalement et calcul de la réponse côté base.
4. `202612060004_qcm_integrity_refinements.sql` — unicité des textes de choix, cohérence des catégories d'erreur et validation de version.
5. `202612060005_defer_current_version_check.sql` — vérification différée pour permettre la création atomique d'une question et de sa première version.
6. `202612060006_sync_current_question_version.sql` — synchronisation de la version courante lors de l'ajout d'une version.
7. `202612060007_question_version_lifecycle.sql` — ajout séquentiel des versions et retrait automatique du statut publié lorsqu'une nouvelle version est créée.
8. `202612060008_limit_profile_update_columns.sql` — limite la modification du profil candidat au seul champ `display_name`.
9. `202612060009_harden_question_report_creation.sql` — force l'état initial et l'instantané d'un signalement depuis l'émission serveur.
10. `202612060010_validate_question_issuance.sql` — vérifie la session active, le parcours et la version publiée avant chaque émission.
11. `202612060011_server_timestamp_attempts.sql` — fixe l'horodatage des réponses avec l'horloge de la base.
12. `202612060012_revoke_candidate_editorial_reads.sql` — révoque les droits SQL de lecture directe du catalogue éditorial pour les rôles clients.
13. `202612060013_candidate_qcm_rpc.sql` — ajoute les RPC transactionnelles réservées au rôle serveur : création de session, émission de question, correction idempotente et signalement.
14. `202612060014_editorial_report_rpc.sql` — ajoute les RPC éditoriales réservées au rôle serveur : mise en revue, résolution, correction par nouvelle version et suspension administrateur uniquement.
15. `202612060015_next_candidate_question.sql` — sélectionne et émet atomiquement la prochaine question publiée selon le parcours de la session et des filtres optionnels domaine/chapitre/difficulté, sans répétition dans une même session.

## Invariants visés

- Les deux parcours externes sont séparés : `external-classic` et `external-spv`.
- Une question est rattachée à un domaine, chapitre et objectif du même parcours.
- Chaque version contient exactement quatre choix distincts et une seule référence de bonne réponse appartenant à cette version.
- Une question publiée dispose d'une source, d'une validation source et d'une validation pédagogique approuvées ; les domaines marqués comme nécessitant une expertise exigent également cette validation.
- Les versions, choix, sources et avis éditoriaux sont append-only. Une correction crée une nouvelle version.
- L'ajout d'une nouvelle version met à jour la version courante et retire automatiquement le statut publié jusqu'à une nouvelle validation.
- Une émission est liée à un candidat, une session active, un parcours, une question publiée et une version exacte courante ; son identifiant opaque et son horodatage sont générés côté base.
- La sélection de la prochaine question se fait côté base : parcours strict de la session, filtres optionnels domaine/chapitre/difficulté, pas de répétition dans la session et ordre pseudo-aléatoire stable propre à la session. Une question peut revenir dans une session ultérieure pour la révision espacée.
- Une tentative ne peut consommer qu'une émission. Le calcul de justesse est effectué par un trigger SQL à partir de la clé de réponse privée, jamais à partir d'un booléen envoyé par le navigateur.
- Un signalement est lié à une émission réelle ; son instantané d'énoncé, son état initial et ses dates sont fixés côté base, et la réponse suggérée ne modifie jamais la réponse officielle.
- Les candidats ne peuvent lire que leurs propres profils, sessions, tentatives et signalements via les politiques RLS prévues.
- Les tables éditoriales, clés de réponse, émissions, rôles et journaux n'ont volontairement aucune politique d'accès direct client. Les opérations passent par des RPC `SECURITY DEFINER` dont l'exécution est révoquée à `anon`/`authenticated` et accordée uniquement à `service_role`, après authentification dans le serveur.

## Limites et points à valider avant toute utilisation

Ce schéma ne constitue pas encore une couche backend exploitable :

- Les quinze migrations ont été appliquées sur PostgreSQL 16 jetable dans GitHub Actions ; aucun projet Supabase distant n'a été modifié.
- La CI n°387 a validé les quinze migrations, les RPC candidat et éditoriales, le nouveau sélecteur atomique et les handlers RPC candidat, l'émission sans fuite de clé de réponse, le calcul côté base, l'idempotence, l'usage unique, le signalement, la correction par nouvelle version, la règle de suspension réservée à l'administrateur, les événements d'audit, l'isolation RLS, les filtres du sélecteur de questions et l'absence de répétition dans une même session.
- Les tests de concurrence réelle, couverture exhaustive et intégration Supabase restent à faire.
- Les routes serveur, l'authentification applicative, l'attribution de rôles et les transactions de service ne sont pas encore connectées.
- La création des rôles et des utilisateurs privilégiés devra passer par une procédure d'administration de confiance.
- Les règles de conservation, d'export et de suppression RGPD restent à définir.
- Les opérations éditoriales devront vérifier côté serveur les rôles et les permissions précises ; le simple fait d'être connecté ne suffit pas.
- La gestion d'une suspension pendant qu'une question a déjà été délivrée doit être décidée explicitement pour les sessions en cours.

## Contrôles SQL à exécuter sur une base jetable

Contrôles déjà passés dans la CI n°387 (base PostgreSQL 16 jetable) : 15 migrations, parcours classique/SPV, validation experte obligatoire, nouvelle version qui dépublie, correction serveur, timestamp serveur, émission à usage unique, RPC réservées à `service_role`, absence de fuite de clé de réponse, idempotence, snapshot de signalement, correction éditoriale versionnée, refus de suspension par un éditeur, suspension par un administrateur, audit et isolation des deux candidats.

Contrôles complémentaires avant connexion à une base distante :

1. Tester les migrations sur une seconde version PostgreSQL supportée, si elle est retenue pour l'hébergement.
2. Étendre les tests aux tentatives concurrentes réellement simultanées et aux collisions de clés d'idempotence.
3. Tester les permissions de chaque rôle (candidat, éditeur, expert, administrateur) et les refus d'actions hors périmètre.
4. Tester les transitions invalides de signalement, la double résolution et les écritures concurrentes.
5. Ajouter des tests de propriété/fuzzing sur les contraintes de données et les dates.
6. Ajouter les tests d'intégration des routes serveur authentifiées et des réponses HTTP.
7. Vérifier le parcours complet en navigateur avec Playwright.
8. Vérifier les journaux d'audit, la rétention, l'export et la suppression RGPD.
9. Refaire une revue indépendante des fonctions `SECURITY DEFINER`, des `search_path` et des privilèges.
10. Vérifier le déploiement des migrations sur une base de préproduction dédiée après approbation explicite.



**Important :** les fichiers SQL sont volontairement conservés comme brouillons sur la branche de travail. Ne pas les appliquer à une base de production, ni à Nexa Field Studio ou PROJECT Triathlon. Un projet Supabase Caporal SPP dédié et une validation explicite seront nécessaires avant toute connexion distante.
