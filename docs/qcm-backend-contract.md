# Contrat backend — parcours QCM candidat et signalements

Version : 0.1  
Statut : contrats métier, validateurs et handlers applicatifs QCM/candidat testés avec dépôts en mémoire ; aucune route Next.js ni persistance PostgreSQL réelle n'est connectée.

Ce document prépare la future persistance du parcours QCM. Il ne crée ni projet Supabase, ni table distante, ni secret. Les noms de tables et routes ci-dessous sont des contrats proposés à valider avant migration.

## 1. Invariants non négociables

1. Le navigateur ne reçoit jamais la bonne réponse, l'explication, les sources privées ou les validations éditoriales avant l'enregistrement de sa réponse.
2. Le navigateur n'envoie jamais un booléen `correct`, un rôle, un identifiant de candidat faisant autorité ou un objet d'émission serveur.
3. Une réponse est évaluée sur la version exacte délivrée au candidat, même si une nouvelle version est publiée entre-temps.
4. Une émission appartient à une session, et une session appartient à un candidat authentifié.
5. Une émission ne peut être corrigée qu'une fois. Une nouvelle présentation de la même question crée une nouvelle émission.
6. Un signalement candidat crée un dossier ; il ne modifie jamais la question, sa réponse officielle, son statut ou ses validations.
7. Seul un rôle éditorial autorisé, vérifié côté serveur, peut examiner et résoudre un signalement.
8. Une correction éditoriale crée une nouvelle version. Les anciennes versions et tentatives sont conservées.
9. Une question suspendue ou archivée n'est plus délivrée dans les nouvelles sessions.
10. Les décisions et corrections sont atomiques, journalisées et idempotentes.

## 2. Modèle relationnel proposé

Les clés primaires techniques peuvent être des UUID. Les identifiants métier actuels du catalogue sont conservés comme références stables.

### Identité et autorisations

- `profiles` : profil rattaché à `auth.users.id`.
- `user_roles` : attribution de rôles contrôlée par le serveur : `candidate`, `editor`, `expert_validator`, `admin`.
- Un utilisateur peut cumuler plusieurs rôles. Le rôle ne vient jamais d'un formulaire ou d'un jeton métier fourni par le navigateur.
- La création ou la modification des rôles est réservée à un processus d'administration de confiance.

### Banque éditoriale

- `questions` : identité stable, parcours, domaine, chapitre, objectif, statut éditorial, numéro de version courante.
- `question_versions` : énoncé, explication, difficulté, durée estimée et réponse correcte d'une version immuable.
- `question_options` : quatre propositions liées à une version précise.
- `question_sources` : sources, dates de vérification et notes de licence liées à une version.
- `editorial_reviews` : validation de source, validation pédagogique et, si nécessaire, validation experte liées à une version.
- Une contrainte composite garantit que la réponse correcte appartient aux quatre propositions de la même version.
- La publication est refusée tant que les validations requises par le domaine ne sont pas approuvées pour la version courante.

### Entraînement candidat

- `practice_sessions` : candidat, parcours, état, dates de début et de fin.
- `issued_questions` : session, candidat, question, version exacte, date d'émission et identifiant opaque de livraison.
- `practice_attempts` : session, émission, candidat, version, proposition choisie, résultat calculé côté serveur, date, catégorie d'erreur facultative, indicateurs d'invalidation et d'interruption technique.
- Une contrainte unique sur l'identifiant d'émission dans `practice_attempts` empêche de répondre deux fois à la même émission.
- Une contrainte unique sur la clé d'idempotence par candidat empêche les doubles enregistrements dus à un double clic ou à une reprise réseau.
- Les tentatives référencent explicitement `question_id` et `question_version`. Elles ne sont jamais recalculées silencieusement à partir de la version courante.

### Signalements

- `question_reports` : question et version signalées, copie de l'énoncé, candidat auteur, catégorie, description, réponse suggérée facultative, état, décision, commentaire administrateur, dates et auteur de la résolution.
- Le serveur fixe lui-même l'auteur, la version et la copie de l'énoncé à partir de la session authentifiée et de la question réellement délivrée.
- La réponse suggérée reste un texte libre informatif ; elle ne devient jamais une réponse officielle.
- Une résolution « corrigée » référence la nouvelle version créée. Elle remet la question en `update-needed` jusqu'aux nouvelles validations.
- `question_report_events` ou un journal d'audit équivalent conserve chaque transition et son auteur.

