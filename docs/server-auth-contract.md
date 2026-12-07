# Contrat d'identité serveur indépendant du fournisseur

Statut : étape 1 de la migration Neon / Better Auth — contrat uniquement.
Aucune intégration Better Auth, aucune connexion Neon et aucune migration SQL distante n'est réalisée par cette étape.

## Objectif

Définir une frontière d'identité stable entre le fournisseur d'authentification et les services métier de Caporal SPP. Le contrat doit permettre de remplacer Supabase Auth par Better Auth sans propager les détails du fournisseur dans les modules QCM, candidat ou éditoriaux.

## Contrat applicatif

Le module `src/planning/server-auth.ts` définit :

- `ServerAuthProvider` : interface minimale d'un fournisseur d'authentification côté serveur ;
- `AuthenticatedUserId` : identifiant applicatif UUID ;
- `ServerAuthContext` : contexte immuable contenant uniquement l'identité authentifiée ;
- `createServerAuthContext` : création du contexte après lecture du fournisseur ;
- `AuthenticationContractError` : erreur de fermeture en cas d'identité invalide.

Le fournisseur doit retourner `null` lorsqu'aucune session valide n'existe. Il doit valider la session côté serveur et ne jamais prendre l'identité depuis le corps HTTP, les paramètres d'URL, un profil client ou des claims non vérifiés.

## Séparation identité / autorisations

L'authentification ne confère aucun rôle métier.

Les rôles `candidate`, `editor`, `expert_validator` et `admin` restent dans le stockage métier privé `user_roles`. Ils sont chargés côté serveur au moment de chaque opération protégée via le dépôt d'autorisations. Aucun rôle n'est accepté depuis les données de session exposées au client, le corps de requête ou les métadonnées utilisateur modifiables.

## Contrat d'identifiant

Les identifiants utilisateurs applicatifs sont des UUID afin de préserver la cohérence avec les clés étrangères PostgreSQL existantes et les validations QCM. Le contrat normalise la casse en minuscules.

Le choix d'un identifiant UUID dans Better Auth devra être explicitement configuré et vérifié dans le schéma généré avant toute migration.

## Responsabilités prévues de l'adaptateur Better Auth

Lors de l'étape d'intégration, l'adaptateur Better Auth devra :

1. Lire la session avec l'API serveur Better Auth à partir des en-têtes/cookies de la requête.
2. Refuser les sessions absentes, expirées ou révoquées.
3. Retourner uniquement l'ID UUID de l'utilisateur authentifié.
4. Ne jamais exposer les secrets Better Auth ou PostgreSQL au navigateur.
5. Ne pas charger ni décider les rôles métier.

Le contrat actuel ne réalise pas ces opérations ; il définit uniquement l'interface et les invariants attendus.

## Accès PostgreSQL et privilèges

Le contrat d'identité n'autorise pas directement l'accès à la base. Les prochaines étapes devront définir des rôles PostgreSQL distincts pour migrations, authentification et opérations applicatives, puis limiter les droits des fonctions SQL.

Les RPC privilégiées ne devront jamais faire confiance à un identifiant d'acteur fourni directement par le navigateur. L'identifiant devra provenir du contexte serveur créé à partir de la session validée.

## Hors périmètre de cette étape

- Installation de Better Auth ;
- création des tables `auth.user`, `auth.session`, `auth.account` ou `auth.verification` ;
- connexion à Neon ou ajout de variables d'environnement ;
- adaptation des migrations Supabase ;
- création de routes Next.js ;
- modification des services QCM ou éditoriaux ;
- modification des politiques RLS ou des privilèges SQL ;
- déploiement.

## Tests attendus

- Acceptation d'un UUID valide ;
- rejet des valeurs vides, mal formées ou non UUID ;
- retour `null` si aucune session n'existe ;
- création d'un contexte immuable ;
- échec fermé si le fournisseur renvoie une identité invalide ;
- absence de rôle dans le contrat d'authentification.

Les tests du module ne prouvent pas encore l'authenticité d'une session Better Auth. Cette preuve sera couverte par les tests d'intégration de l'adaptateur à l'étape 2.
