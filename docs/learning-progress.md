# Historique et progression QCM

Chaque tentative conserve l'identifiant et la version de la question, le parcours, le chapitre, la difficulté, la session, la réponse choisie, le résultat calculé côté serveur et l'horodatage. Après une réponse incorrecte, le candidat peut déclarer une catégorie d'erreur (lacune, confusion, calcul, mauvaise lecture, raisonnement ou précipitation). Cette auto-classification ne change jamais le score.

La progression fournit le score global, l'historique chronologique, le niveau de maîtrise par chapitre, le nombre de questions et sessions distinctes, les difficultés rencontrées, les erreurs déclarées et la prochaine date de révision. Les chapitres sans tentative restent visibles comme « non évalués ».

La tendance compare les trois dernières sessions valides aux trois précédentes. Avant six sessions valides, elle reste « données insuffisantes ». Les sessions ne comptent que les réponses valides. Les tentatives invalidées ou interrompues sont conservées dans l'historique, mais exclues des scores, tendances, compteurs d'erreurs et calculs de maîtrise.

Les seuils de tendance et de maîtrise sont des règles produit provisoires, pas des seuils officiels ni des diagnostics certains. Une session ne peut pas s'étendre sur plusieurs dates et les parcours restent strictement isolés.

Le module valide défensivement les tentatives reçues. Il reste une couche métier pure, pas une API ni une persistance. En production, le serveur doit authentifier le candidat, attribuer lui-même le résultat, verrouiller les tentatives après validation et appliquer RLS.


## Passage de la progression aux propositions adaptatives

`createAdaptiveRevisionProposal` relie le bilan `buildLearningProgress` au moteur hebdomadaire existant. Il sélectionne les chapitres dont la prochaine révision est arrivée à échéance, puis construit des tâches facultatives à partir d'options explicites fournies par le planificateur (identifiant, intitulé, date et durée).

Les recommandations conservent le statut de maîtrise, le niveau de confiance, le taux de réussite, les erreurs récurrentes déclarées, la date d'échéance et la priorité. Elles expliquent pourquoi le chapitre est proposé. Une erreur auto-déclarée oriente le contenu de révision, mais ne constitue pas un diagnostic certain.

Les chapitres déjà représentés dans les tâches actives ou déjà proposées ne sont pas ajoutés une seconde fois. Les parcours restent isolés. Les propositions respectent la capacité hebdomadaire du moteur ; une révision qui ne tient pas dans la capacité reste visible comme non planifiée avec une alerte.

Le module ne modifie jamais le programme actif. Il produit uniquement une `PlanningProposal` versionnée. Le candidat doit ensuite accepter tout ou partie des changements ; un refus conserve le programme initial. Une proposition calculée sur une ancienne version est rejetée. Les tâches adaptatives sont toujours facultatives.

Les options de planification restent fournies explicitement : le module ne choisit pas arbitrairement une date ou une durée et ne prétend pas disposer d'un calendrier réel des disponibilités quotidiennes. L'interface de production devra présenter la proposition et ses compromis avant toute décision, puis appliquer la décision côté serveur dans une transaction avec contrôle de version et journal d'audit.
