# Intégration des résultats d'examen au suivi pédagogique

## Règles

Une épreuve blanche finalisée produit des tentatives d'apprentissage à partir des réponses réellement données. Le résultat d'examen et les tentatives sont liés au même identifiant de session et au même parcours.

- Une réponse valide et non neutralisée peut alimenter la maîtrise du chapitre.
- Une question sans réponse reste une non-réponse à l'examen ; elle ne devient pas artificiellement une erreur de connaissance.
- Une question neutralisée est exclue du score et ne crée aucune tentative de maîtrise.
- Une interruption technique ne doit pas créer une tentative notée.
- Les tentatives historiques conservent l'identifiant et la version de question utilisés.
- Les parcours classique et SPV sont isolés.

## Couche métier

`src/planning/learning-evidence.ts` expose :

- `mergeMockExamLearningEvidence(existingAttempts, result)` : ajoute les tentatives d'un résultat finalisé à un historique existant ;
- `buildCandidateLearningSnapshot(...)` : fusionne les tentatives puis recalcule le bilan global et les maîtrises par chapitre avec `buildLearningProgress`.

La fusion est idempotente :
- même identifiant et même contenu : aucune nouvelle tentative, retour dans `alreadyRecordedAttemptIds` ;
- même identifiant mais contenu différent : conflit bloquant ;
- doublon déjà présent dans le journal initial : erreur ;
- parcours, session, date de finalisation ou identifiant d'examen incohérent : erreur.

Le module ne modifie jamais les tableaux d'entrée. Les tentatives sont triées de façon déterministe.

## Contrat de persistance serveur

La fonction TypeScript est une couche métier pure. La production doit persister les données dans une transaction serveur :

1. Authentifier le candidat et vérifier qu'il possède la session d'examen.
2. Verrouiller ou lire la session finalisée et son résultat canonique.
3. Insérer le résultat d'examen avec une contrainte unique sur `(candidate_id, exam_session_id)`.
4. Insérer chaque tentative avec une contrainte unique sur `(candidate_id, attempt_id)`.
5. En cas de conflit, comparer le contenu canonique : un doublon identique est un succès idempotent ; un contenu différent est une erreur d'intégrité.
6. Recalculer ou invalider le cache de progression dans la même transaction, ou déclencher une projection idempotente à partir du journal immuable.
7. Enregistrer un événement d'audit et la version du moteur de maîtrise utilisée.
8. Retourner le résultat et la progression uniquement au candidat propriétaire.

Ne pas faire un simple « lire puis écrire » sans transaction : deux requêtes simultanées pourraient toutes deux constater l'absence d'une tentative. La contrainte unique en base reste la protection finale.

## Données recommandées

Table `learning_attempts` :
- `id` : identifiant technique ;
- `candidate_id` ;
- `attempt_id` : identifiant métier stable, unique par candidat ;
- `source_type` : `practice` ou `mock_exam` ;
- `source_session_id` ;
- `question_id`, `question_version`, `track`, `chapter_id` ;
- `selected_option_id`, `is_correct`, `difficulty`, `answered_at` ;
- `error_category` éventuelle ;
- `engine_version`, `created_at`.

Table `mock_exam_results` :
- `candidate_id`, `exam_session_id` (unique ensemble) ;
- `track`, `policy_id`, `policy_version`, `finalized_at` ;
- `score`, `scored_questions`, `invalidated_questions` ;
- `grading_engine_version`, `result_payload` ou tables de détail normalisées.

Les réponses et corrections détaillées doivent rester inaccessibles avant la finalisation et hors du périmètre du candidat connecté.

## Limites actuelles

- Pas de base de données ni de migration Supabase créée.
- Pas de route API, de transaction réelle, de RLS ni d'authentification.
- Le snapshot recalcule le bilan à partir des tentatives fournies ; il ne constitue pas un stockage durable.
- Les libellés de chapitres doivent être résolus depuis le catalogue de parcours côté présentation.
- Les règles de maîtrise sont versionnées dans le code mais ne sont pas encore enregistrées par tentative en base.


## Orchestration applicative transactionnelle

`src/planning/record-exam-learning.ts` ajoute le cas d'usage `recordFinalizedMockExamLearning`. Il définit un port de dépôt transactionnel sans dépendre d'un fournisseur de base de données.

Dans une transaction limitée au candidat authentifié, le service :
1. charge le résultat finalisé de l'examen demandé, dans le périmètre du candidat ;
2. charge le journal de tentatives de ce parcours ;
3. récupère les chapitres et leur importance depuis le catalogue pédagogique correspondant ;
4. fusionne les nouvelles tentatives avec contrôle d'idempotence ;
5. insère uniquement les tentatives inédites ;
6. ajoute un événement d'audit uniquement lorsqu'une nouvelle preuve est ajoutée ;
7. enregistre le bilan recalculé et sa version de moteur.

Le dépôt concret doit garantir que toutes ces opérations sont atomiques. Si une insertion, un audit ou la sauvegarde du bilan échoue, l'ensemble de la transaction doit être annulé. Le dépôt doit aussi vérifier la propriété de la session et appliquer les contraintes uniques au niveau SQL.

Ce service n'est pas encore relié à Supabase : aucune table, migration, fonction RPC, route API ou politique RLS n'a été créée. Le candidat transmis à ce cas d'usage doit être celui de la session authentifiée côté serveur, jamais un identifiant libre fourni par le navigateur.
