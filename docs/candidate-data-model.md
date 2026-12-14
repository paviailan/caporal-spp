# Données du candidat — modèle et règles d'intégrité

Version de conception : 0.1  
Statut : modèle métier et contrat de persistance, sans migration ni base connectée.

## 1. Séparer le compte et les préparations

Un compte candidat est indépendant de son parcours de concours. Un candidat peut conserver plusieurs préparations historiques, mais une seule préparation peut être active à la fois.

- Le profil contient uniquement l'identité applicative minimale : identifiant du profil, identifiant Auth, nom d'affichage, dates et version.
- Une préparation représente un objectif distinct : voie classique ou SPV, date cible éventuelle, disponibilités hebdomadaires, volume de travail cible, activation facultative de la préparation physique et état.
- La voie d'une préparation est immuable. Pour changer de voie, l'ancienne préparation est archivée et une nouvelle est créée. Les tentatives et programmes historiques restent rattachés à l'ancienne préparation et à sa voie.
- Les états sont `active`, `paused`, `archived`. Une préparation archivée est terminale.
- Chaque mise à jour métier utilise un numéro de version attendu pour empêcher les écrasements concurrents.

## 2. Couche métier ajoutée

`src/planning/candidate-account.ts` fournit des fonctions pures :
- `createCandidateProfile` ;
- `updateCandidateDisplayName` ;
- `createCandidatePreparation` ;
- `updateCandidatePreparation` ;
- `changeCandidatePreparationStatus`.

Les validations couvrent les identifiants, dates calendaires, horodatages ISO canoniques, parcours, disponibilités (jours uniques, 20 à 600 minutes par jour), volume cible ne dépassant pas la disponibilité déclarée, champs modifiables et versions attendues.

Le module ne fait aucun accès réseau et ne constitue pas à lui seul un contrôle d'autorisation. Le serveur établit l'identité depuis la session Better Auth. Le repository Neon verrouille la ligne `auth.user` du candidat et filtre les opérations par cet identifiant serveur ; aucun `candidateId` fourni par le navigateur n'est accepté.

## 3. Modèle relationnel cible

### `candidate_profiles`
- `id uuid primary key references auth.users(id)` ;
- `display_name text not null` ;
- `version integer not null default 1` ;
- `created_at timestamptz not null` ;
- `updated_at timestamptz not null`.

L'identifiant de profil doit être l'identifiant Auth. Aucun rôle administrateur ne doit être déduit du nom d'affichage ou de `user_metadata`.

### `candidate_preparations`
- `id uuid primary key` ;
- `candidate_id uuid not null references candidate_profiles(id)` ;
- `track text not null check (track in ('external-classic','external-spv'))` ;
- `status text not null check (status in ('active','paused','archived'))` ;
- `target_exam_date date null` ;
- `weekly_availability jsonb not null` ;
- `weekly_target_minutes integer not null` ;
- `physical_preparation_enabled boolean not null default false` ;
- `version integer not null default 1` ;
- `created_at timestamptz not null` ;
- `updated_at timestamptz not null`.

Contraintes et index à appliquer :
- index unique partiel sur `candidate_id` pour les lignes dont `status = 'active'` ;
- index `(candidate_id, created_at desc)` ;
- `weekly_target_minutes > 0` ;
- validation de la structure JSON des disponibilités côté serveur (ou normalisation ultérieure en table enfant) ;
- voie immuable après création, y compris au niveau du service de persistance ;
- mise à jour avec `where id = ? and candidate_id = auth.uid() and version = expected_version`, puis incrément atomique de `version`.

## 4. Données liées à une préparation

Les données métier doivent être rattachées à `preparation_id` en plus du propriétaire :
- diagnostics et évaluations ;
- tentatives QCM et examens blancs ;
- maîtrise par chapitre ;
- programmes, versions, propositions, décisions et tâches ;
- préparation orale et préparation physique si activées.

Chaque table conserve aussi `candidate_id` lorsqu'il facilite les politiques RLS et les recherches. Une contrainte composite ou un contrôle serveur doit garantir que `preparation_id` appartient bien au même `candidate_id` et que le parcours des données correspond à celui de la préparation.

Les questions publiées et le catalogue pédagogique sont des contenus globaux ; les tentatives personnelles qui s'y rapportent restent privées.

## 5. RLS et autorisation

Pour toute table exposant des données candidat :
- activer RLS ;
- `SELECT`, `INSERT`, `UPDATE`, `DELETE` uniquement selon le besoin réel ;
- pour un candidat, restreindre les lignes à `candidate_id = (select auth.uid())` ;
- pour `UPDATE`, utiliser à la fois `USING` et `WITH CHECK` afin d'empêcher le transfert d'une ligne à un autre compte ;
- ne pas utiliser `user_metadata` comme source de rôles ou d'autorisations ;
- réserver les rôles éditoriaux/administrateurs à des métadonnées contrôlées côté serveur ou à une table de rôles protégée ;
- ne pas ouvrir les données candidat à tous les administrateurs par défaut : définir précisément les besoins d'accès, journaliser les consultations privilégiées et limiter les données affichées.

