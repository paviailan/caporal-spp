# Handlers applicatifs QCM — candidat

Statut : handlers candidat et adaptateur RPC historique restent en place ; le flux éditorial de signalements dispose désormais de routes Next.js dédiées Better Auth + Neon. Aucun projet Supabase distant ni base Neon réelle n'est connecté.

## Fonctions livrées

Le module `src/planning/qcm-api-handlers.ts` expose quatre opérations :

| Handler | Rôle |
|---|---|
| `handleStartPracticeSession` | Démarre une session sur le parcours classique ou SPV choisi |
| `handleGetNextPracticeQuestion` | Sélectionne une question publiée du parcours, crée l'émission serveur et renvoie la projection candidat |
| `handleSubmitPracticeAnswer` | Vérifie l'émission, corrige sur la version délivrée et enregistre la tentative |
| `handleSubmitQuestionReport` | Crée un signalement associé à une émission réellement délivrée |

Les validateurs de `qcm-api-contract.ts` appliquent des listes blanches de propriétés, valident les UUID et bornent les textes. Le navigateur ne peut pas fournir l'auteur, le rôle, la correction, l'horodatage de réponse, la version de question, le snapshot de l'énoncé ou l'état éditorial.

## Garanties attendues du dépôt

Le dépôt injecté doit implémenter chaque handler dans une vraie transaction SQL :

- Toutes les lectures sont limitées à l'utilisateur authentifié fourni par l'authenticator.
- La session et l'émission sont verrouillées lors de la lecture/mise à jour sensible.
- La sélection ne renvoie que des questions publiées du parcours de la session et respecte la politique anti-répétition.
- L'émission est enregistrée avec sa version exacte et un identifiant opaque distinct de sa clé primaire interne.
- La réponse est corrigée à partir de la clé privée de la version émise.
- L'insertion de la tentative et la consommation de l'émission sont atomiques et à usage unique.
- Une clé d'idempotence rejouée avec le même payload renvoie le résultat initial ; réutilisée avec un autre payload, elle produit un conflit.
- Un signalement est limité à une question délivrée à ce candidat ; la base fixe elle-même l'auteur, la version et le snapshot de l'énoncé.
- Un seul signalement par émission est accepté, conformément à l'index SQL.

Les handlers utilisent déjà les fonctions métier existantes `createCandidateQuestionDelivery`, `gradeIssuedCandidateAnswer` et `submitQuestionReport`. Ils ne font pas confiance au client pour le score ou l'émission.

## Réponses API

Les handlers renvoient des enveloppes `{ data }` ou `{ error: { code, message } }` avec les statuts suivants :
- 200 : question délivrée ou réponse enregistrée/rejouée ;
- 201 : session créée ou signalement créé ;
- 400 : payload invalide ;
- 401 : session Auth absente/invalide ;
- 404 : session, émission ou question disponible introuvable ;
- 409 : session inactive, émission déjà consommée, clé d'idempotence réutilisée différemment ou conflit d'état ;
- 500 : erreur interne avec message générique, sans détails de base de données.

## Tests

Les tests couvrent l'authentification avant transaction, les champs falsifiés, la projection sans réponse ni explication, la séparation des parcours, la correction par version émise, les horodatages serveur, l'idempotence, l'usage unique, les catégories d'erreur, les signalements, la conservation de la version effectivement délivrée après mise à jour de la question, et l'absence de mutation de la banque par un candidat.

