# Sélection intelligente des séries de QCM

## Objectif

Construire une série cohérente à partir du parcours choisi (concours externe classique ou concours externe SPV), des filtres pédagogiques, de la difficulté et des évaluations de maîtrise disponibles.

## Règles

- Le parcours est obligatoire et strictement isolé : aucune question de l'autre parcours n'est éligible.
- Seules les questions au statut éditorial `published` sont sélectionnables.
- Les filtres facultatifs portent sur le domaine, le chapitre et une plage de difficulté (1 à 4).
- Les identifiants déjà vus ou explicitement exclus peuvent être retirés de la sélection.
- Les évaluations de chapitre influencent la priorité : les chapitres à renforcer passent avant les chapitres mieux maîtrisés. La sélection répartit ensuite les questions pour éviter qu'un chapitre monopolise toute la série.
- Une graine (`seed`) rend le résultat reproductible. Elle doit être générée et conservée côté serveur pour une session donnée.
- Si le stock disponible est inférieur à la demande, le résultat indique le nombre réellement disponible et le manque ; aucune question n'est dupliquée pour compléter artificiellement la série.

## Sécurité de la projection candidat

La fonction ne retourne qu'une projection autorisée : identifiant et version, parcours, domaine, chapitre, objectif, énoncé, propositions, difficulté et durée estimée.

Elle ne retourne jamais :
- l'identifiant de la bonne réponse ;
- l'explication de correction ;
- les sources éditoriales ;
- les validations et commentaires internes.

La sélection et la correction doivent être exécutées côté serveur. Le serveur conserve la version complète de la question et compare la réponse choisie à la clé correcte après validation du candidat. L'API ne doit jamais envoyer la clé de réponse dans le payload initial, même masquée ou renommée. Une interface qui masque visuellement une donnée déjà livrée au navigateur n'est pas une protection.

## Limites actuelles

- Il s'agit d'une fonction métier déterministe et testable, pas encore d'une route API ni d'une persistance.
- Le score de priorité provient de l'évaluation de maîtrise existante ; il ne constitue pas une prédiction IA.
- L'équilibrage des chapitres et des difficultés est une règle produit initiale à calibrer avec des séries réelles.
- Les questions du catalogue doivent être alimentées, sourcées et validées selon le circuit éditorial avant d'être disponibles.
