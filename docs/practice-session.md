# Parcours d'entraînement QCM

## Parcours candidat

1. Le candidat ouvre une série rattachée à son parcours de concours.
2. Il sélectionne une réponse parmi quatre propositions.
3. Il valide sa réponse une seule fois pour cette question.
4. L'application compare la réponse à la version publiée présentée au candidat.
5. Elle affiche immédiatement le résultat et l'explication pédagogique.
6. Le candidat peut signaler un problème depuis la correction, expliquer son désaccord et suggérer une réponse.
7. Il passe à la question suivante, puis consulte le bilan de la série.

## Règles métier

- Seules les questions au statut `published` sont admissibles à l'entraînement.
- Une tentative conserve l'identifiant et la version exacte de la question, le parcours, la réponse choisie, le résultat et l'horodatage.
- Le candidat ne transmet jamais lui-même le booléen de réussite : le résultat est calculé à partir du corrigé de la version présentée.
- Une réponse validée ne peut pas être remplacée dans la même tentative.
- Une correction éditoriale ultérieure ne réécrit pas les tentatives historiques.
- Le score d'une courte série est un indicateur ponctuel ; il ne suffit jamais à lui seul pour déclarer un chapitre maîtrisé.
- Le signalement est distinct de la réponse : la proposition du candidat ne modifie ni le corrigé, ni le score, ni le statut éditorial.

## Modèle technique actuel

`src/planning/practice-session.ts` fournit des fonctions pures pour enregistrer une tentative sur une question publiée et calculer un score de série. Les tests vérifient notamment le refus des questions non publiées, l'appartenance de la réponse aux quatre choix, la conservation de la version et le calcul du score.

## Limites de la démonstration

L'interface `/demo/candidat` utilise trois questions fictives codées pour l'aperçu. Les réponses et le score sont conservés uniquement dans l'état temporaire du navigateur pendant la page. Aucun compte, historique durable, appel API ou enregistrement en base n'est encore relié.

Le moteur de tentative ne constitue pas à lui seul une autorisation serveur. En production, le serveur devra charger la version publiée depuis la base, authentifier le candidat, vérifier le parcours et l'accès à la question, calculer le résultat côté serveur, puis enregistrer la tentative de façon transactionnelle et idempotente. Les politiques RLS devront empêcher un candidat de modifier une tentative existante ou de choisir son résultat.

## À construire avant la mise en production

- Sélection des séries selon le parcours, le chapitre, la difficulté et les objectifs de révision.
- Authentification et persistance Supabase avec RLS.
- API serveur qui calcule et enregistre les tentatives.
- Historique durable et reprise de session.
- Tests d'intégration sur les permissions, doublons, concurrence et versions éditoriales.
- Tests E2E sur ordinateur et mobile.
