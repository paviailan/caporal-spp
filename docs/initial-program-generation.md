# Génération du programme initial

## Contrat V1

Le générateur initial reçoit un parcours, une date de début, une date de concours, un catalogue de chapitres validé, des disponibilités hebdomadaires et, si disponibles, les évaluations de maîtrise mesurées par chapitre. Il peut aussi recevoir un auto-positionnement déclaratif par chapitre, qui n'est jamais converti en évaluation de maîtrise. Le catalogue versionné est fourni par `getTrackPedagogicalCatalog(track)` et son adaptateur `getProgramChapters(track)` dans `src/planning/catalog.ts`. Il produit un programme candidat déterministe découpé par semaines et séances.

### Phases pédagogiques

Chaque semaine reçoit une phase indicative : fondations, application, consolidation ou révision finale. Une préparation d’une semaine reste en fondations. À partir de quatre semaines, le moteur garantit les quatre phases dans l’ordre ; pour les périodes de deux ou trois semaines, seules les phases compatibles avec la durée sont affichées. Les seuils de répartition sont des heuristiques initiales, pas des prescriptions officielles. Ces libellés n’affirment pas qu’un examen blanc est déjà planifié.

### Examens blancs configurables

Le générateur reçoit une politique d’examen blanc propre au parcours : semaine de démarrage, cadence et parties chronométrées. Chaque partie est limitée à 60 minutes ; toutes les parties d’un même examen sont placées le même jour dans un bloc continu suffisant. Les règles nationales versionnées sont définies dans `official-exam-policy.ts` avec leurs références Légifrance. Le moteur de planification reste générique et reçoit la politique en entrée. Avant toute utilisation pour une session réelle, l’arrêté d’ouverture et les consignes de l’autorité organisatrice doivent être contrôlés. Si aucun bloc n’est disponible, la semaine concernée est signalée sans dépasser les disponibilités.

### Règles

- Un seul parcours par génération : tout chapitre ou bilan provenant de l'autre parcours provoque une erreur.
- Les dates et capacités sont validées avant génération.
- Les prérequis sont contrôlés, les cycles et références inconnues sont refusés.
- Les chapitres sont ordonnés de manière déterministe selon la priorité pédagogique et les prérequis.
- Les chapitres déjà maîtrisés reçoivent un volume réduit de révision d’entretien (25 % du volume estimé, avec un minimum de 20 minutes) au lieu d’un nouveau parcours complet.
- Après la première acquisition complète, le moteur propose des rappels espacés à J+1, J+3, J+7, J+14 et J+30. Pour un chapitre déjà maîtrisé, les rappels sont espacés à J+21 et J+42. Ces intervalles sont provisoires et devront être calibrés.
- Les rappels utilisent uniquement les créneaux encore disponibles ; les rappels impossibles à placer sont signalés séparément.
- Les séances sont limitées à 60 minutes et ne sont planifiées que sur les jours disponibles.
- L'ordre des séances d'une même journée conserve les prérequis pédagogiques ; les examens blancs restent regroupés par parties et les révisions espacées sont ajoutées ensuite.
- Le volume hebdomadaire respecte la cible éventuelle et les disponibilités déclarées.
- Les chapitres non planifiables avant la date cible sont explicitement signalés ; ils ne sont jamais supprimés silencieusement.
- Le résultat est une proposition initiale. Il ne devient pas le programme actif avant validation explicite du candidat.
- L'auto-positionnement (`selfAssessment`) ne modifie que la priorité de programmation : « pas encore étudié » et « quelques bases » remontent plus haut que « plutôt à l'aise ». Les évaluations issues des réponses QCM (`assessments`) ont toujours la priorité sur cette déclaration. Aucun niveau de maîtrise, taux de réussite ou statut « maîtrisé » n'est déduit de l'auto-positionnement.\n\nL'auto-positionnement (`selfAssessment`) ne modifie que la priorité de programmation : « pas encore étudié » et « quelques bases » remontent plus haut que « plutôt à l'aise ». Les évaluations issues des réponses QCM (`assessments`) ont toujours la priorité sur cette déclaration. Aucun niveau de maîtrise, taux de réussite ou statut « maîtrisé » n'est déduit de l'auto-positionnement.

