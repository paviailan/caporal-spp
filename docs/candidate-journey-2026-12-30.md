# Parcours candidat – tranche du 30 décembre 2026

## Diagnostic objectif
- GET/POST `/api/candidate/diagnostic/assessment` : reprise de la session active ou dernier bilan, démarrage, réponse, finalisation, abandon.
- Identité dérivée uniquement de la session Better Auth ; les champs arbitraires et les identifiants invalides sont refusés.
- Au démarrage, la sélection est faite dans une transaction qui verrouille le compte : questions publiées, versions courantes, couverture contrôlée sur le véritable instantané (au moins deux questions par chapitre et une par objectif). Jusqu'à 100 questions ; deux par objectif si disponibles dans la limite. Le corrigé reste côté serveur.
- Les réponses sont sauvegardées individuellement, immuables après validation ; la fin du test nécessite toutes les réponses. Les données restent séparées des tentatives QCM.
- Le candidat voit un bilan indicatif par objectif. Le programme continue de dépendre de l'auto-positionnement ; l'intégration du bilan objectif et l'adaptation hebdomadaire sont encore à réaliser.
- La persistance 0010 est requise. La session objective est liée au compte et à la voie ; les diagnostics historiques ne sont pas encore reliés à une préparation spécifique.

## Suivi et accueil
- La page `/candidat` présente la journée, les prochaines séances, les résultats QCM, les priorités et les accès aux modules. Onboarding existant redirige désormais vers ce tableau de bord.
- Dans le programme approuvé seulement, les séances peuvent être marquées terminées (avec durée réelle), manquées ou ignorées. Le serveur applique les transitions et persiste l'état ; aucune replanification automatique.
- Les états dépendent de la migration 0009. Les erreurs de chargement sont indiquées : les chiffres ne sont pas simulés.

## Contenus
- `src/content/classic-question-drafts.ts` : 38 nouveaux exercices de mathématiques et 15 exercices de compréhension de texte pour la voie classique, également instanciés pour la voie SPV avec identifiants distincts.
- Avec les six questions pilotes précédentes, chaque objectif du catalogue classique a au moins un brouillon ; la partie compréhension de texte est couverte en brouillons pour les deux voies.
- Les exercices et leur passage fictif sont originaux. Les questions restent des brouillons dans le code ; ni import ni publication sur Neon. Une révision indépendante est indispensable, notamment pour la diversité des supports de lecture. Les questions opérationnelles SPV ne sont pas incluses.

## Schéma et mise en service
- `database/neon/checks/preflight.sql` ne lit que les métadonnées et indique les tables/colonnes attendues manquantes ou de type incompatible. La casse et le schéma comptent : l'application utilise `auth` et les noms camelCase de Better Auth, pas nécessairement les tables de `public`.
- Ce contrôle n'applique aucune migration, ne vérifie pas toutes les contraintes ni les permissions du rôle de production et ne remplace pas le test d'inscription.
- Aucun changement de base de données ni de secret de production n'est effectué dans cette tranche.

## Entraînement ciblé et bilan hebdomadaire
- Le QCM propose des filtres chapitre et difficulté, limités au catalogue de la préparation active. Les liens depuis l'accueil préremplissent le chapitre ; une question réservée est toujours reprise avant d'en sélectionner une nouvelle.
- Une séance QCM reprise plusieurs jours plus tard conserve ses tentatives et compte comme une seule séance, datée de sa dernière réponse valide pour l'évaluation.
- Le bilan hebdomadaire récapitule les états actuels des séances de la semaine civile précédente et les réponses QCM valides de cette période. Il propose au maximum trois révisions de vingt minutes, uniquement pour des chapitres évalués et dus, dans la disponibilité quotidienne et le budget hebdomadaire résiduels. Il ignore les chapitres déjà planifiés et ne propose rien le jour de l'examen ou après.
- Ces propositions sont indicatives : elles ouvrent un entraînement ciblé sans modifier le programme approuvé. Le bilan refuse les états de suivi incomplets ou associés à une autre préparation/voie. Aucune migration supplémentaire n'est nécessaire pour cette tranche.

## Correctif du contrôle de dépendances
- La première CI a détecté GHSA-p9q2-3w37-w9wr dans la dépendance transitive `minimatch` 11.0.12. Le verrou npm a été régénéré pour la version 11.0.31 et ses dépendances compatibles ; le seuil de sécurité reste inchangé. `npm audit --audit-level=moderate` ne signale plus de vulnérabilité.

## Stabilisation du volume hebdomadaire — 31 décembre 2026
- Corrige le double comptage du temps résiduel après l'apprentissage : la capacité réelle de chaque semaine est désormais plafonnée une seule fois à l'objectif hebdomadaire choisi, y compris les examens blancs, les révisions espacées et l'oral.
- Les créneaux journaliers gardent leur capacité propre ; les semaines partielles et le jour du concours ne gonflent plus le budget. Aucune séance de préparation n'est planifiée le jour du concours.
- Les révisions espacées reportées d'un même chapitre sont placées sur des jours distincts. Les examens blancs conservent leur exigence de créneau continu.
- Tests de régression sur les deux catalogues réels et sur les semaines à capacité résiduelle. Les programmes déjà persistés restent inchangés : une nouvelle proposition doit être générée puis approuvée explicitement.

