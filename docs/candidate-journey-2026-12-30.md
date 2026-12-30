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
