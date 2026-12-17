# Programme personnalisé — propositions et validation candidat

## Parcours livré dans la branche produit

1. Le candidat doit avoir une préparation active, une date prévisionnelle future et un diagnostic initial terminé sur la même voie.
2. Le service charge les disponibilités et la cible hebdomadaire depuis la préparation persistée.
3. Le générateur déterministe reçoit le catalogue pédagogique de la voie et le résultat diagnostique par objectif.
4. Le programme est sauvegardé comme une proposition immuable. Il ne devient pas actif à la génération.
5. Le candidat consulte les semaines, les séances, le volume planifié et les avertissements.
6. Seule l'action explicite « Valider mon programme » active la proposition.
7. Une nouvelle proposition remplace les propositions en attente précédentes. Lors de son approbation, elle remplace le programme approuvé de la même préparation ; l'historique reste conservé avec le statut « superseded ».

## API

- `GET /api/candidate/program` : dernière proposition appartenant au candidat connecté.
- `POST /api/candidate/program` : génération d'une nouvelle proposition depuis la préparation active et le dernier diagnostic terminé de la même voie.
- `POST /api/candidate/program/:proposalId/approve` : approbation explicite, limitée au propriétaire et à une préparation toujours active.

L'identité provient exclusivement de Better Auth côté serveur. Aucun identifiant de candidat ou de préparation n'est accepté dans le corps d'une requête.

## Persistance Neon

Migration `0008_candidate_program_proposals.sql` :
- instantané JSON du programme ;
- liens vers le candidat, la préparation et le diagnostic terminé ;
- statuts `pending_approval`, `approved`, `superseded` ;
- une seule proposition en attente par candidat et un seul programme approuvé par préparation ;
- table inaccessible au rôle public.

Le smoke test PostgreSQL vérifie l'insertion, l'unicité de la proposition en attente et la persistance de l'approbation.

## Limites

- La migration 0008 doit être appliquée manuellement sur un environnement Neon de staging avant test E2E.
- Le planning est une première proposition déterministe, non un conseil pédagogique certifié.
- Les avertissements et chapitres non planifiés doivent être lus par le candidat avant approbation.
- La modification manuelle des séances et la replanification après indisponibilité ne sont pas encore livrées.
- Aucun déploiement ni changement sur une base réelle n'a été effectué.
