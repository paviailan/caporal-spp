# Better Auth — configuration serveur

Statut : configuration logicielle présente, base Neon non connectée.

## Variables nécessaires au runtime

- `DATABASE_URL` : endpoint Neon poolé (`-pooler.`) avec `sslmode=require`.
- `BETTER_AUTH_SECRET` : secret aléatoire d'au moins 32 caractères, conservé dans les variables serveur.
- `BETTER_AUTH_URL` : URL canonique absolue ; HTTPS hors localhost et HTTPS obligatoire en production.

Le runtime ne lit volontairement pas `DIRECT_URL`. Cette variable est réservée à un futur outil de génération/application du schéma et ne doit pas être configurée dans les environnements de l'application si elle n'y est pas nécessaire.

## Configuration intégrée

- Fichier : `src/auth/auth.ts`.
- Adaptateur : Kysely `PostgresDialect` avec `pg.Pool`.
- Schéma Better Auth : `auth`.
- Identifiants : UUID.
- Méthode initiale : email / mot de passe.
- Route Next.js : `/api/auth/[...all]`, GET et POST, runtime Node.js.
- Provider d'identité serveur : `src/auth/server-auth-provider.ts`.

Le pool applicatif est créé de façon paresseuse par `pg` et réutilisé pendant le développement. Il cible l'endpoint poolé Neon. Les opérations DDL doivent passer par une connexion directe distincte.

## Sécurité et limites

- Ne jamais préfixer les secrets par `NEXT_PUBLIC_`.
- Ne jamais transmettre de rôle métier depuis le navigateur.
- Les rôles `candidate`, `editor`, `expert_validator` et `admin` restent à charger côté serveur depuis les tables métier.
- Le schéma Better Auth n'a pas encore été généré ni appliqué.
- Les endpoints de connexion ne fonctionneront pas avant la création du schéma et la configuration des variables réelles.
- Aucun test de connexion à Neon n'a été exécuté.
- Les services QCM restent à migrer depuis les RPC Supabase vers un accès PostgreSQL standard ; cette étape d'authentification ne les migre pas.

## Vérifications préalables au premier test réel

1. Créer/configurer un Neon de développement isolé.
2. Ajouter les variables runtime dans un environnement privé ; ne jamais les coller dans le dépôt ou le chat.
3. Générer le SQL Better Auth et examiner les types UUID, le schéma `auth`, les index et contraintes.
4. Appliquer le SQL uniquement à la base de développement après revue.
5. Tester inscription, connexion, lecture de session, expiration et déconnexion avec des comptes fictifs.
6. Tester que les rôles métier sont chargés indépendamment et qu'un utilisateur ne peut pas s'attribuer un rôle privilégié.

Aucune de ces opérations distantes n'est autorisée ou effectuée par ce commit.
