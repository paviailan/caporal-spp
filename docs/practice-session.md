# Parcours d'entraînement QCM

Le candidat répond à une question publiée, valide sa réponse, voit la correction, peut signaler une anomalie et passer à la suite. Après une erreur, il peut indiquer la catégorie de difficulté rencontrée. Ce choix est facultatif et n'influence pas le score.

Une tentative conserve l'identifiant et la version de la question, le parcours, le chapitre, la difficulté, la session, la réponse choisie, le résultat et l'horodatage. La bonne réponse est calculée côté serveur ; le candidat ne transmet jamais le booléen de réussite. Les tentatives historiques ne sont pas réécrites par une correction éditoriale ultérieure.

`practice-session.ts` enregistre les tentatives et leur contexte pédagogique. `learning-progress.ts` agrège les tentatives en progression par chapitre, synthèse par session, tendance et catégories d'erreurs. Les tentatives invalidées ou interrompues sont conservées mais exclues des calculs.

La démo `/demo/candidat` utilise trois questions fictives et un état temporaire en navigateur. Aucun historique durable, compte, API ou enregistrement en base n'est encore relié.

Avant production : authentification, API serveur, persistance transactionnelle et idempotente, RLS, contrôle de version, reprise de session, tests d'intégration et tests E2E.

## Frontière de sécurité : diffusion et correction côté serveur

Le module `src/planning/candidate-question.ts` définit deux opérations séparées :

1. `createCandidateQuestionDelivery` n'émet qu'une projection destinée au candidat : énoncé, quatre choix, parcours, chapitre, difficulté et durée estimée. Le corrigé, la bonne réponse, les sources et les validations éditoriales ne figurent pas dans cet objet.
2. `gradeIssuedCandidateAnswer` calcule le résultat côté serveur à partir de la version exacte délivrée et d'un enregistrement d'émission conservé côté serveur. La correction détaillée n'est retournée qu'après le calcul.

L'enregistrement d'émission (`IssuedQuestionRecord`) est une donnée interne : il ne doit jamais être renvoyé au navigateur ni accepté tel quel depuis une requête cliente. Le serveur doit le retrouver à partir de l'utilisateur authentifié et de la session active, puis vérifier que la question a effectivement été délivrée à cette session. L'identifiant de tentative doit être idempotent et lié au candidat.

Une question déjà délivrée est évaluée sur sa version exacte, même si une version plus récente est devenue courante entre-temps. Cela préserve l'interprétation historique de la tentative. En revanche, une question suspendue ou archivée ne peut pas être corrigée par ce service.

**Limite actuelle :** ce module est une frontière métier pure, pas encore une route API ni un système d'authentification. Il ne prouve pas à lui seul l'identité du candidat ou l'existence d'une session en base. Ces contrôles devront être réalisés par le service serveur et les contraintes de base de données avant tout appel à ces fonctions.
