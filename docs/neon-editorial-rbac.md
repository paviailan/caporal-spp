# Rôles éditoriaux PostgreSQL — Neon / Better Auth

Statut : migration et adaptateur de lecture préparés dans le dépôt ; aucun SQL n'a été exécuté sur Neon.

## Modèle de confiance

- Better Auth authentifie le compte et fournit l'UUID depuis une session vérifiée côté serveur.
- Les rôles métier résident dans `app_private.user_roles`, hors du schéma public.
- Le navigateur, le profil utilisateur, les champs `user_metadata` et les corps HTTP ne peuvent jamais attribuer un rôle.
- À la création d'un compte Better Auth, un trigger SQL attribue uniquement le rôle `candidate`. Les comptes déjà existants reçoivent le même rôle lors du backfill.
- Les rôles privilégiés `editor`, `expert_validator` et `admin` ne sont jamais auto-attribués. Leur attribution/révocation doit être faite par une procédure d'administration de confiance, à définir séparément.
- Les affectations sont historisées : une révocation renseigne `revoked_at` et `revoked_by`; une nouvelle affectation peut ensuite être créée.

## Migration

Fichier : `database/neon/migrations/0001_editorial_roles.sql`.

Pré-requis : le schéma Better Auth `auth` et la table `auth."user"` doivent déjà exister. Appliquer les migrations Better Auth avant celle-ci. Le script :
- crée le schéma privé et la table des rôles ;
- impose une clé étrangère vers l'utilisateur Better Auth ;
- empêche les doublons d'affectations actives ;
- ajoute un rôle candidat minimal aux nouveaux comptes et aux comptes existants ;
- révoque les privilèges du rôle PostgreSQL `PUBLIC`.

Le script est uniquement versionné. Il n'a pas été appliqué à une base distante ni locale.

## Adaptateur TypeScript

`createPostgresEditorialAuthorizationRepository` lit les rôles actifs avec un paramètre SQL, valide l'UUID reçu et échoue fermé si PostgreSQL renvoie une erreur.

Il accepte un objet compatible avec `pg.Pool` ou `pg.PoolClient`. Pour une action éditoriale transactionnelle, fournir le même `PoolClient` que celui utilisé pour lire/modifier le signalement, la question et écrire l'événement d'audit. Cela évite de vérifier un rôle sur une connexion puis d'effectuer l'action sur une autre transaction.

L'adaptateur est volontairement en lecture seule : aucune méthode de promotion ou de révocation n'est exposée à l'application candidate.

## Permissions PostgreSQL à configurer

Le compte runtime de l'application doit recevoir uniquement les droits nécessaires à ses requêtes. Le rôle de migration/provisionnement doit être séparé du rôle runtime. Après création du rôle PostgreSQL runtime dédié, accorder explicitement à celui-ci `USAGE` sur `app_private` et `SELECT` sur `app_private.user_roles`. Ne pas accorder `INSERT`, `UPDATE`, `DELETE` ou `TRUNCATE` au runtime.

Les noms de rôles PostgreSQL sont propres à chaque projet Neon et ne sont donc pas codés dans cette migration.

## Limites restantes

- Le dépôt transactionnel de signalements n'est pas encore implémenté sur PostgreSQL standard.
- Le service QCM éditorial historique appelle toujours les RPC Supabase et n'est pas encore branché sur ce lecteur.
- La migration QCM Supabase ne doit pas être exécutée telle quelle sur Neon.
- L'attribution des rôles privilégiés nécessite un processus d'administration contrôlé et audité.
- Les tests unitaires du lecteur utilisent un client PostgreSQL simulé. La CI exécute aussi la migration sur PostgreSQL 16 jetable avec une table `auth."user"` minimale : elle vérifie le trigger, le backfill, les rôles actifs, la révocation historisée et les contraintes. Ce test ne remplace pas encore un test combinant le schéma Better Auth généré et cette migration dans le même scénario.
