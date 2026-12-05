# Historique et progression QCM

Chaque tentative conserve l'identifiant et la version de la question, le parcours, le chapitre, la difficulté, la session, la réponse choisie, le résultat calculé côté serveur et l'horodatage. Après une réponse incorrecte, le candidat peut déclarer une catégorie d'erreur (lacune, confusion, calcul, mauvaise lecture, raisonnement ou précipitation). Cette auto-classification ne change jamais le score.

La progression fournit le score global, l'historique chronologique, le niveau de maîtrise par chapitre, le nombre de questions et sessions distinctes, les difficultés rencontrées, les erreurs déclarées et la prochaine date de révision. Les chapitres sans tentative restent visibles comme « non évalués ».

La tendance compare les trois dernières sessions valides aux trois précédentes. Avant six sessions valides, elle reste « données insuffisantes ». Les sessions ne comptent que les réponses valides. Les tentatives invalidées ou interrompues sont conservées dans l'historique, mais exclues des scores, tendances, compteurs d'erreurs et calculs de maîtrise.

Les seuils de tendance et de maîtrise sont des règles produit provisoires, pas des seuils officiels ni des diagnostics certains. Une session ne peut pas s'étendre sur plusieurs dates et les parcours restent strictement isolés.

Le module valide défensivement les tentatives reçues. Il reste une couche métier pure, pas une API ni une persistance. En production, le serveur doit authentifier le candidat, attribuer lui-même le résultat, verrouiller les tentatives après validation et appliquer RLS.
