# Contrats de requêtes API — espace candidat

Statut : validateurs de payload et handlers applicatifs authentifiés avec dépôts injectés ; pas encore de routes Next.js, d'adaptateur Supabase Auth ni de dépôt PostgreSQL réel.

## Principe de confiance

Les corps HTTP et paramètres de requête sont des entrées non fiables. Les fonctions de ce module ne reçoivent jamais l'identifiant candidat authentifié : celui-ci doit être obtenu séparément par la route depuis une session Supabase Auth vérifiée côté serveur.

Les validateurs utilisent des listes blanches de propriétés. Tout champ supplémentaire est refusé. En particulier, le navigateur ne peut pas fixer :
- l'identifiant candidat ou Auth ;
- l'identifiant interne d'une préparation à créer ;
- la date de création ou de modification ;
- le statut de départ ;
- la version courante en dehors du champ de contrôle optimiste ;
- un rôle ou une permission ;
- le parcours d'une préparation déjà créée.

## Contrats

| Opération | Champs acceptés |
|---|---|
| Renommer le profil | `displayName`, `expectedVersion` |
| Créer une préparation | `track`, `targetExamDate?`, `weeklyAvailability`, `weeklyTargetMinutes`, `physicalPreparationEnabled?` |
| Modifier une préparation | `expectedVersion`, `patch` avec uniquement date cible, disponibilités, volume hebdomadaire et activation physique |
| Changer le statut | `expectedVersion`, `status` |
| Lire l'espace candidat | `recentExamLimit?` entre 1 et 20 |
| Identifier une préparation | identifiant de chemin non vide, sans espaces périphériques, 128 caractères maximum |

## Validations

- Parcours limité à `external-classic` ou `external-spv`.
- Dates calendaires réelles au format `YYYY-MM-DD`.
- Disponibilités : 1 à 7 jours distincts, 20 à 600 minutes par jour.
- Objectif hebdomadaire : au moins 20 minutes et ne dépasse pas le total déclaré lors de la création.
- Version attendue : entier sûr strictement positif.
- Les mises à jour nécessitent un patch non vide et ne peuvent pas modifier le parcours, le propriétaire, le statut, l'identifiant ou les métadonnées de création.
- Les paramètres de lecture sont bornés et n'acceptent pas de tableau ou de valeur numérique ambiguë.

La validation de la cohérence finale entre le patch, l'ensemble des disponibilités et l'objectif hebdomadaire reste également exécutée par le domaine métier `updateCandidatePreparation`. Le validateur HTTP n'est pas un remplacement de cette validation.

## Handlers applicatifs présents

Le module `candidate-api-handlers.ts` orchestre les opérations suivantes :
- création/initialisation idempotente du profil candidat ;
- renommage avec version optimiste ;
- création d'une préparation avec identifiant et horodatage fournis côté serveur ;
- modification des seuls paramètres autorisés ;
- pause, reprise ou archivage avec contrôle de version ;
- lecture de l'espace candidat et de ses synthèses.

Les handlers authentifient avant de parser le corps, dérivent le candidat depuis l'authenticator injecté, puis appellent les services métier existants. Ils convertissent les erreurs de validation en 400, les sessions absentes en 401, les conflits de version en 409 et les erreurs internes en réponse générique sans détails de base de données.

Les tests utilisent des dépôts en mémoire : ils vérifient l'ordre authentification/validation, l'absence de confiance dans les identifiants client, les modifications de version, la séparation du parcours, les conflits métier et l'absence de fuite des erreurs internes. La CI n°242 valide 300 tests unitaires sur 25 fichiers, le typage, l'audit des dépendances, le build et les migrations PostgreSQL/RLS sur base jetable. Ces tests ne remplacent pas des tests HTTP ou PostgreSQL du service applicatif.

## Intégration future obligatoire

Chaque route devra :
1. limiter la taille du corps HTTP et vérifier le type JSON ;
2. obtenir la session Auth et refuser les requêtes non authentifiées ;
3. valider les entrées avec le parseur correspondant ;
4. injecter l'identifiant Auth côté serveur, jamais depuis le JSON ;
5. générer les identifiants et horodatages côté serveur ;
6. appeler le service métier dans une transaction PostgreSQL avec RLS ;
7. traduire les erreurs de validation, conflit de version, absence de ressource et refus d'accès en réponses HTTP appropriées ;
8. ne jamais renvoyer de clé privée, rôle interne, réponse correcte ou donnée d'un autre candidat.

Ces validateurs et handlers ne constituent pas encore une API déployable : les routes Next.js, l'adaptateur Supabase Auth, les limites de débit, les transactions PostgreSQL réelles, les tests HTTP et les tests E2E restent à implémenter.
