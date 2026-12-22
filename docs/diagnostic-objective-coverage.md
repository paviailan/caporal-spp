# Diagnostic initial — couverture par objectif pédagogique

## Pourquoi un contrôle par objectif

Un chapitre peut contenir plusieurs compétences distinctes. Un simple décompte de questions par chapitre peut donc afficher une couverture suffisante alors que toutes les questions portent sur la même compétence. Le blueprint contrôle maintenant chaque objectif pédagogique déclaré dans le catalogue de la voie active.

## Règle produit provisoire

- Chaque objectif pédagogique doit disposer d'au moins une question publiée.
- Seules les questions au statut `published` et dont la version correspond à `current_version` sont comptabilisées.
- Les brouillons, questions retirées, versions historiques et questions d'une autre voie ne contribuent pas à la couverture.
- Une question ne couvre que l'objectif auquel elle est rattachée.
- Les identifiants d'objectifs doivent être uniques dans le catalogue.

Cette règle est une règle de qualité éditoriale interne. Elle n'est ni une exigence officielle du concours, ni une garantie de validité psychométrique. Un diagnostic fiable nécessitera une banque plus large, une revue experte, une répartition équilibrée des difficultés et une analyse des résultats observés.

## Intégration livrée

- Le repository Neon agrège les questions publiées de la version courante par `learning_objective_id`, en plus du décompte historique par chapitre.
- Le service applique le blueprint au catalogue correspondant à la préparation active et à l'identité issue de la session authentifiée.
- L'API `GET /api/candidate/diagnostic/readiness` retourne la couverture par chapitre et par objectif.
- L'écran de préparation du diagnostic affiche les objectifs couverts et ceux qui restent à compléter.
- La disponibilité effective est vraie uniquement si le seuil par chapitre **et** le seuil par objectif sont tous deux atteints.
- L'API expose séparément `chapterReadinessReady` et `objectiveReadinessReady`, en plus du champ global `ready`.
- Les tests vérifient le filtrage sur la voie, le statut publié, la version courante et le périmètre du candidat.

## Limites

Le seuil d'une question publiée par objectif est un garde-fou éditorial interne, pas une validation psychométrique. L'écran mesure la disponibilité de la banque ; il ne lance pas encore le diagnostic interactif objectif. Aucun contenu n'est automatiquement publié.
