# Étape 10D — correction versionnée depuis un signalement

L'espace éditorial permet désormais à un administrateur de préparer une correction à partir d'un signalement en cours d'examen.

## Fonctionnement
- L'administrateur charge la version courante de la question depuis l'API protégée.
- L'éditeur de correction préremplit l'énoncé, les quatre propositions, la réponse attendue, l'explication, la difficulté et le temps estimé.
- L'administrateur peut modifier ces champs et choisir la réponse correcte.
- Les sources de la version précédente sont conservées comme point de départ ; elles repassent par le cycle de validation de la nouvelle version.
- L'enregistrement utilise l'API existante `resolve` avec `decision: corrected` et un objet `correctedVersion` complet.
- Le service valide les champs et enregistre la nouvelle version, la résolution du signalement et l'audit dans la transaction PostgreSQL existante.

La correction n'est pas publiée automatiquement. La nouvelle version reste `update-needed` et doit repasser par les validations éditoriales et la publication explicite.

## Sécurité
- L'action est affichée aux administrateurs et l'API reste l'autorité finale.
- Un commentaire de résolution est obligatoire.
- Les quatre options et la réponse correcte sont contrôlées par le service.
- Aucune migration supplémentaire n'est requise.
