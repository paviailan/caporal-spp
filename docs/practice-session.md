# Parcours d'entraînement QCM

Le candidat répond à une question publiée, valide sa réponse, voit la correction, peut signaler une anomalie et passer à la suite. Après une erreur, il peut indiquer la catégorie de difficulté rencontrée. Ce choix est facultatif et n'influence pas le score.

Une tentative conserve l'identifiant et la version de la question, le parcours, le chapitre, la difficulté, la session, la réponse choisie, le résultat et l'horodatage. La bonne réponse est calculée côté serveur ; le candidat ne transmet jamais le booléen de réussite. Les tentatives historiques ne sont pas réécrites par une correction éditoriale ultérieure.

`practice-session.ts` enregistre les tentatives et leur contexte pédagogique. `learning-progress.ts` agrège les tentatives en progression par chapitre, synthèse par session, tendance et catégories d'erreurs. Les tentatives invalidées ou interrompues sont conservées mais exclues des calculs.

La démo `/demo/candidat` utilise trois questions fictives et un état temporaire en navigateur. Aucun historique durable, compte, API ou enregistrement en base n'est encore relié.

Avant production : authentification, API serveur, persistance transactionnelle et idempotente, RLS, contrôle de version, reprise de session, tests d'intégration et tests E2E.