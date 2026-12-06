# Caporal SPP

Application web et mobile (PWA) de préparation au concours externe de caporal de sapeurs-pompiers professionnels.

## Positionnement
**Le coach intelligent du concours de caporal SPP.**

L'application accompagne le candidat dans ses révisions, ses examens blancs, sa préparation physique facultative et sa préparation orale. Sa différenciation repose sur un programme complet, adaptatif, explicable et soumis à validation.

## Parcours
- Concours externe – voie classique.
- Concours externe – voie réservée aux sapeurs-pompiers volontaires.
- Le concours interne / examen professionnel est hors périmètre de cette première version.

## Principes non négociables
- Les changements de planning sont proposés au candidat et nécessitent sa validation.
- Les séances terminées ne sont jamais modifiées.
- Le refus d'une proposition ne modifie pas le planning actif.
- Une validation partielle n'applique que les changements sélectionnés.
- Les séances manquées ne sont pas automatiquement empilées.
- Le moteur est déterministe, traçable et indépendant de l'IA générative.
- Les contenus réglementaires sont sourcés, datés et validés avant publication.

## Documentation
- [Spécification fonctionnelle](docs/functional-specification.md)
- [Architecture technique](docs/technical-architecture.md)
- [Stratégie de tests](docs/quality-and-testing.md)
- [Modèle de données candidat et règles de sécurité](docs/candidate-data-model.md)
- [Catalogue pédagogique et références réglementaires](docs/pedagogical-catalog.md)
- [Génération du programme initial](docs/initial-program-generation.md)
- [Contrat backend QCM et signalements](docs/qcm-backend-contract.md)
- [Signalement d'une erreur QCM](docs/question-reporting.md)
- [Autorisations éditoriales et matrice des rôles](docs/editorial-authorization.md)
- [Contrats et validation des requêtes API candidat](docs/candidate-api-contract.md)
- [Handlers applicatifs QCM candidat](docs/qcm-api-handlers.md)
- [Schéma SQL QCM et tests PostgreSQL/RLS](docs/database-qcm-schema.md)

## Statut
Fondations métier, démonstration et socle SQL en cours. La CI valide le typage, les tests unitaires, le build Next.js et les migrations/tests PostgreSQL sur une base jetable. Les routes API, l'authentification réelle, la connexion Supabase et les tests E2E restent à construire. Aucune mise en production ni base distante n'a été créée ou modifiée.