### Limites connues de cette première version

Le générateur répartit les temps pédagogiques estimés du catalogue, attribue une phase indicative à chaque semaine, ajoute des révisions espacées et peut planifier les examens blancs et la préparation orale à partir de politiques versionnées. Le module de préparation physique n'est pas encore planifié. Le générateur dispose d'un adaptateur pur qui assemble la préparation active, le catalogue de la voie et un auto-positionnement terminé. Le service candidat persiste chaque brouillon comme un instantané versionné, l'affiche semaine par semaine et attend une décision explicite. L'approbation active la nouvelle version et archive l'ancienne dans la même transaction ; le refus conserve le programme approuvé existant. Le suivi d'exécution des séances et les ajustements adaptatifs restent à réaliser. Les durées, priorités et seuils pédagogiques du catalogue devront être calibrés avec des formateurs et experts.

## Référentiel réglementaire des examens blancs

Le module `official-exam-policy.ts` conserve une politique versionnée et sourcée pour chaque voie externe. La base réglementaire nationale vérifiée le 04/12/2026 prévoit deux QCM écrits d'une heure chacun :
- voie externe classique : QCM à partir d'un texte ou dossier documentaire, puis QCM de mathématiques ;
- voie externe réservée aux SPV : QCM à partir d'un texte ou dossier documentaire, puis QCM sur les activités et compétences de l'équipier SPV.

Les durées et intitulés sont reliés au décret n° 2020-1474, article 2, et les programmes de la seconde épreuve à l'arrêté du 30 novembre 2020, articles 1 et 2. Les références, dates de publication, dates d'effet, URLs et date de vérification sont conservées dans le code. L'arrêté d'ouverture et les consignes propres à chaque session doivent toutefois être contrôlés avant utilisation réelle : le référentiel national ne remplace pas les précisions de l'autorité organisatrice.

- À partir de quatre semaines, la répartition des phases garantit une phase de fondations, d'application, de consolidation puis de révision finale. Sur les périodes plus courtes, seules les phases compatibles avec la durée sont affichées.
- Lorsqu'un bilan de maîtrise existe, le score de priorité calculé à partir des résultats, erreurs récurrentes et de l'importance du chapitre pilote l'ordre de programmation. Sans bilan, le moteur utilise l'importance éditoriale du catalogue.

## Préparation orale (optionnelle)

Le décret n° 2020-1474, article 4, fixe l'entretien du concours externe de caporal à 15 minutes, dont 5 minutes au plus de présentation. Le module conserve cette durée comme format officiel de l'épreuve, mais distingue clairement les séances d'entraînement : elles sont configurables (durée, cadence et thèmes) et ne prétendent pas reproduire à chaque fois la durée de l'entretien réel.

Le générateur peut ajouter des séances de préparation orale en utilisant uniquement les disponibilités restantes, après les apprentissages et examens blancs, avant les rappels espacés. Les thèmes tournent dans l'ordre fourni par le catalogue pédagogique. Les semaines sans créneau suffisant sont signalées ; aucune séance n'est ajoutée en surcharge. La préparation orale reste désactivable en omettant sa politique dans l'entrée. Le simulateur de jury assisté par IA, l'enregistrement audio et l'analyse détaillée des réponses ne sont pas encore implémentés.


Les tests d'intégration génèrent désormais un programme complet à partir de chacun des deux catalogues et vérifient que tous les chapitres sont planifiés sans mélange de parcours ni dépassement de capacité. Le contrôle du catalogue détecte également les cycles de prérequis avant l'appel au générateur.