Aucune clé `service_role` ou clé secrète ne doit être envoyée au navigateur. Les vues SQL exposées devront utiliser `security_invoker = true` lorsque compatible avec la version PostgreSQL cible.

## 6. Contrat de création et de mise à jour

La couche applicative future doit :
1. obtenir l'utilisateur authentifié côté serveur ;
2. vérifier l'existence du profil et l'appartenance de toute préparation ciblée ;
3. créer, modifier, mettre en pause ou archiver dans une transaction ;
4. garantir une seule préparation active grâce à la contrainte SQL, pas seulement au contrôle TypeScript ;
5. refuser toute version obsolète ;
6. archiver l'ancienne préparation avant d'en créer une autre active, dans une transaction ;
7. enregistrer les événements d'audit utiles ;
8. retourner uniquement les données nécessaires à l'interface.

## 7. Données volontairement non collectées à ce stade

Ne pas demander par défaut : adresse postale, date de naissance, numéro de téléphone, situation familiale, employeur, données médicales détaillées. La préparation physique est facultative ; ses éventuelles données de santé nécessiteront une analyse dédiée, une minimisation stricte, une base légale et des durées de conservation spécifiques.

## 8. Limites actuelles et prochaines étapes

- Pas de projet Supabase créé ou connecté.
- Pas de migration SQL, de table, de politique RLS, de route API ni de mécanisme Auth implémenté.
- Le code actuel valide des objets métier en mémoire ; les contraintes de concurrence et d'unicité doivent être garanties en base.
- Étape suivante : définir les contrats de lecture/écriture du workspace candidat et les tests d'intégration du dépôt, puis seulement après validation explicite, préparer les migrations pour un projet Caporal SPP dédié.


## 9. Modèle de lecture de l'espace candidat

`src/planning/candidate-workspace.ts` assemble un espace de lecture pour un candidat authentifié :
- profil minimal ;
- préparations en cours et historiques ;
- préparation active éventuelle ;
- progression pédagogique de cette préparation ;
- programme actif et versionné ;
- derniers examens blancs sous forme de synthèses.

Les corrections détaillées et les réponses correctes ne sont pas incluses dans les synthèses d'examen. Elles doivent être servies par une lecture distincte, uniquement après finalisation et vérification de propriété.

Le chargement est limité à un identifiant candidat issu de la session authentifiée, à une seule préparation active, au même parcours pour les tentatives/progression/programme/examens, et à 20 examens récents maximum. Si aucune préparation n'est active, l'espace retourne le profil et l'historique des préparations sans interroger les données pédagogiques.

Le repository est un port abstrait en lecture seule. Son implémentation devra appliquer les filtres de propriété dans chaque requête SQL et utiliser une transaction cohérente ou un snapshot de lecture pour éviter de mélanger des versions prises à des instants différents.

## 10. Couverture de tests

Les tests du domaine et de l'espace candidat couvrent notamment :
- identité Auth et refus d'un profil appartenant à un autre compte ;
- une seule préparation active, états et versions ;
- archivage terminal et changement de parcours par nouvelle préparation ;
- validation de dates, disponibilités et volume cible ;
- refus de données de progression, programme ou examens provenant d'un autre parcours ;
- rejet des résumés incohérents et des historiques dupliqués ;
- limitation du nombre d'examens chargés.

Aucun test d'intégration PostgreSQL/RLS n'est encore possible tant qu'un projet dédié n'a pas été créé et autorisé.


## 11. Services applicatifs transactionnels

`src/planning/candidate-account-service.ts` ajoute les cas d'usage :
- `ensureCandidateProfile` : crée le profil minimal à partir de l'identifiant Auth ou retourne le profil existant ;
- `renameCandidateProfile` : met à jour le nom d'affichage avec contrôle de version ;
- `startCandidatePreparation` : vérifie le profil, les préparations existantes et crée une préparation active ;
- `updateCandidatePreparationSettings` : met à jour les paramètres d'une préparation appartenant au candidat ;
- `setCandidatePreparationStatus` : met en pause, réactive ou archive une préparation, avec contrôle de l'unicité active.

Le port transactionnel doit implémenter les contraintes de concurrence en base. En particulier, deux créations simultanées peuvent toutes deux lire l'absence de préparation active : l'index unique partiel PostgreSQL doit alors faire échouer l'une des insertions. Les mises à jour doivent comparer atomiquement la version attendue ; le service ne remplace jamais une écriture optimiste par une écriture aveugle.

Ces services restent indépendants de Supabase et sont testés avec un dépôt simulé. Le branchement à un vrai dépôt, les tests de transaction concurrente PostgreSQL et les tests RLS seront une étape distincte, sur un projet Caporal SPP dédié et autorisé.
