# Moteur du diagnostic initial candidat

## État
Le moteur métier déterministe est implémenté et testé. Il constitue une brique de calcul isolée ; il ne signifie pas que le parcours interactif candidat est déjà activé, persisté ou déployé.

## Sélection des questions
- La sélection est strictement limitée à la voie de concours demandée.
- Les questions sont réparties par objectif pédagogique avant de sélectionner une deuxième question pour un même objectif.
- À objectif égal, l'ordre est déterministe : difficulté croissante puis identifiant stable.
- La taille demandée est bornée à 100 questions. Si la banque publiée est plus petite, le moteur retourne uniquement les questions disponibles.
- Le moteur reçoit des questions déjà filtrées par le dépôt ; le contrôle de publication et l'isolation candidat restent des responsabilités serveur.

## Confidentialité des corrigés
Le type de livraison candidat ne contient ni identifiant de bonne réponse ni explication. Les réponses sont évaluées côté serveur à partir de l'instantané complet conservé côté serveur.

## Évaluation
Le résultat restitue le nombre de questions prévues et répondues, le nombre de bonnes réponses, un taux global et une synthèse par objectif. Un objectif avec moins de deux réponses est marqué comme preuve insuffisante ; deux réponses ou plus donnent seulement une première indication. Ces seuils sont des repères produit provisoires, pas une mesure psychométrique validée.

Les réponses de diagnostic ne doivent pas être converties en tentatives QCM ordinaires : elles ne doivent donc pas modifier l'historique de pratique, les statistiques de séances ni les indicateurs de progression issus des entraînements.

## Prochaine intégration nécessaire
1. Persister les sessions et les réponses dans des tables dédiées, avec l'identité issue de Better Auth.
2. Figer les versions et les énoncés délivrés afin qu'une évolution éditoriale ne modifie pas un diagnostic en cours.
3. Ajouter les routes serveur de démarrage, reprise, réponse et finalisation.
4. Afficher la progression et le bilan initial dans l'espace candidat.
5. Connecter le bilan à la génération du programme, qui devra être proposé puis validé par le candidat.
6. Tester l'isolation inter-comptes sur PostgreSQL jetable puis sur un environnement Neon de staging.

Aucune migration, donnée de production ou session réelle n'est créée par cette brique.
