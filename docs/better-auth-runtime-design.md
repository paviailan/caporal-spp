# Architecture Better Auth + Neon — étape de conception

Statut : conception vérifiée sur la documentation officielle, sans ajout de dépendance ni connexion à une base distante.

## Décisions

- PostgreSQL Neon est la base applicative.
- Better Auth gère uniquement l'identité, les comptes et les sessions.
- Le schéma PostgreSQL `auth` isole les tables Better Auth du domaine métier.
- Le runtime utilise l'URL Neon poolée ; les opérations de schéma utilisent une connexion directe dédiée.
- Les identifiants Better Auth doivent être des UUID compatibles avec les clés étrangères UUID déjà présentes dans le socle métier.
- Les rôles métier (`candidate`, `editor`, `expert_validator`, `admin`) restent dans des tables privées du domaine applicatif. Ils ne sont jamais acceptés depuis le navigateur ni considérés comme fiables parce qu'ils figurent dans une session.

## Configuration cible à implémenter après installation des dépendances

La documentation Better Auth recommande, pour PostgreSQL avec un schéma non standard, un `PostgresDialect` de Kysely et `schemaName`. Le modèle cible est donc :

```ts
import { betterAuth } from "better-auth";
import { PostgresDialect } from "kysely";
import { Pool } from "pg";

export const auth = betterAuth({
  database: {
    dialect: new PostgresDialect({
      pool: new Pool({ connectionString: validatedEnv.databaseUrl }),
    }),
    type: "postgres",
    schemaName: "auth",
  },
  advanced: {
    database: {
      generateId: "uuid",
    },
  },
  secret: validatedEnv.betterAuthSecret,
  baseURL: validatedEnv.betterAuthUrl,
});
```

Ce fragment est une cible d'architecture, pas du code déjà intégré ou testé. Les versions exactes des paquets et les types de configuration doivent être vérifiés au moment de leur installation. Le pool devra être créé une seule fois côté serveur et fermé proprement dans les tests.

## Connexions et privilèges

| Usage | Connexion | Droits attendus |
|---|---|---|
| Requêtes de l'application | `DATABASE_URL` poolée | DML limité aux schémas/tables nécessaires |
| Génération / application de schéma | `DIRECT_URL` directe | Droits DDL temporaires et explicitement contrôlés |

Le rôle d'exécution de l'application ne doit pas recevoir `CREATE` sur la base ou les schémas. La création du schéma `auth`, des tables et les changements DDL sont réservés au rôle de migration. La séparation effective des rôles et les privilèges PostgreSQL doivent être définis avant toute migration distante.

Le pooler Neon fonctionne en mode transaction : le code ne doit pas dépendre d'un état de session persistant (paramètres de session, tables temporaires persistantes, advisory locks de session). Les tests d'intégration doivent couvrir la création de session, la lecture de session et la révocation via le pooler.

## Route Next.js

La route cible est `src/app/api/auth/[...all]/route.ts`, qui expose uniquement les handlers GET et POST produits par `toNextJsHandler(auth)`. Elle ne doit pas fournir de route administrative ni exposer les secrets.

Le service serveur existant doit continuer à extraire uniquement l'identifiant de session validé. Les autorisations métier sont chargées séparément depuis la base et contrôlées à chaque opération protégée.

## Plan de mise en œuvre contrôlé

1. Installer et verrouiller les dépendances exactes (`better-auth`, `pg`, `kysely` si nécessaire) en régénérant `package-lock.json` avec npm ; ne jamais modifier le manifeste seul.
2. Implémenter la configuration Better Auth et la route Next.js, sans credentials réels dans le dépôt.
3. Ajouter tests unitaires pour la configuration, les cookies, l'identité, les UUID et les erreurs ; ajouter un test d'intégration PostgreSQL temporaire.
4. Générer le SQL Better Auth localement/CI et relire le SQL produit, notamment les types UUID, le schéma `auth`, les index et contraintes.
5. Faire valider les privilèges des rôles runtime/migration.
6. Seulement après accord explicite, appliquer les migrations à une base Neon de développement, jamais à une base de production par défaut.

## Bloqueurs actuels

- Dépendances Better Auth / `pg` non installées ; aucun lockfile ne doit être bricolé à la main.
- Aucun secret Better Auth ni URL de connexion réelle disponible dans le dépôt.
- Aucun test de connexion à Neon, aucune génération SQL réelle, aucune migration distante.
- Les anciennes migrations `supabase/migrations` contiennent des hypothèses Supabase Auth/RPC/RLS. Elles ne doivent pas être exécutées telles quelles sur Neon.
- Les services QCM sont encore adossés à des interfaces RPC Supabase : ils nécessiteront un adaptateur PostgreSQL standard distinct de l'authentification.

## Références officielles consultées

- Better Auth — PostgreSQL et schéma personnalisé : https://better-auth.com/docs/adapters/postgresql
- Better Auth — génération des identifiants et migrations : https://better-auth.com/docs/concepts/database
- Better Auth — route Next.js : https://better-auth.com/docs/integrations/next
- Neon — pooling : https://neon.com/docs/connect/connection-pooling