## 3. Contrat des routes serveur

Les opérations candidat QCM sont maintenant orchestrées par `src/planning/qcm-api-handlers.ts` : création de session, délivrance d'une question, soumission d'une réponse et signalement. Les validateurs stricts sont dans `qcm-api-contract.ts`. Les détails de l'interface dépôt et des garanties transactionnelles attendues sont décrits dans `docs/qcm-api-handlers.md`. Les routes HTTP et l'adaptateur PostgreSQL restent à réaliser.

Toutes les routes exigent une session Supabase Auth valide. Les identifiants utilisateur et rôles sont dérivés de cette session et des tables d'autorisation, jamais du corps de requête.

### Démarrer une session

`POST /api/practice/sessions`

Entrée :
- `track` : `external-classic` ou `external-spv`.

Le serveur vérifie l'éligibilité du parcours, crée la session pour `auth.uid()`, puis renvoie son identifiant et son état. Un candidat ne peut ni créer une session au nom d'un autre utilisateur, ni changer de parcours en cours de session.

### Obtenir une question

`POST /api/practice/sessions/:sessionId/next`

Le serveur :
1. vérifie que la session appartient à l'utilisateur authentifié et est active ;
2. sélectionne une question publiée du même parcours, en respectant les règles de sélection et d'anti-répétition ;
3. crée une émission persistée pour la version courante ;
4. renvoie uniquement l'énoncé, les quatre choix, le chapitre, la difficulté, la durée estimée et un identifiant opaque de livraison.

L'identifiant opaque sert uniquement à retrouver l'émission côté serveur. Il ne contient ni réponse, ni rôle, ni preuve d'autorisation. Le record complet d'émission n'est jamais envoyé au navigateur.

### Soumettre une réponse

`POST /api/practice/sessions/:sessionId/answers`

Entrée :
- `deliveryId` : identifiant opaque de l'émission ;
- `selectedOptionId` : choix du candidat ;
- `idempotencyKey` : identifiant aléatoire unique de cette soumission ;
- `errorCategory` : facultatif, uniquement après une réponse incorrecte.

Le serveur :
1. authentifie le candidat et verrouille/vérifie la session ;
2. retrouve l'émission en base et vérifie son propriétaire, sa session, sa question et sa version ;
3. vérifie que le choix appartient à cette version ;
4. charge la réponse correcte depuis la base privée ;
5. calcule lui-même le résultat ;
6. enregistre la tentative avec contraintes d'unicité ;
7. renvoie la correction et l'explication après l'enregistrement réussi.

En cas de répétition de la même clé d'idempotence, le serveur renvoie le résultat déjà enregistré sans créer de seconde tentative. Une émission déjà consommée ne peut pas produire une autre réponse avec une nouvelle clé.

### Créer un signalement

`POST /api/questions/:questionId/reports`

Entrée :
- catégorie ;
- description (1 à 2 000 caractères) ;
- réponse suggérée facultative (1 à 1 000 caractères).

Le serveur vérifie que la question a été délivrée à ce candidat, prend la version et l'énoncé depuis l'émission, fixe l'auteur depuis la session Auth et crée un signalement `open`. Il ignore toute tentative du navigateur de fournir `reporterId`, `questionVersion`, `questionPromptSnapshot`, `status`, `decision` ou des champs de validation.

Le candidat peut consulter ses propres signalements et leur état, mais ne peut pas les modifier après envoi.

### Examiner et résoudre un signalement

- `GET /api/admin/question-reports`
- `POST /api/admin/question-reports/:reportId/review`
- `POST /api/admin/question-reports/:reportId/resolve`

Chaque route exige un rôle `admin` ou un rôle éditorial explicitement autorisé pour l'action, vérifié côté serveur. Le serveur vérifie à nouveau la version signalée et l'état du dossier avant toute résolution.

Une correction :
1. crée une nouvelle version complète ;
2. conserve toutes les anciennes versions ;
3. met à jour la version courante et le statut `update-needed` dans une transaction ;
4. invalide les anciennes validations éditoriales pour la nouvelle version ;
5. exige les validations requises avant toute nouvelle publication ;
6. clôt le signalement avec la décision, le commentaire, l'auteur et la date.

## 4. Règles RLS à appliquer

RLS doit être activé sur toutes les tables contenant des données candidates ou éditoriales.

