# Suivi d'exécution du programme candidat

## Principes

Le programme approuvé reste un instantané immuable. Son exécution est enregistrée séparément dans `app_private.candidate_program_session_states` : une séance peut être `pending`, `completed`, `missed` ou `skipped`, sans modifier le contenu du programme validé.

Les états ne sont créés qu'au moment de l'approbation explicite du programme. Une proposition rejetée ou en attente ne peut pas recevoir d'état d'exécution.

## Transitions

- `pending` → `completed`, `missed` ou `skipped`.
- `missed` → `completed` ou `skipped`.
- `completed` et `skipped` sont définitifs.
- Une séance manquée peut donc être rattrapée en la déclarant terminée plus tard ; sa durée réelle peut être fournie, sinon la durée prévue est retenue.
- Aucune séance manquée n'est automatiquement déplacée ou replanifiée.

Les contraintes et triggers PostgreSQL protègent l'appartenance candidat/programme, l'immuabilité des séances et les transitions permises. Les opérations du dépôt sont exécutées dans la transaction du candidat authentifié.

## API

- `GET /api/candidate/program` inclut `sessionStates` pour le programme actuellement approuvé.
- `POST /api/candidate/program/session-status` accepte `programId`, `sessionId`, `status` et, uniquement pour une séance terminée, `actualDurationMinutes`.

L'API n'accepte aucun identifiant de candidat transmis par le navigateur. Le service vérifie la session authentifiée, la préparation active et le programme actuellement approuvé.

## Tests

La CI applique les migrations Neon dans une base PostgreSQL jetable, puis exécute le smoke test des états de séance après celui des programmes. Les tests unitaires couvrent la création des états à l'approbation, les transitions, les champs falsifiés et les séances immuables.

Aucune migration n'est appliquée à une base Neon réelle dans cette étape.