## Performance de l'approbation — 31 décembre 2026
- Création des états de suivi en une seule requête PostgreSQL au lieu d'un aller-retour par séance.
- Toutes les contraintes et tous les déclencheurs SQL restent actifs ; l'échec d'une insertion ou un nombre inattendu de lignes annule la transaction complète, y compris le remplacement éventuel du programme actif.
- Aucun changement de schéma ni de programme déjà approuvé.

## Correctif du contrôle de dépendances — 31 décembre 2026
- Le contrôle CI a ensuite détecté les nouveaux avis GHSA-ph72-6qx5-m2gq, GHSA-w4g8-mp59-hhc3 (glob) et GHSA-rx28-c24h-x234, GHSA-w7p6-25gg-jppr, GHSA-8862-65x6-997w, GHSA-25qv-j4h4-x525 (ws).
- Les dépendances transitives de l'outillage Cloudflare sont épinglées à glob 15.0.14 et ws 8.23.4, sans rétrograder OpenNext/Wrangler ni modifier le seuil du contrôle.
- L'audit npm local ne signale plus de vulnérabilité.

## Liaison du diagnostic objectif à la planification — 31 décembre 2026
- Migration additive 0011 : les nouvelles sessions objectives identifient la préparation exacte et la version du catalogue. Les bilans anciens restent consultables mais ne sont pas rattachés par déduction.
- Une proposition de programme peut utiliser le dernier résultat terminé de cette préparation, de cette voie et de ce catalogue, en complément de l'auto-positionnement. Le moteur valide la couverture et les nombres de réponses avant de pondérer les priorités (75 % pour le résultat initial, 25 % pour le ressenti au sein de l'ajustement de priorité). Les chapitres avec moins de deux réponses conservent le ressenti seul.
- Les objectifs mesurés n'établissent aucune maîtrise certifiée et ne réduisent pas le temps de préparation. La proposition garde sa provenance dans le snapshot ; le programme approuvé n'est pas modifié automatiquement.
- Appliquer 0011 uniquement sur l'environnement cible autorisé avant d'y déployer ce code. La production n'est pas migrée par ce changement.

## Brouillons SPV – culture administrative
- 12 nouvelles questions originales, deux par objectif des trois chapitres de culture administrative. Sources officielles : Constitution (articles 20, 24 et 72), CGCT (L1424-1, L1424-2 et L1424-4), CGFP (L111-1, L121-1, L121-2 et L121-10).
- Les références et les réponses sont enregistrées dans le corpus de brouillons du dépôt. Tests de couverture, identifiants, cohérence du catalogue et non-publication.
- Ces questions ne sont ni importées dans la banque Neon ni publiées aux candidats. Elles doivent passer les trois étapes de relecture (source, pédagogie, expert) ; ne résolvent pas à elles seules le blocage de couverture du diagnostic SPV.

## Adaptation hebdomadaire contrôlée — 31 décembre 2026
- Premier lot : ajout de zéro à trois séances de révision ciblées de 20 min dans les créneaux libres, en reprenant le bilan hebdomadaire QCM. Le serveur lit uniquement les résultats du candidat/voie issus de séances démarrées depuis sa préparation active. Pas de suppression ni de déplacement dans cette version.
- Une adaptation est une nouvelle proposition immuable qui indique les révisions ajoutées et le volume réservé avant/après. Le programme actif reste intact tant que le candidat n'approuve pas.
- À la validation, le serveur recalcule la proposition et vérifie la version source, la date, la préparation, les états et les données de révision. Si le résultat a changé, refus de la validation sans modifier le programme actif ; refuser puis recalculer la proposition.
- Lors de l'approbation, une transaction archive l'ancien programme et copie toutes les séances et leurs états (durées réelles et dates incluses), initialisant uniquement les nouvelles séances. Une erreur entraîne une annulation totale.
- Aucun changement de schéma ; la version originale reste dans l'historique.

### Adaptation à volume constant (semaine saturée)

Une adaptation peut remplacer une révision de 20 min strictement future, encore à faire, de priorité initiale ≤ 50 et au moins 20 points en dessous d’un besoin QCM mesuré. Les chapitres prérequis, besoins déjà échus, apprentissages, exercices, examens blancs, oraux et séances passées ou renseignées sont exclus. Trois changements au maximum par semaine, même durée et même date pour les substitutions; refus sans effet, approbation recalculée côté serveur. Les états des séances conservées sont copiés et le programme source archivé ne change pas. L’interface identifie chaque remplacement et sa raison. En l’absence de substitution sûre, aucune proposition.
