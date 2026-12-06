# Contrat API — QCM candidat et administration

Statut : contrat de conception, non connecté à des routes HTTP ni à Supabase.
Objectif : figer les frontières de sécurité avant d'implémenter les handlers Next.js.

## Principes non négociables

- Toute route candidate exige une session authentifiée et vérifie le candidat côté serveur.
- Le parcours demandé doit être celui de la session ; le candidat ne peut pas changer de parcours en modifiant le JSON.
- Le navigateur ne reçoit jamais `correct_option_id`, `is_correct` avant validation, l'explication, les sources éditoriales ou l'objet interne d'émission.
- L'identifiant d'émission est opaque et rattaché à la session/candidat en base. Il ne prouve jamais l'identité à lui seul.
- Les tentatives sont corrigées dans une transaction PostgreSQL. L'émission est consommée une seule fois.
- Une clé d'idempotence générée par le client permet de rejouer une requête réseau sans créer une seconde tentative ; elle est toujours liée au compte authentifié.
- Le rôle admin/éditeur/expert est relu côté serveur depuis `user_roles`, jamais depuis les données de formulaire ou les métadonnées modifiables du profil.
- Les erreurs ne révèlent pas l'existence d'une question ou d'une session appartenant à un autre compte.

## Routes candidates prévues

### `POST /api/practice-sessions`

Crée une session d'entraînement.

Entrée : `trackId` uniquement parmi `external-classic` ou `external-spv`.

Contrôles :
- utilisateur authentifié ;
- parcours actif et autorisé ;
- limite de sessions actives à définir ;
- création en base avec le candidat dérivé de la session Auth.

Réponse : `sessionId`, `trackId`, `status`, `startedAt`.

### `POST /api/practice-sessions/:sessionId/questions/next`

Délivre une question publiée.

Contrôles :
- session appartenant au candidat et encore active ;
- sélection de question limitée au parcours de la session ;
- statut `published` et version courante ;
- respect des règles de répétition et du tirage pédagogique ;
- création atomique d'une émission interne.

Réponse publique : `deliveryId`, `questionId`, `version`, `trackId`, `chapterId`, `prompt`, `options[]`, `difficulty`, `estimatedSeconds`.

Champs explicitement interdits dans la réponse : `correctOptionId`, `explanation`, `sources`, `editorialReviews`, `deliveryToken`, `isCorrect`.

### `POST /api/practice-sessions/:sessionId/answers`

Entrée : `deliveryId`, `selectedOptionId`, `idempotencyKey` et éventuellement `errorCategory`.

Contrôles :
- candidat et session dérivés de l'authentification ;
- émission trouvée dans cette session et non consommée ;
- option appartenant à la version émise ;
- catégorie d'erreur autorisée ;
- clé d'idempotence unique pour le candidat ;
- transaction : insertion de la tentative, correction côté base, consommation de l'émission.

Réponse après validation : `attemptId`, `isCorrect`, `correctOptionId`, `explanation`, `answeredAt`, `questionVersion`.

Un rejeu de la même clé retourne le résultat déjà enregistré si le contenu de la requête est identique. Une réutilisation de la clé avec un contenu différent est refusée.

### `POST /api/question-reports`

Entrée : `deliveryId`, `category`, `description`, `suggestedAnswer?`.

Contrôles :
- émission appartenant au candidat authentifié ;
- catégorie valide ;
- description 1–2000 caractères, réponse suggérée max. 1000 ;
- une alerte maximum par émission ;
- instantané d'énoncé et état initial fixés par PostgreSQL.

La réponse candidate confirme uniquement la création du signalement. Elle ne modifie jamais la réponse officielle.

### `GET /api/progress`

Retourne uniquement les agrégats et l'historique du candidat authentifié. Les tentatives invalidées ou interruptions techniques sont conservées dans l'historique mais exclues des calculs de progression conformément aux règles métier.

### `POST /api/practice-sessions/:sessionId/complete`

Clôture une session appartenant au candidat. Une session clôturée ne reçoit plus de question ni de tentative.

## Routes administration prévues

### `GET /api/admin/question-reports`

Rôle requis : `admin`. Liste paginée, filtres par statut, parcours, catégorie et période. Ne jamais exposer les données personnelles non nécessaires.

### `POST /api/admin/question-reports/:reportId/review`

Rôle requis : `admin`. Transition autorisée : `open` vers `in_review`. Écriture auditée.

### `POST /api/admin/question-reports/:reportId/resolve`

Rôle requis : `admin`. Décisions possibles : `confirmed_no_change`, `corrected`, `suspended`, `rejected`, `duplicate`. Commentaire obligatoire. Une correction crée une nouvelle version ; elle ne réécrit jamais l'historique. Une nouvelle version reste non publiée jusqu'à la validation éditoriale requise.

## Codes d'erreur HTTP

- `400` : entrée mal formée ou règle métier non satisfaite.
- `401` : session absente ou expirée.
- `403` : utilisateur authentifié sans permission.
- `404` : ressource absente ou ne relevant pas du candidat.
- `409` : émission consommée, conflit d'idempotence, session clôturée ou état concurrent obsolète.
- `429` : limite de fréquence atteinte.
- `500` : erreur interne avec identifiant de corrélation, sans détail SQL exposé.

## Matrice de tests avant activation

- Non connecté : toutes les routes candidates refusées.
- Candidat A demandant une session de B : refus sans fuite d'information.
- Session classique et question SPV : impossible.
- Question brouillon/suspendue/archivée : jamais délivrée.
- Réponse envoyée sans émission ou avec une émission d'une autre session : refus.
- Double envoi simultané d'une même émission : une seule tentative.
- Même clé d'idempotence et même payload : résultat stable, aucune duplication.
- Même clé avec payload différent : conflit.
- Réponse suggérée dans un signalement : ne modifie jamais le corrigé.
- Candidat appelant les routes admin : refus.
- Éditeur ou expert appelant les routes admin réservées à l'admin : refus.
- Admin corrigeant une question : nouvelle version, historique conservé, statut `update_needed`.
- Réponses JSON vérifiées automatiquement pour absence de clé privée ou de données éditoriales avant correction.
- Limitation de débit sur les créations de session, délivrances, tentatives et signalements.

## Pré-requis techniques à l'implémentation

- Projet Supabase Caporal SPP dédié, créé avec autorisation explicite.
- Supabase Auth configuré et client serveur utilisant les cookies sécurisés.
- Secrets exclusivement côté serveur ; aucune clé `service_role` dans le navigateur.
- Service de transaction PostgreSQL pour délivrance/correction et contrôle d'idempotence.
- Zod ou validation équivalente des entrées et sorties.
- Tests d'intégration PostgreSQL + tests Playwright des parcours candidat et admin.
- Politique de conservation, export et suppression RGPD définie avant ouverture publique.
