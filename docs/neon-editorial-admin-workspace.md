# Étape 10C — espace éditorial connecté

## Objectif
L'espace réel `/admin` est séparé de `/demo/admin`, qui reste une démonstration synthétique en lecture seule. L'espace réel utilise Better Auth pour identifier la session, puis lit les rôles dans `app_private.user_roles`. Les rôles transmis par le navigateur ne sont jamais utilisés pour autoriser une action.

## Accès et files
- `GET /api/admin/access` retourne les rôles résolus côté serveur et indique si le compte peut lire l'espace éditorial.
- `GET /api/admin/questions` retourne une file paginée de questions, filtrable par statut et parcours.
- `GET /api/admin/questions/:questionId` retourne la version courante, ses options, son corrigé, ses sources et les validations de cette version.
- `GET /api/admin/question-reports` réutilise la file de signalements de l'étape 10A.

Les lectures de la file des questions et les contrôles de rôles sont effectués dans la même transaction PostgreSQL. La fiche de question réutilise le dépôt éditorial existant et recontrôle le rôle avant de lire les données.

## Actions dans l'interface
- Éditeur : validation des sources et validation pédagogique.
- Expert-validateur : validation experte uniquement, et uniquement lorsque le domaine l'exige.
- Administrateur : toutes les validations et publication explicite.
- L'interface masque les actions non pertinentes pour le rôle courant, mais la sécurité ne dépend pas de cet affichage : chaque route d'écriture revalide les droits et les prérequis dans PostgreSQL.
- Les signalements peuvent être pris en charge par les rôles autorisés et résolus par l'administrateur lorsqu'ils sont en cours d'examen. La correction d'une question reste un workflow versionné distinct ; l'interface ne propose donc pas de décision « corrigée » sans formulaire de nouvelle version.

## Limites
- Les migrations 0001 à 0005 ne sont pas exécutées sur une base Neon réelle.
- Aucun secret Neon n'est ajouté au dépôt.
- Aucun déploiement et aucune fusion ne sont effectués dans cette étape.
- La file est limitée à 50 entrées par chargement ; une pagination complète reste une amélioration à prévoir si le volume éditorial augmente.

## File de relecture par objectif — 31 décembre 2026

L'espace éditorial affiche un extrait de l'énoncé courant et les libellés de domaine, chapitre et objectif. Les propositions, corrigés, explications et sources restent dans la fiche autorisée, pas dans la réponse de listing. Les filtres voie → domaine → chapitre → objectif sont validés ensemble côté serveur. Les paramètres sont liés à la requête ; liste et total filtré emploient les mêmes conditions dans un instantané transactionnel. Le tri par défaut place les questions actives en validation dont l'objectif ne possède encore aucune question publiée avant les autres ; on peut afficher exclusivement ces objectifs ou trier par modification récente. La couverture globale de la voie ignore les filtres de contenu, statut, ordre, priorité et pagination.

Les liens du tableau de couverture ouvrent la file correspondante. Depuis une fiche, la navigation précédente/suivante parcourt les éléments de la page actuelle sans enregistrer de décision. En cas de changement de statut, la fiche reste ouverte pour permettre de poursuivre la relecture, même si elle sort du filtre. Les contrôles et les rôles restent vérifiés côté serveur ; le bouton publier est désactivé tant que les validations requises ne sont pas toutes approuvées. Aucun mécanisme de validation groupée ou automatique n'est introduit.
