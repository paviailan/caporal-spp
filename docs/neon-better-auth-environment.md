# Environnement Neon et Better Auth

Statut : étape préparatoire — validation des variables uniquement. Aucune connexion réseau ni migration distante.

## Variables serveur

| Variable | Usage | Exposition |
|---|---|---|
| `DATABASE_URL` | Endpoint Neon poolé pour les requêtes applicatives | Serveur uniquement |
| `DIRECT_URL` | Endpoint Neon direct réservé aux opérations de schéma | CI/migration uniquement |
| `BETTER_AUTH_SECRET` | Signature/chiffrement des données de session Better Auth | Serveur uniquement |
| `BETTER_AUTH_URL` | URL canonique de l'application | Serveur |
| `NODE_ENV` | Détection du contexte production | Serveur |

Aucune de ces variables ne doit porter le préfixe `NEXT_PUBLIC_`. Ne jamais copier les URL contenant les mots de passe dans le dépôt, les logs, les captures d'écran ou les messages.

## Séparation des connexions

- `DATABASE_URL` doit utiliser l'endpoint Neon poolé (hostname contenant `-pooler.`) pour le trafic applicatif.
- `DIRECT_URL` doit utiliser l'endpoint direct (sans `-pooler.`) pour les migrations et outils de schéma.
- Les deux URL doivent être PostgreSQL, cibler un endpoint Neon et exiger TLS via `sslmode=require`.

Ne pas utiliser l'endpoint direct pour les requêtes par invocation serverless. Neon utilise PgBouncer en mode transaction sur l'endpoint poolé ; il faut éviter de dépendre d'un état de session PostgreSQL persistant sur cette connexion.

## Better Auth

- `BETTER_AUTH_SECRET` doit contenir au moins 32 caractères aléatoires ; générer une valeur cryptographiquement sûre et la conserver dans un gestionnaire de secrets.
- `BETTER_AUTH_URL` doit être une URL absolue.
- En production, HTTPS est obligatoire. HTTP est accepté uniquement sur localhost/127.0.0.1 pour le développement local.

## Code de validation

`src/auth/environment.ts` valide ces règles sans afficher les valeurs sensibles. Les résultats sont immuables.

Ce module ne crée pas encore de pool PostgreSQL et ne configure pas encore Better Auth. Il prépare un contrôle fail-closed avant l'ajout du driver et de la configuration réelle.

## Références officielles

- Better Auth PostgreSQL : https://better-auth.com/docs/adapters/postgresql
- Better Auth identifiants : https://better-auth.com/docs/concepts/database
- Neon connection pooling : https://neon.com/docs/connect/connection-pooling