| Ressource | Candidat | Éditeur / expert | Administrateur |
|---|---|---|---|
| Profil | Lire/modifier les champs autorisés de son profil | Selon besoin | Selon besoin |
| Sessions | Lire ses sessions | Pas d'accès par défaut | Accès d'assistance strictement journalisé |
| Tentatives | Lire ses tentatives | Pas d'accès par défaut | Accès d'assistance strictement journalisé |
| Émissions | Aucun accès direct | Aucun accès direct | Aucun accès direct |
| Réponse correcte et explication privée | Aucun accès direct avant réponse | Accès selon rôle éditorial | Accès |
| Signalements | Créer via route contrôlée et lire les siens | Examiner selon rôle | Examiner et résoudre |
| Rôles | Aucun accès en écriture | Aucun accès en écriture | Gestion via procédure de confiance |
| Journal d'audit | Aucun accès en écriture | Lecture limitée si nécessaire | Lecture |

Principes complémentaires :
- Aucun accès public direct aux tables `question_versions`, `question_options`, `question_sources` et `editorial_reviews` si cela permettrait d'extraire les réponses ou contenus non publiés.
- Les questions candidates passent par une projection serveur qui retire explicitement la réponse, l'explication et les données éditoriales.
- Aucune politique RLS ne doit faire confiance à un rôle transmis dans un header ou dans le JSON du navigateur.
- Les routes utilisent la clé publique avec le contexte utilisateur lorsque possible. La clé `service_role`, si nécessaire pour une opération transactionnelle privilégiée, reste exclusivement côté serveur et n'est jamais exposée au client.
- Les accès administratifs sont vérifiés côté serveur même si l'interface masque les boutons.
- Les signalements, corrections et décisions sont auditables.

## 5. Transactions, concurrence et abus

- Émission : création de l'émission et réservation de la question dans une transaction.
- Réponse : contrôle de l'émission, insertion de la tentative et consommation de l'émission dans une transaction.
- Correction éditoriale : nouvelle version, changement de version courante, invalidation des validations et résolution du signalement dans une transaction.
- Utiliser des contraintes SQL comme dernier rempart, pas uniquement des vérifications TypeScript.
- Ajouter limitation de fréquence par compte et par adresse réseau pour les routes de session, d'émission, de réponse et de signalement.
- Limiter la taille des corps JSON, normaliser les textes et éviter de journaliser les réponses ou données personnelles inutiles.
- Ne pas renvoyer les détails internes de base de données dans les erreurs publiques.
- Prévoir une politique de conservation et de suppression conforme au RGPD, avec séparation des journaux de sécurité et des données pédagogiques.

## 6. Tests d'acceptation avant connexion réelle

### Diffusion et correction
- Une réponse correcte, une explication, une source ou une validation ne figurent jamais dans la réponse HTTP de diffusion.
- Un candidat ne peut pas demander une question d'un autre parcours.
- Un candidat ne peut pas utiliser une émission d'une autre session ou d'un autre compte.
- Une réponse sur une version ancienne est corrigée avec cette version exacte.
- Une émission consommée ne peut pas être réutilisée.
- Deux requêtes concurrentes avec la même clé d'idempotence ne créent qu'une tentative.
- Deux requêtes concurrentes sur la même émission ne créent qu'une tentative.
- Une réponse suspendue ou archivée n'est pas délivrée ; une émission antérieure est traitée selon la règle explicite de suspension décidée par le produit.

### Signalements et édition
- Un candidat ne peut pas fixer son propre identifiant d'auteur, sa version, son statut ou sa décision.
- Un candidat ne peut pas modifier la réponse officielle par un signalement.
- Un candidat ne peut pas lire les signalements d'un autre candidat.
- Un candidat ne peut pas appeler les routes d'administration.
- Un éditeur sans permission de résolution ne peut pas publier ou suspendre une question.
- Une correction crée une nouvelle version et conserve les tentatives historiques.
- Une nouvelle version ne redevient jamais publiée sans toutes les validations nécessaires.
- Une résolution concurrente ou répétée est rejetée proprement.

### Contrôle technique
- Tests unitaires des fonctions métier existantes.
- Tests d'intégration PostgreSQL des contraintes et transactions.
- Tests RLS avec au moins deux candidats et les différents rôles éditoriaux.
- Tests API négatifs (identifiants falsifiés, accès croisés, champs interdits, payloads malformés).
- Tests E2E navigateur sur le parcours candidat et la file de signalements admin.
- Vérification qu'aucune donnée sensible ne se retrouve dans le HTML initial, les bundles client, les logs ou les réponses API.

