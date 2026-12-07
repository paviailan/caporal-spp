# Adaptateur Better Auth côté serveur

Statut : étape 2 — adaptateur de session et raccordement des services QCM.
Aucune instance Better Auth n'est encore configurée et aucune connexion Neon n'est réalisée.

## Adaptateur

`src/auth/better-auth-provider.ts` implémente `ServerAuthProvider` en utilisant l'API serveur `betterAuth.api.getSession({ headers })`.

L'adaptateur :
- récupère les en-têtes de la requête courante via `next/headers` ;
- demande à Better Auth de valider la session côté serveur ;
- retourne uniquement `session.user.id` ;
- retourne `null` lorsqu'aucune session active n'existe ;
- échoue explicitement si Better Auth renvoie une structure de session invalide ou si son API échoue.

Le contrat partagé `createServerAuthContext` valide ensuite que l'identifiant est un UUID. Une session valide avec un identifiant non conforme ne peut donc pas accéder aux services métier.

## Raccordement métier

Les services candidat et éditorial utilisent maintenant `createServerAuthContext` au lieu de valider chacun l'identité de façon indépendante.

L'identité est utilisée comme chaîne UUID par les fonctions RPC existantes. Les rôles métier restent séparés et doivent continuer à être vérifiés par les fonctions SQL / dépôts d'autorisation.

## Limites actuelles

- La dépendance `better-auth` n'est pas encore installée.
- Aucun fichier de configuration `betterAuth({...})` n'est créé.
- Aucune route `/api/auth/[...all]` n'est créée.
- Les tables Better Auth ne sont pas générées.
- Le client RPC porte encore le nom et le contrat Supabase ; il n'est pas remplacé par un adaptateur PostgreSQL Neon.
- L'adaptateur est testé avec une API Better Auth simulée ; il ne constitue pas encore un test d'intégration contre une vraie session.
- Aucun secret, URL Neon ou migration distante n'est ajouté ou exécuté.

## Étapes obligatoires avant une connexion réelle

1. Installer une version Better Auth explicitement verrouillée dans le lockfile.
2. Configurer l'adaptateur PostgreSQL et l'identifiant utilisateur UUID.
3. Générer puis inspecter le SQL Better Auth avant application.
4. Ajouter la route Next.js Better Auth et tester inscription, connexion, renouvellement, expiration et déconnexion.
5. Implémenter le client PostgreSQL serveur et remplacer les RPC Supabase.
6. Revoir les fonctions SQL privilégiées et les droits des rôles PostgreSQL.
7. Exécuter les tests d'intégration sur une base Neon de développement uniquement, après validation séparée.

## Sécurité

La session doit être validée par Better Auth à chaque opération protégée. L'identité ne doit jamais provenir du corps HTTP, d'un paramètre, d'un profil client ou d'une métadonnée modifiable. Aucun rôle métier n'est accepté depuis Better Auth ou le navigateur : les permissions sont lues dans le stockage métier côté serveur.
