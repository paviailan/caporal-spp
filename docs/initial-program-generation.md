# Génération du programme initial

## Contrat V1

Le générateur initial reçoit un parcours, une date de début, une date de concours, un catalogue de chapitres validé, des disponibilités hebdomadaires et, si disponibles, les évaluations de maîtrise par chapitre. Il produit un programme candidat déterministe découpé par semaines et séances.

### Règles

- Un seul parcours par génération : tout chapitre ou bilan provenant de l'autre parcours provoque une erreur.
- Les dates et capacités sont validées avant génération.
- Les prérequis sont contrôlés, les cycles et références inconnues sont refusés.
- Les chapitres sont ordonnés de manière déterministe selon la priorité pédagogique et les prérequis.
- Les chapitres déjà maîtrisés reçoivent un volume réduit de révision d’entretien (25 % du volume estimé, avec un minimum de 20 minutes) au lieu d’un nouveau parcours complet.
- Les séances sont limitées à 60 minutes et ne sont planifiées que sur les jours disponibles.
- Le volume hebdomadaire respecte la cible éventuelle et les disponibilités déclarées.
- Les chapitres non planifiables avant la date cible sont explicitement signalés ; ils ne sont jamais supprimés silencieusement.
- Le résultat est une proposition initiale. Il ne devient pas le programme actif avant validation explicite du candidat.

### Limites connues de cette première version

Le générateur répartit les temps pédagogiques estimés du catalogue. Il ne calcule pas encore de stratégie de répétition espacée sur l'ensemble du programme, d'examens blancs, de préparation orale ou de module physique. Il n'est pas encore connecté à la persistance, au diagnostic de l'interface ni au moteur hebdomadaire. Les durées et priorités du catalogue devront être calibrées par l'équipe pédagogique.
