# Suivi candidat par objectif d’apprentissage

## Objectif

En complément de l’évaluation par chapitre, l’espace candidat présente un état de progression pour chaque objectif pédagogique. Ces indicateurs servent à orienter les révisions ; ils ne certifient pas une compétence et ne prédisent pas la réussite au concours.

## Source des données

- Les réponses sont chargées uniquement pour le candidat authentifié et la voie de concours demandée côté serveur.
- Chaque tentative est reliée à la question correspondante et à la version effectivement délivrée.
- L’identifiant de l’objectif provient de l’affectation éditoriale `learning_objective_id` de la question.
- Les intitulés et rattachements aux chapitres proviennent du catalogue pédagogique de `src/planning/catalog.ts`.
- Les réponses invalidées et les interruptions techniques sont conservées dans l’historique, mais exclues des statistiques, comme pour le suivi par chapitre.
- La date de dernière pratique est calculée à partir de la date la plus récente, indépendamment de l’ordre de retour des lignes de la base.

## Indicateurs et règles provisoires

Chaque objectif expose le nombre de réponses valides, le nombre de questions distinctes, le taux de réussite, la date de dernière pratique, un niveau de confiance et un statut de travail.

- **Non évalué :** aucune réponse valide pour cet objectif.
- **À renforcer :** au moins deux réponses valides et un taux de réussite inférieur à 60 %.
- **Consolidé :** au moins cinq réponses valides, quatre questions distinctes, deux séances distinctes et un taux de réussite d’au moins 80 %.
- **En progression :** tout autre objectif avec au moins une réponse valide.

Le niveau de confiance est faible par défaut, moyen à partir de trois réponses sur trois questions distinctes, et élevé à partir de six réponses sur cinq questions distinctes et deux séances.

Ces seuils sont des règles produit provisoires. Ils ne constituent ni des exigences réglementaires, ni des seuils psychométriques validés, ni une validation officielle de maîtrise. Un taux élevé obtenu sur un petit nombre de questions répétitives ne doit jamais être présenté comme une preuve de maîtrise.

## Sécurité et intégrité

L’identité du candidat provient de la session serveur. L’API n’accepte aucun identifiant candidat fourni par le navigateur. La requête filtre les réponses par candidat et par voie de concours. L’interface ne reçoit ni corrigé, ni commentaire éditorial interne, ni donnée relative aux autres candidats.

Toute modification du catalogue ou de l’affectation d’une question à un objectif doit suivre le processus éditorial. Une question dont l’affectation est absente ou incohérente doit être corrigée dans ce processus, et non attribuée silencieusement à un autre objectif.
