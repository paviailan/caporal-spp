# Schéma SQL QCM — Caporal SPP

Statut : brouillon de migrations, non exécutées et non validées sur PostgreSQL.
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

## Invariants visés

- Les deux parcours externes sont séparés : `external-classic` et `external-spv`.
- Une question est rattachée à un domaine, chapitre et objectif du même parcours.
- Chaque version contient exactement quatre choix distincts et une seule référence de bonne réponse appartenant à cette version.
- Une question publiée dispose d'une source, d'une validation source et d'une validation pédagogique approuvées ; les domaines marqués comme nécessitant une expertise exigent également cette validation.
- Les versions, choix, sources et avis éditoriaux sont append-only. Une correction crée une nouvelle version.
- L'ajout d'une nouvelle version met à jour la version courante et retire automatiquement le statut publié jusqu'à une nouvelle validation.
- Une émission est liée à un candidat, une session active, un parcours, une question publiée et une version exacte courante ; son identifiant opaque et son horodatage sont générés côté base.
- Une tentative ne peut consommer qu'une émission. Le calcul de justesse est effectué par un trigger SQL à partir de la clé de réponse privée, jamais à partir d'un booléen envoyé par le navigateur.
- Un signalement est lié à une émission réelle ; son instantané d'énoncé, son état initial et ses dates sont fixés côté base, et la réponse suggérée ne modifie jamais la réponse officielle.
- Les candidats ne peuvent lire que leurs propres profils, sessions, tentatives et signalements via les politiques RLS prévues.
- Les tables éditoriales, clés de réponse, émissions, rôles et journaux n'ont volontairement aucune politique d'accès direct client. Les opérations passent par des routes serveur authentifiées et contrôlées.

## Limites et points à valider avant toute utilisation

Ce schéma ne constitue pas encore une couche backend exploitable :

- Les migrations n'ont pas été exécutées sur PostgreSQL ou Supabase.
- Aucune migration n'a été appliquée à un projet distant.
- Un job CI PostgreSQL a été ajouté avec un bootstrap minimal de Supabase Auth et des tests de fumée (`supabase/tests/`). Il n'a pas encore fourni de résultat vérifié ; les tests RLS et transactionnels doivent être considérés comme en attente.
- Les routes serveur, l'authentification applicative, l'attribution de rôles et les transactions de service ne sont pas encore connectées.
- La création des rôles et des utilisateurs privilégiés devra passer par une procédure d'administration de confiance.
- Les règles de conservation, d'export et de suppression RGPD restent à définir.
- Les opérations éditoriales devront vérifier côté serveur les rôles et les permissions précises ; le simple fait d'être connecté ne suffit pas.
- La gestion d'une suspension pendant qu'une question a déjà été délivrée doit être décidée explicitement pour les sessions en cours.

## Contrôles SQL à exécuter sur une base jetable

Avant de considérer le schéma comme validé :

1. Appliquer les onze migrations dans l'ordre sur une base PostgreSQL vierge.
2. Créer une question de chaque parcours et une première version avec exactement quatre choix.
3. Vérifier le rejet de 3 ou 5 choix, de choix dupliqués et d'une bonne réponse étrangère à la version.
4. Vérifier le rejet d'une publication sans source, sans validation source/pédagogique, ou sans validation experte lorsqu'elle est requise.
5. Vérifier qu'une nouvelle version d'une question publiée la fait passer à `update_needed`.
6. Vérifier qu'une version non séquentielle ou une modification d'une version historique est rejetée.
7. Créer deux comptes candidats et vérifier l'isolation des profils, sessions, tentatives et signalements.
8. Vérifier qu'un candidat ne peut lire ni les rôles, ni les réponses correctes, ni les émissions, ni les sources et validations éditoriales.
9. Soumettre deux tentatives concurrentes pour la même émission : une seule doit être enregistrée et l'émission doit être consommée.
10. Falsifier `is_correct` lors d'une insertion serveur contrôlée : la base doit recalculer la valeur depuis la réponse officielle.
11. Vérifier qu'un signalement ne peut viser qu'une question effectivement délivrée au candidat et que son énoncé provient de la version délivrée.
12. Vérifier les droits de l'éditeur, de l'expert et de l'administrateur, notamment les refus d'actions hors périmètre.

**Important :** les fichiers SQL sont volontairement conservés comme brouillons sur la branche de travail. Ne pas les appliquer à une base de production, ni à Nexa Field Studio ou PROJECT Triathlon. Un projet Supabase Caporal SPP dédié et une validation explicite seront nécessaires avant toute connexion distante.
