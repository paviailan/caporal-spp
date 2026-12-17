# Moteur et persistance du diagnostic initial candidat

## État de livraison
Le moteur métier déterministe est implémenté et testé. La PR de persistance ajoute le stockage Neon dédié des sessions et réponses, mais ne livre pas encore les routes HTTP ni l'interface interactive complète. Rien n'est déployé et aucune migration réelle n'a été appliquée.

## Sélection des questions
- La sélection est strictement limitée à la voie de concours demandée.
- Les questions sont réparties par objectif pédagogique avant de sélectionner une deuxième question pour un même objectif.
- À objectif égal, l'ordre est déterministe : difficulté croissante puis identifiant stable.
- La taille demandée est bornée à 100 questions. Si la banque publiée est plus petite, le moteur retourne uniquement les questions disponibles.
- Les instantanés persistés sont validés avant insertion et ne peuvent pas mélanger les voies classique et SPV.

## Persistance dédiée
La migration `0007_candidate_diagnostic_sessions.sql` crée deux tables dans `app_private` :
- `candidate_diagnostic_sessions` : candidat propriétaire, voie, statut, instantané du questionnaire, résultat final et dates ;
- `candidate_diagnostic_answers` : réponses individuelles liées à la session, à la version de question et à l'option choisie.

Un index partiel interdit plusieurs diagnostics actifs simultanés pour un même candidat. Les contraintes imposent la cohérence entre statut, date de fin et résultat. Les tables sont privées et révoquées au rôle public.

Le dépôt serveur :
- vérifie que la voie demandée correspond à la préparation active du candidat ;
- lie chaque lecture et écriture à l'identifiant candidat issu de l'authentification serveur ;
- fige les énoncés, versions, options, corrigés et explications dans un instantané serveur ;
- n'envoie que la projection candidat, sans bonne réponse ni explication ;
- refuse les réponses à des questions étrangères, options invalides, modifications de réponses déjà enregistrées et sessions terminées ;
- calcule le bilan final côté serveur et permet de reprendre la session en relisant les réponses enregistrées.

Les réponses de diagnostic sont stockées exclusivement dans `candidate_diagnostic_answers`, jamais dans `practice_attempts`. Elles ne modifient donc pas l'historique ni les indicateurs des séances QCM.

## Évaluation
Le résultat restitue le nombre de questions prévues et répondues, le nombre de bonnes réponses, un taux global et une synthèse par objectif. Un objectif avec moins de deux réponses est marqué comme preuve insuffisante ; deux réponses ou plus donnent seulement une première indication. Ces seuils sont des repères produit provisoires, pas une mesure psychométrique validée.

## Prochaines intégrations nécessaires
1. Exposer les actions de démarrage, reprise, réponse et finalisation via des routes API authentifiées.
2. Connecter le parcours interactif à ces routes, avec sauvegarde après chaque réponse.
3. Afficher le bilan initial et les points à renforcer dans l'espace candidat.
4. Connecter le bilan à la génération du programme, qui devra être proposé puis validé explicitement par le candidat.
5. Tester l'isolation inter-comptes et les transactions sur PostgreSQL jetable puis sur un environnement Neon de staging.

## Limites et sécurité
Le stockage du corrigé dans la base n'autorise jamais son exposition au candidat avant la finalisation. Les seuils de niveau sont indicatifs et devront être validés pédagogiquement. Les migrations sont versionnées mais doivent être appliquées manuellement après revue ; aucune donnée de production ou session réelle n'a été créée.


## Parcours HTTP et interface — PR API candidate

La PR de parcours API ajoute :
- `GET /api/candidate/diagnostic` : retrouver le diagnostic actif du candidat authentifié ;
- `POST /api/candidate/diagnostic` : démarrer ou retrouver un diagnostic actif, après contrôle de la couverture pédagogique ;
- `GET /api/candidate/diagnostic/:sessionId` : relire une session appartenant au candidat ;
- `POST /api/candidate/diagnostic/:sessionId/answers` : enregistrer une réponse ;
- `POST /api/candidate/diagnostic/:sessionId/complete` : calculer le bilan lorsque toutes les questions ont une réponse ;
- `POST /api/candidate/diagnostic/:sessionId/abandon` : abandonner la session active.

La banque de questions est lue uniquement depuis les questions publiées et leur version courante. L'instantané complet (dont le corrigé) reste interne au serveur ; la réponse API expose uniquement la projection sans corrigé. L'identité candidat est obtenue via Better Auth côté serveur, jamais depuis le JSON client.

L'écran de diagnostic permet de démarrer, reprendre, répondre avec sauvegarde automatique, naviguer entre questions, terminer et consulter le résultat par objectif. Le diagnostic reste bloqué tant que les couvertures chapitre et objectif ne sont pas prêtes.

Tests ajoutés pour le service authentifié, la route de démarrage, la lecture de banque et les cas de finalisation incomplète. Les contrôles CI doivent confirmer la compilation et les tests avant toute validation. Le parcours de génération/validation du programme personnalisé n'est pas encore relié.
