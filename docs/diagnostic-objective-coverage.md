# Diagnostic initial — blueprint de couverture par objectif

## Pourquoi un contrôle par objectif

Un chapitre peut contenir plusieurs compétences distinctes. Un simple décompte de questions par chapitre peut donc afficher une couverture suffisante alors que toutes les questions portent sur la même compétence. Le blueprint de diagnostic contrôle désormais, au niveau métier, la couverture de chaque objectif pédagogique déclaré dans le catalogue.

## Règle produit provisoire

- Chaque objectif pédagogique doit disposer d'au moins une question publiée.
- Seules les questions de la version courante et au statut publié doivent être comptabilisées par la future couche de persistance.
- Les brouillons, questions retirées, versions historiques et questions d'une autre voie ne doivent jamais contribuer à la couverture.
- Une question ne peut couvrir que l'objectif auquel elle est rattachée.
- Les identifiants d'objectifs doivent être uniques dans le catalogue.

Cette règle est une règle de qualité éditoriale interne. Elle n'est ni une exigence officielle du concours, ni une garantie de validité psychométrique. Un diagnostic fiable nécessitera une banque plus large, une revue experte, une répartition équilibrée des difficultés et une analyse des résultats observés.

## État de livraison

Le calcul pur et ses tests unitaires sont ajoutés dans `src/planning/diagnostic-blueprint.ts`. Cette brique n'est pas encore reliée à la requête SQL de couverture ni à l'écran candidat. Le contrôle actuel par chapitre reste donc le seul contrôle exécuté par l'API tant que l'intégration n'a pas été livrée et validée.

## Prochaine intégration

1. Agréger les questions publiées par `learning_objective_id` dans le repository Neon.
2. Exécuter le blueprint sur le catalogue correspondant à la préparation active.
3. Afficher les objectifs manquants dans l'écran diagnostic.
4. Ajouter des tests PostgreSQL vérifiant le filtrage sur la version courante, le statut publié et la voie.
5. Conserver un blocage du diagnostic si un objectif est sans couverture.
