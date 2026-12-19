# Dépôt transactionnel des signalements éditoriaux — Neon

Statut : dépôt PostgreSQL standard, service applicatif Better Auth, file éditoriale GET et routes POST de traitement implémentés ; tests d'intégration sur PostgreSQL jetable. Aucun accès à une base Neon réelle et aucun déploiement.

## Périmètre de cette étape

- Migration `0002_qcm_editorial.sql` : schéma QCM éditorial standard dans `app_private`, sans dépendance à Supabase Auth, `auth.uid()`, RPC Supabase ou rôles PostgreSQL Supabase.
- Dépôt `createNeonEditorialReportRepository` : implémente `EditorialReportRepository` avec un seul `PoolClient` PostgreSQL pour toute l'opération.
- Le dépôt lit les signalements, reconstruit les versions, choix, sources et validations d'une question, applique les mises à jour conditionnelles, crée les nouvelles versions et écrit les événements d'audit.
- La file utilise une requête paginée, triée par date de création décroissante puis UUID décroissant, avec filtre optionnel `open`, `in-review` ou `resolved`. Le total correspond au filtre, indépendamment de la page.
- Le contrôle des rôles lit `app_private.user_roles` sur la même connexion et verrouille les affectations actives avec `FOR SHARE`. Une révocation concurrente attend la fin de la transaction éditoriale ; l'autorisation ne peut donc pas devenir obsolète au milieu de l'action.
- Le domaine métier existant `moveQuestionReportIntoReview` / `resolveEditorialQuestionReport` est réutilisé : les règles d'autorisation, la validation de la correction et les décisions ne sont pas réécrites dans l'adaptateur.
- `createNeonEditorialQcmService` orchestre maintenant la session Better Auth, la validation stricte des entrées et le dépôt transactionnel. Le service historique basé sur RPC reste disponible pour la compatibilité, mais les nouveaux appels peuvent utiliser explicitement le service Neon.

## Transactions et cohérence

La séquence entière est exécutée dans `BEGIN / COMMIT` sur un unique client :
1. verrouillage et lecture du rôle serveur ;
2. lecture verrouillée du signalement ;
3. lecture verrouillée de la question et de ses versions ;
4. vérification métier ;
5. mise à jour conditionnelle du signalement et de la version courante ;
6. insertion de l'événement d'audit ;
7. validation de la transaction.

Toute erreur provoque un `ROLLBACK`. Les mises à jour vérifient le statut ou la version attendue ; une écriture concurrente ne peut pas écraser silencieusement une décision plus récente.

## Exécution des migrations

Ordre requis :
1. schéma Better Auth créé dans `auth` ;
2. `database/neon/migrations/0001_editorial_roles.sql` ;
3. `database/neon/migrations/0002_qcm_editorial.sql`.

Ces migrations sont des fichiers du dépôt seulement. Elles ne sont pas appliquées sur Neon. Les données pédagogiques (domaines, chapitres, objectifs) doivent être chargées par un import contrôlé avant de créer des questions.

## Tests

La CI lance une base PostgreSQL dédiée temporaire, exécute les deux migrations, insère un compte éditeur et un compte candidat, puis vérifie :
- le refus d'un candidat sans modification du signalement ;
- le passage en revue ;
- la correction d'une question avec création d'une nouvelle version ;
- le filtrage et la pagination de la file, ainsi que le refus d'accès candidat ;
- le statut `update-needed` après correction ;
- la conservation des événements d'audit.

## Ce qui reste volontairement non raccordé

- Le service historique basé sur RPC Supabase est conservé pour compatibilité ; il ne doit pas être utilisé dans les nouvelles routes Neon.
- La route `GET /api/admin/question-reports` accepte `status`, `limit` (1–50) et `offset` (0–10000). Elle est réservée aux rôles `editor`, `expert_validator` et `admin` via le contrôle de rôle serveur.
- Les routes `POST /api/admin/question-reports/:reportId/review` et `POST /api/admin/question-reports/:reportId/resolve` chargent le service Neon à la demande et délèguent l'authentification Better Auth ainsi que les opérations transactionnelles.
- Les validations de version sont désormais transactionnelles : source puis pédagogique, puis expert si le domaine SPV l'exige. La publication reste une action distincte réservée à l'administrateur.
- Les événements de validation et de publication sont conservés dans `question_editorial_events`, avec la version, l'acteur, la date et le type d'événement.
- Les handlers du parcours candidat sont raccordés aux dépôts et routes Neon des étapes 9A à 9F ; les RPC Supabase historiques restent conservées uniquement pour compatibilité.
- Les permissions runtime PostgreSQL et la configuration de la connexion Neon dédiée doivent être finalisées avant toute connexion réelle.
- Les migrations Supabase ne doivent jamais être exécutées directement sur Neon.

Cette étape est une première tranche du backend PostgreSQL, pas encore un backend QCM complet ni une mise en production.


### Validation et publication des questions

- `POST /api/admin/questions/:questionId/reviews` accepte uniquement `stage` (`source`, `pedagogical`, `expert`), `decision` (`approved`, `rejected`) et un commentaire facultatif.
- La validation source doit précéder la validation pédagogique. La validation experte est refusée pour les domaines qui ne la requièrent pas et obligatoire avant publication pour les domaines qui l'exigent.
- Les éditeurs peuvent valider les sources et la pédagogie ; les experts-validateurs ne peuvent valider que l'étape experte ; les administrateurs peuvent effectuer toutes les étapes.
- `POST /api/admin/questions/:questionId/publish` est réservé aux administrateurs et recontrôle tous les prérequis dans la transaction.
- Chaque validation et publication ajoute un événement dans `app_private.question_editorial_events`. Une nouvelle version doit suivre son propre cycle de validation.
