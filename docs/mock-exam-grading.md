# Correction différée des examens blancs

## Règle produit

Aucune bonne réponse, explication, source éditoriale ou information de correction n'est disponible pendant un examen blanc. La session candidate contient uniquement les énoncés, les choix et les sélections du candidat.

La correction n'est calculée qu'après le passage de la session à l'état `submitted` ou `expired`. Une session encore `in-progress` est systématiquement refusée.

## Moteur métier

`src/planning/mock-exam-grading.ts` fournit :

- `gradeMockExamSession` : compare les réponses aux versions exactes des questions délivrées pendant l'épreuve ;
- un score global calculé sur les questions valides, les non-réponses comptant comme incorrectes ;
- les résultats par partie, domaine officiel et chapitre pédagogique ;
- une correction question par question avec réponse choisie, réponse attendue et explication ;
- des tentatives d'apprentissage uniquement pour les questions répondues et non neutralisées ;
- la neutralisation d'une question invalidée, exclue du dénominateur et sans réponse officielle révélée.

Les questions neutralisées restent visibles dans le bilan avec le motif de neutralisation. Les anciennes versions restent corrigeables même si la question est ensuite suspendue ou archivée : le résultat se fonde sur la version réellement délivrée au candidat.

## Intégrité des versions

Le correcteur exige une correspondance exacte entre la question candidate enregistrée dans la session et la version privée fournie au moteur : identifiant, version, parcours, domaine, chapitre, objectif, énoncé, options, difficulté et durée estimée.

Une version manquante, dupliquée ou différente bloque la correction. Les réponses qui référencent une question ou une option inconnue sont rejetées. Les entrées de neutralisation doivent elles aussi correspondre à une question et à une version de la session.

Pour une épreuve expirée, la date de finalisation retenue est l'échéance calculée à partir de l'heure de départ serveur et de la durée réglementaire totale. Pour une remise anticipée, l'horodatage de remise est utilisé.

## Contrat serveur indispensable avant production

Ce module est une fonction métier pure. Il ne constitue pas à lui seul un système sécurisé. L'API de production devra impérativement :

1. authentifier le candidat et vérifier qu'il est propriétaire de la session ;
2. utiliser une heure serveur pour le départ, les réponses, la remise et l'expiration ;
3. charger la session et les versions privées depuis la base, jamais depuis le navigateur ;
4. charger les versions exactes délivrées, et non simplement la version courante du catalogue ;
5. vérifier les droits d'accès aux neutralisations et conserver l'auteur, la date et le motif dans un journal d'audit ;
6. appeler le correcteur dans une transaction et enregistrer le résultat de façon idempotente ;
7. ne rendre la correction accessible qu'au propriétaire de la session après finalisation ;
8. conserver le résultat et les tentatives générées afin qu'une nouvelle lecture ne crée pas de doublons.

Une question neutralisée doit être exclue du score et des tentatives de maîtrise. La décision de neutralisation doit être prise par un rôle éditorial autorisé, jamais par le candidat.

## Limites actuelles

- Pas de route API, d'authentification, de base de données ou de persistance.
- Pas de génération PDF ni d'écran de restitution connecté.
- Les libellés de domaine et de chapitre sont actuellement leurs identifiants ; le catalogue devra fournir les libellés UI.
- Les tentatives d'apprentissage sont produites en mémoire. L'intégration future devra les enregistrer dans la même transaction que le résultat d'examen.
- Le correcteur ne décide pas si une question doit être neutralisée ; il applique une liste de décisions éditoriales déjà validées.