## 7. Ordre d'implémentation recommandé

1. Valider le schéma et les rôles avec les besoins produit.
2. Écrire les migrations SQL et les tests PostgreSQL/RLS, sans les déployer.
3. Implémenter les services serveur et leurs schémas de validation. Les validateurs stricts du profil et des préparations candidat sont désormais présents dans `candidate-api-contract.ts`.
4. Implémenter les routes de diffusion, réponse et signalement.
5. Brancher l'interface candidat sur ces routes.
6. Brancher la file de signalements et les actions éditoriales admin.
7. Ajouter les tests E2E et les contrôles de fuite de données.
8. Connecter une base Caporal SPP dédiée uniquement après validation explicite du propriétaire du projet.

**État actuel au 6 décembre 2026 :**
- Les fonctions métier TypeScript de diffusion/correction et de signalement sont présentes et couvertes par des tests unitaires.
- Les handlers QCM candidat sont présents : session, émission sans fuite de réponse, correction serveur sur version émise, clé d'idempotence, consommation unique et signalement basé sur l'émission. Un signalement conserve le numéro et l'énoncé de la version effectivement délivrée, même si la question est ensuite mise à jour ou suspendue.
- Un schéma PostgreSQL QCM est désormais présent dans `supabase/migrations/` (14 migrations), dont six RPC `SECURITY DEFINER` strictement réservées à `service_role` : quatre pour le parcours candidat QCM, deux pour la revue/résolution éditoriale des signalements.
- Les quatorze migrations ont été appliquées avec succès sur PostgreSQL 16 jetable dans GitHub Actions.
- Le test de fumée SQL a réussi : séparation classique/SPV, validation experte SPV, publication, versionnage, retrait automatique à la création d'une nouvelle version, correction calculée par la base, horodatage serveur, émission à usage unique, instantané du signalement, RPC serveur réservées à `service_role`, correction idempotente, usage unique, événements d'audit, isolation RLS entre deux candidats et refus d'accès candidat aux tables éditoriales/privées.
- La CI complète n°317 a réussi sur le commit incluant les handlers QCM candidat : audit dépendances (0 vulnérabilité), TypeScript, 329 tests unitaires sur 27 fichiers, build de production et job PostgreSQL avec les 14 migrations et les tests RLS/RPC candidat et éditoriaux renforcés.
- Aucun projet Supabase distant n'a été créé ou modifié.

**Non implémenté à ce stade :** adaptateur de persistance applicatif pour les handlers QCM/candidat, routes Next.js, authentification Supabase Auth connectée, transactions PostgreSQL via API, interface QCM connectée et tests E2E. Les handlers utilisent un authenticator et des dépôts injectés testés en mémoire ; ils ne sont pas une API déployable. Les contrats de requêtes candidat rejettent les champs inconnus et les champs réservés au serveur ; les validateurs sont couverts par des tests de payloads malformés, de parcours, de dates, de disponibilités, de versions et de champs interdits. Les handlers applicatifs candidat authentifient avant validation, injectent les IDs/horodatages côté serveur, appellent les services métier et renvoient des erreurs HTTP structurées sans détails internes. Ils restent des fonctions indépendantes de Next.js, avec authenticator et dépôts injectés, sans adaptateur Auth ni persistance PostgreSQL réelle. Une politique TypeScript d'autorisation éditoriale et un service transactionnel de traitement des signalements sont présents et testés : l'identité authentifiée détermine les rôles chargés côté serveur, les décisions sont limitées selon la matrice, les mises à jour sont conditionnelles et les événements sont journalisés. Ils restent des contrats métier : aucun dépôt PostgreSQL réel ni route HTTP n'est connecté. Les RPC transactionnelles candidat et éditoriales constituent désormais une frontière SQL serveur testée sur PostgreSQL jetable : revue du signalement, correction par nouvelle version et suspension réservée à l'administrateur. Elles ne sont pas encore raccordées à un adaptateur TypeScript/Supabase Auth ni à des routes HTTP. Les migrations restent un socle, pas encore un backend déployable. Les tests de concurrence simultanée et les tests de tous les rôles restent à compléter. La CI n°317 confirme 329 tests unitaires réussis sur 27 fichiers, le typage, l'audit des dépendances, le build et les migrations PostgreSQL/RLS sur base jetable.