La CI n°387 est entièrement verte : TypeScript, 365 tests unitaires sur 30 fichiers, audit des dépendances (0 vulnérabilité), build de production, 15 migrations PostgreSQL et tests SQL/RLS/RPC sur base jetable. [Détails de la CI](https://github.com/paviailan/caporal-spp/actions/runs/47639864461).

Ces tests avec dépôts en mémoire ne prouvent pas encore le comportement sous concurrence PostgreSQL. Les tests SQL doivent couvrir deux soumissions concurrentes, la même clé d'idempotence, deux clés pour une émission, la consommation atomique et le signalement concurrent.

## RPC PostgreSQL serveur disponibles

Les migrations `202612060013_candidate_qcm_rpc.sql` et `202612060014_editorial_report_rpc.sql` ajoutent six fonctions transactionnelles. La migration 015 ajoute une septième fonction de sélection et délivrance atomique :
- `start_candidate_practice_session` ;
- `issue_candidate_practice_question` ;
- `issue_next_candidate_practice_question` (sélection filtrée et émission atomique) ;
- `submit_candidate_practice_answer` ;
- `create_candidate_question_report` ;
- `move_candidate_question_report_into_review` ;
- `resolve_candidate_question_report`.

Elles sont `SECURITY DEFINER`, utilisent un `search_path` vide et leur exécution est révoquée à `PUBLIC`, `anon` et `authenticated`. Seul `service_role` peut les appeler. Le serveur doit donc vérifier la session Supabase Auth avant d'utiliser cette clé privilégiée. Les RPC éditoriales rechargent les rôles dans `user_roles` : un éditeur peut examiner et corriger en créant une nouvelle version, mais seul un administrateur peut suspendre une question. Les tests PostgreSQL confirment l'absence de fuite de la réponse à l'émission, le calcul côté base, l'idempotence, l'usage unique, la séparation des parcours, le snapshot de signalement, la correction versionnée, le refus de suspension par un éditeur et l'autorisation de suspension par un administrateur.


## Adaptateur Supabase RPC typé

Le module `src/planning/candidate-qcm-rpc.ts` traduit les appels TypeScript en appels aux sept RPC SQL et valide strictement leurs résultats :
- démarrage de session ;
- émission de question avec projection candidat sans clé de réponse ;
- correction calculée en base ;
- création de signalement ;
- mise en revue éditoriale ;
- résolution, correction versionnée ou suspension.

Il ne dépend pas encore du package Supabase : il utilise une interface structurelle compatible avec la méthode `rpc` d'un client serveur Supabase. Cela permet de tester les arguments et les résultats sans secret ni projet distant. L'identifiant candidat/éditeur fourni à ces fonctions doit impérativement provenir d'une session Supabase Auth vérifiée côté serveur, jamais du corps HTTP.

La migration `202612060015_next_candidate_question.sql` ajoute `issue_next_candidate_practice_question` : la sélection et l'émission se font dans une seule transaction SQL, avec parcours de la session, filtres optionnels domaine/chapitre/difficulté, absence de doublon dans la session et ordre pseudo-aléatoire stable par session. Les questions déjà vues peuvent réapparaître dans une session ultérieure pour la révision espacée. L'adaptateur expose `issueNextCandidatePracticeQuestionRpc` et renvoie `null` quand le pool filtré est épuisé. Les handlers transactionnels existants (`qcm-api-handlers.ts`) et cet adaptateur RPC restent deux couches distinctes : ne pas simuler une transaction multi-requêtes PostgREST en enchaînant les appels. Il faudra encore finaliser l'orchestration serveur.

## Orchestration HTTP candidate sur RPC

Le module `src/planning/qcm-rpc-handlers.ts` relie l'authenticator serveur à l'adaptateur RPC typé :
- authentification avant même la création/récupération du client RPC privilégié ;
- démarrage de session ;
- récupération de la prochaine question avec filtres optionnels ;
- soumission de réponse ;
- création de signalement ;
- conversion des erreurs SQL en réponses HTTP génériques (400/401/404/409/500), sans exposer les détails internes.

Le client RPC est injecté par dépendance. Le module ne crée pas de client Supabase, ne lit aucune variable d'environnement et ne fournit pas encore d'implémentation réelle de l'authenticator. Il s'agit d'une couche de handlers testable, pas encore de routes Next.js.

## Service applicatif candidat

Le module `src/planning/candidate-qcm-service.ts` orchestre les quatre opérations du parcours candidat en s'appuyant directement sur les RPC atomiques :
- `startSession` valide le parcours et démarre une session ;
- `nextQuestion` valide la session et les filtres facultatifs (domaine, chapitre, difficulté), puis appelle la sélection/délivrance atomique ;
- `submitAnswer` valide l'émission, l'option et la clé d'idempotence, puis laisse PostgreSQL calculer la correction ;
- `submitReport` valide le signalement et l'associe à l'émission serveur.

Le service lit d'abord l'identifiant depuis un authenticator injecté, refuse une session absente ou un identifiant non UUID et ne lit jamais l'identité dans le payload. Les erreurs SQL sont converties en réponses génériques : aucun détail de schéma ou message interne n'est renvoyé au candidat. Une sélection sans question disponible renvoie explicitement `{ question: null }`, sans créer de fausse question ni modifier la session.

Les tests du service utilisent un client RPC simulé. Ils vérifient l'ordre authentification/validation/appel SQL, les listes blanches de propriétés, les filtres de sélection, la liaison d'un signalement à l'émission, l'absence de champs de correction fournis par le client et la non-divulgation des erreurs internes. Ce service n'est pas encore une route HTTP et son authenticator doit être relié à une vraie session Supabase Auth côté serveur avant toute utilisation réelle.

## Service éditorial

Le module `src/planning/editorial-qcm-service.ts` relie l'authentification serveur aux deux RPC de gestion des signalements :
- passage d'un signalement ouvert en revue ;
- résolution sans changement, rejet, doublon, correction versionnée ou suspension.

Le payload de correction est validé avant l'appel SQL : quatre options distinctes, UUID valides, une réponse correcte parmi les options, difficulté et durée bornées, au moins une source documentée, dates réelles et URL HTTPS lorsqu'elle est fournie. Les champs supplémentaires sont refusés. Les autorisations finales restent vérifiées en base à partir de `user_roles` : un éditeur ne peut pas suspendre une question ; seul un administrateur le peut. Les erreurs de permission, d'état obsolète et les erreurs internes sont converties en réponses 403, 409 ou 500 sans exposer les détails SQL.

Le service est testé avec un client RPC simulé ; il ne remplace ni les contrôles SQL ni une authentification Supabase Auth réelle.

## Ce qui reste à faire avant un vrai lancement

1. Relier les services candidat et éditorial à un authenticator Supabase Auth côté serveur et aux routes Next.js, avec limites de payload et limitation de débit.
2. Finaliser les tests HTTP et les tests PostgreSQL de concurrence/idempotence.
3. Vérifier les bundles client, HTML initial et réponses réseau pour toute fuite de réponse correcte ou d'explication avant correction.
4. Connecter l'interface QCM candidate et la file de signalements admin.
5. Créer un projet Supabase Caporal SPP dédié seulement après accord explicite ; aucun projet distant existant ne doit être réutilisé.


Les handlers et l'adaptateur RPC sont des composants testés séparément, pas encore une API déployable ni une preuve de sécurité de bout en bout. Aucune clé service_role ni donnée de compte n'est présente dans le dépôt.


## Transport HTTP QCM

Le module `src/planning/qcm-http.ts` expose deux factories injectables :
- `createCandidateQcmHttpHandlers` : démarrage, sélection de question, réponse et signalement ;
- `createEditorialQcmHttpHandlers` : mise en revue et résolution d'un signalement.

Chaque handler :
- impose la méthode HTTP attendue et renvoie `405` avec `Allow` sinon ;
- exige `application/json` pour les payloads ;
- borne le corps à 16 Kio par défaut, en contrôlant `Content-Length` et le flux réellement reçu (y compris les requêtes chunked) ;
- refuse JSON invalide, tableau, valeur nulle et paramètres de query inconnus/dupliqués ;
- renvoie `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` et un type JSON explicite ;
- exige une interface de limitation de débit injectée et échoue fermée si celle-ci est indisponible ;
- ne renvoie pas les exceptions internes au client.

Le contrôle métier des champs reste dans les services candidat/éditorial, qui obtiennent l'identité auprès de l'authenticator serveur et appliquent leurs propres listes blanches. Le transport ne prend jamais d'identifiant d'utilisateur ou de rôle depuis le corps de requête.

### Limitation de débit et limites restantes

Aucun limiteur en mémoire ni faux mécanisme distribué n'est présenté comme une protection réelle. L'implémentation de production devra utiliser un stockage partagé et dériver ses clés d'une identité authentifiée et/ou d'une adresse IP fournie par une couche proxy de confiance. Ne pas faire confiance directement à `X-Forwarded-For` fourni par le client. Si le limiteur échoue, la requête est refusée en `503`.

Ces factories sont des adaptateurs testables, pas des routes exposées. Il manque toujours :
1. les fichiers `app/api/**/route.ts` qui les appellent ;
2. une implémentation réelle de l'authenticator Supabase Auth ;
3. un client Supabase serveur/service-role initialisé uniquement après authentification ;
4. un limiteur distribué configuré ;
5. les contrôles d'origine/CSRF adaptés au mode de session choisi ;
6. les tests d'intégration HTTP contre un vrai projet Supabase dédié.

Aucun secret, projet distant, compte réel ou déploiement n'est créé par cette couche.


### Vérification de la couche HTTP

CI n°420 et CI de pull request n°421 : 384 tests réussis sur 32 fichiers, TypeScript réussi, build Next.js de production réussi, audit npm sans vulnérabilité et 15 migrations PostgreSQL avec tests SQL/RLS/RPC réussis. Les 10 nouveaux tests HTTP couvrent notamment les méthodes, le JSON, les payloads trop volumineux (y compris flux chunked), les paramètres dupliqués, le rate limiting, l'échec fermé du limiteur et l'absence de fuite d'erreurs internes.

- [CI push n°420](https://github.com/paviailan/caporal-spp/actions/runs/47645032443)
- [CI pull request n°421](https://github.com/paviailan/caporal-spp/actions/runs/47645036593)

Cette validation porte sur les factories HTTP injectables ; elle ne constitue pas encore un test d'une route exposée avec Supabase Auth réel.


## Protection CSRF et méthodes HTTP

Le transport `src/planning/qcm-http.ts` impose désormais une liste d'origines de confiance explicites (`allowedOrigins`) au démarrage :
- aucune origine absente, `null`, inconnue ou wildcard n'est acceptée ;
- les origines configurées doivent être canoniques en HTTPS (HTTP uniquement pour localhost en développement) ;
- les requêtes avec `Sec-Fetch-Site: cross-site` sont refusées ;
- le contrôle d'origine intervient avant le rate limiter et avant tout appel métier ;
- les mutations éditoriales et candidates sont protégées de la même façon.

La récupération de la prochaine question est maintenant une requête `POST` JSON, car elle crée une émission persistée et modifie l'état de la session. `GET` est refusé avec `405 Allow: POST`. Le payload n'accepte que `sessionId` et un objet `filters` contenant domaine, chapitre et difficulté ; les champs inconnus sont refusés.

Ce contrôle d'origine constitue une défense CSRF au niveau transport, mais ne remplace pas la configuration sécurisée des cookies de session (`HttpOnly`, `Secure`, `SameSite` adapté), l'authentification serveur, ni les vérifications d'autorisation en base. L'origine autorisée devra être injectée depuis une configuration serveur maîtrisée, jamais depuis une requête entrante.


### Vérification CSRF / méthode d'émission

CI PR n°431 : 386 tests réussis sur 32 fichiers ; TypeScript, build Next.js, audit npm (0 vulnérabilité) et tests PostgreSQL/RLS/RPC réussis. Les tests HTTP vérifient maintenant l'origine absente, l'origine non autorisée, `Sec-Fetch-Site: cross-site`, les origines de configuration non sûres, ainsi que l'interdiction de l'émission de question par GET.

[CI n°431](https://github.com/paviailan/caporal-spp/actions/runs/47673120878)

La validation reste limitée aux factories de transport injectables. Aucun endpoint Next.js n'est exposé tant que l'authenticator réel, le client serveur et le limiteur distribué ne sont pas configurés.


### Configuration d'origine immuable et CI

La liste d'origines de confiance est maintenant copiée et figée à la création des handlers : une modification ultérieure du tableau de configuration appelant ne peut pas ajouter un domaine autorisé. Les options de transport utilisées par les handlers sont capturées au démarrage.

CI push n°440 : 387 tests réussis sur 32 fichiers, TypeScript, build de production, audit npm sans vulnérabilité et tests PostgreSQL/RLS/RPC réussis. [Détails CI](https://github.com/paviailan/caporal-spp/actions/runs/47673343295).


## Routes éditoriales Better Auth + Neon

Les opérations de revue et de résolution des signalements sont désormais exposées par :
- `POST /api/admin/question-reports/:reportId/review`
- `POST /api/admin/question-reports/:reportId/resolve`

Ces routes chargent à la demande le service Neon côté serveur, authentifient avec Better Auth, puis utilisent le dépôt PostgreSQL transactionnel décrit dans `docs/neon-editorial-report-repository.md`. Les rôles proviennent exclusivement de `app_private.user_roles`. Le corps JSON ne peut pas fournir l'identité ni les rôles.

La file de signalements (`GET`), la validation des sources/compétences, la publication et les routes du parcours candidat ne sont pas encore raccordées à Neon. Les anciennes RPC Supabase restent uniquement pour compatibilité avec les handlers existants.
