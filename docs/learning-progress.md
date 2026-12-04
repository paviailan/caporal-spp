# Historique et progression QCM

Chaque tentative conserve l'identifiant et la version de la question, le parcours, le chapitre, la difficulté, la session, la réponse choisie, le résultat calculé côté serveur et l'horodatage. Après une réponse incorrecte, le candidat peut déclarer une catégorie d'erreur (lacune, confusion, calcul, mauvaise lecture, raisonnement ou précipitation). Cette auto-classification ne change jamais le score.

La progression fournit le score global, l'historique chronologique, le niveau de maîtrise par chapitre, le nombre de questions et sessions distinctes, les difficultés rencontrées, les erreurs déclarées et la prochaine date de révision. Les chapitres sans tentative restent visibles comme « non évalués ».

La tendance compare les trois dernières sessions aux trois précédentes. Avant six sessions, elle reste « données insuffisantes ». Les seuils de tendance et de maîtrise sont des règles produit provisoires, pas des seuils officiels ni des diagnostics certains.

Les tentatives invalidées ou interrompues restent dans l'historique mais sont exclues des calculs de score et de maîtrise. Le parcours est isolé ; une session ne peut pas s'étendre sur plusieurs dates.

Le module est une couche métier pure, pas une API ni une persistance. En production, le serveur doit authentifier le candidat, attribuer lui-même le résultat, verrouiller les tentatives après validation et appliquer RLS.