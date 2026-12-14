# Auto-positionnement initial candidat

## Objectif
Donner au candidat un point de départ déclaratif par chapitre, dès l'ouverture de sa préparation. Le questionnaire reprend les chapitres du catalogue pédagogique de sa voie, sans mélanger les voies externe classique et externe SPV.

## Niveaux proposés
- `not-started` : je n'ai pas encore étudié ces notions ;
- `beginner` : j'ai quelques bases, mais je manque de repères ;
- `developing` : je comprends l'essentiel, mais je dois m'entraîner ;
- `comfortable` : je suis plutôt à l'aise sur ces notions.

Le candidat peut enregistrer un brouillon et le reprendre. Une soumission complète exige une réponse pour chaque chapitre de la voie choisie. Les diagnostics terminés sont conservés ; un nouveau positionnement crée un nouvel historique au lieu d'écraser le précédent.

## Séparation des preuves
Ce questionnaire est un auto-positionnement, pas un examen blanc, pas un score de niveau et pas une preuve objective de maîtrise. Il n'est jamais injecté dans `ChapterAssessment`. Les taux de réussite, la confiance et les statuts de maîtrise proviennent exclusivement des tentatives QCM valides, versionnées et rattachées à des questions publiées.

L'adaptateur `buildCandidateInitialProgram` utilise les réponses déclaratives uniquement pour ajuster l'ordre des chapitres. Une évaluation QCM mesurée a toujours la priorité. Les durées de travail du catalogue restent inchangées.

## Persistance et sécurité
- migration Neon `0007_candidate_diagnostics.sql` ;
- une seule évaluation en cours par préparation ;
- réponses rattachées au candidat, à la préparation et au diagnostic ;
- vérification de la session côté serveur ; aucun identifiant candidat ou parcours n'est accepté depuis le corps de la requête ;
- transactions candidates verrouillées et contraintes composites de propriété ;
- réponses modifiables uniquement pendant le brouillon ; diagnostic terminé et réponses deviennent immuables en base ;
- les versions de catalogue sont enregistrées pour détecter les diagnostics devenus obsolètes.

## Limites
Le diagnostic initial ne contient pas encore de questions QCM et ne mesure pas les connaissances. Le véritable diagnostic objectif doit être construit à partir d'une banque de questions publiées suffisamment complète, contrôlée et distincte par voie. La proposition de programme produite par l'adaptateur n'est pas encore persistée ni approuvée depuis l'interface.
