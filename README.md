# Caporal SPP

Application web de préparation au concours externe de caporal de sapeurs-pompiers professionnels.

## Positionnement
**Le coach intelligent du concours de caporal SPP.**

L'application doit accompagner le candidat de son diagnostic initial jusqu'aux révisions finales, en reliant apprentissage, entraînement, suivi et planification.

## Parcours
- Concours externe – voie classique.
- Concours externe – voie réservée aux sapeurs-pompiers volontaires.
- Le concours interne et l'examen professionnel sont hors périmètre de cette première version.

## Principes non négociables
- Les changements de planning sont proposés au candidat et nécessitent sa validation.
- Les séances terminées ne sont jamais modifiées.
- Le refus d'une proposition ne modifie pas le planning actif.
- Une validation partielle n'applique que les changements sélectionnés.
- Les séances manquées ne sont pas automatiquement empilées.
- Le moteur de planification est déterministe, traçable et indépendant de l'IA générative.
- Les contenus réglementaires sont sourcés, datés et validés avant publication.
- Les rôles éditoriaux ne peuvent jamais être attribués depuis le navigateur.

## Fonctionnalités présentes dans le dépôt
- Création de compte candidat et connexion par e-mail avec Better Auth.
- Onboarding candidat : voie de concours, date cible facultative et disponibilités sauvegardées dans Neon.
- Auto-positionnement initial par chapitre, distinct des résultats mesurés en QCM, avec sauvegarde et historique Neon.
- Contrôle de couverture de la banque QCM publiée, par voie et par chapitre, pour préparer un futur diagnostic objectif sans confondre couverture et évaluation.
- Générateur initial adapté à l'auto-positionnement : les déclarations orientent les priorités, sans être transformées en maîtrise mesurée.
- Proposition de programme persistée dans Neon, revue par le candidat, approbation explicite et historique des versions.
- Parcours QCM candidat : démarrage, reprise, réponse, correction, clôture et signalement d'une question.
- Historique des séances et indicateurs de progression issus des réponses enregistrées.
- API candidat et API d'administration éditoriale avec contrôles d'accès.
- Workflow éditorial de questions : revue, validation, publication et traitement des signalements.
- Catalogue pédagogique distinct pour les voies classique et SPV.
- Moteur déterministe de génération de programme et briques de diagnostic / maîtrise, couvertes par des tests unitaires.
- Démonstrations candidat et administration utilisant des données fictives.

La présence d'une brique métier ou d'une API ne signifie pas que le parcours produit complet est déjà relié ou disponible en production. Voir [l'état de livraison détaillé](docs/product-delivery-status.md).

## Documentation
- [Tranche parcours candidat du 30 décembre 2026](docs/candidate-journey-2026-12-30.md)
- [État de livraison produit](docs/product-delivery-status.md)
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

## Environnement et validation
Le projet utilise Neon pour PostgreSQL et Better Auth pour l'authentification. Les tests de CI utilisent une base PostgreSQL jetable ; ils ne prouvent pas qu'une base Neon distante ou un environnement de production est configuré.

Aucune base de production n'a été créée ou modifiée, aucun compte candidat réel n'a été provisionné par les tests de charge et aucun déploiement de production n'a été effectué.
