# Génération du programme initial

## Contrat V1

Le générateur initial reçoit un parcours, une date de début, une date de concours, un catalogue de chapitres validé, des disponibilités hebdomadaires et, si disponibles, les évaluations de maîtrise par chapitre. Il produit un programme candidat déterministe découpé par semaines et séances.

### Phases pédagogiques

Chaque semaine reçoit une phase indicative : fondations, application, consolidation ou révision finale. La première et la dernière phase sont garanties dès que la préparation couvre au moins deux semaines ; une préparation d’une seule semaine reste en fondations. Les seuils de répartition sont des heuristiques initiales, pas des prescriptions officielles. Ces libellés n’affirment pas qu’un examen blanc est déjà planifié.

### Règles

- Un seul parcours par génération : tout chapitre ou bilan provenant de l'autre parcours provoque une erreur.
- Les dates et capacités sont validées avant génération.
- Les prérequis sont contrôlés, les cycles et références inconnues sont refusés.
- Les chapitres sont ordonnés de manière déterministe selon la priorité pédagogique et les prérequis.
- Les chapitres déjà maîtrisés reçoivent un volume réduit de révision d’entretien (25 % du volume estimé, avec un minimum de 20 minutes) au lieu d’un nouveau parcours complet.
- Après la première acquisition complète, le moteur propose des rappels espacés à J+1, J+3, J+7, J+14 et J+30. Pour un chapitre déjà maîtrisé, les rappels sont espacés à J+21 et J+42. Ces intervalles sont provisoires et devront être calibrés.
- Les rappels utilisent uniquement les créneaux encore disponibles ; les rappels impossibles à placer sont signalés séparément.
- Les séances sont limitées à 60 minutes et ne sont planifiées que sur les jours disponibles.
- Le volume hebdomadaire respecte la cible éventuelle et les disponibilités déclarées.
- Les chapitres non planifiables avant la date cible sont explicitement signalés ; ils ne sont jamais supprimés silencieusement.
- Le résultat est une proposition initiale. Il ne devient pas le programme actif avant validation explicite du candidat.

### Limites connues de cette première version

Le générateur répartit les temps pédagogiques estimés du catalogue, attribue une phase indicative à chaque semaine et ajoute une première répétition espacée après l'acquisition complète d'un chapitre. Il ne planifie pas encore les examens blancs, la préparation orale ou le module physique. Il n'est pas encore connecté à la persistance, au diagnostic de l'interface ni au moteur hebdomadaire. Les durées et priorités du catalogue devront être calibrées par l'équipe pédagogique.
