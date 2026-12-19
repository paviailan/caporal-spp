# Proposition et approbation du programme candidat

## Cycle de vie
1. Le candidat complète son auto-positionnement par chapitre.
2. Le service récupère la préparation active, son parcours, les disponibilités et le dernier diagnostic terminé.
3. Le générateur déterministe produit un instantané de programme avec un numéro de version.
4. Le programme est enregistré avec le statut `proposed` et présenté semaine par semaine.
5. Le candidat peut l'approuver ou le refuser.
6. L'approbation archive l'ancien programme actif et active la nouvelle version dans une transaction. Le refus conserve le programme actif existant.
7. Chaque version reste dans l'historique ; les instantanés ne sont jamais réécrits.

## Date cible
La date du concours peut provenir de la préparation ou être précisée au moment de générer un programme. Dans ce dernier cas, elle est conservée dans l'instantané du programme sans modifier les données de préparation initiales. Une nouvelle proposition peut utiliser une autre date.

## Garanties de persistance
- migration Neon `0008_candidate_programs.sql` ;
- une seule proposition en attente par préparation ;
- un seul programme approuvé par préparation ;
- versions successives uniques ;
- propriété candidat/préparation/voie et diagnostic vérifiée par clés étrangères composites ;
- le candidat authentifié est la seule source de l'identifiant propriétaire ;
- un instantané proposé peut devenir approuvé ou refusé ; un programme approuvé peut uniquement être archivé ;
- les payloads de programme sont immuables après insertion ;
- l'approbation d'une nouvelle version archive l'ancienne et active la nouvelle atomiquement.

## Limites fonctionnelles
L'approbation enregistre le plan actif mais ne marque aucune séance comme réalisée. Il n'existe pas encore de suivi d'exécution, de validation de séance, de réordonnancement après absence ou d'ajustement à partir des performances QCM. Le programme initial reste une proposition de travail, à calibrer avec des formateurs et des données réelles.
