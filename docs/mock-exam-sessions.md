# Sessions d'examen blanc chronométrées

Version : 0.1  
Statut : moteur métier local, sans persistance ni authentification.

## Objectif

Ce module ajoute un vrai cycle d'examen blanc distinct d'un entraînement QCM classique. Il s'appuie sur le format officiel déjà versionné pour le parcours choisi et reçoit des questions déjà sélectionnées et débarrassées de leurs réponses.

## Règles couvertes

- Le format et les durées viennent de la politique du parcours : le moteur ne recopie pas les durées dans une seconde configuration.
- Les questions sont réparties par partie et doivent correspondre exactement aux parties de la politique.
- Chaque question doit appartenir au même parcours ; une question ne peut pas apparaître deux fois dans le même examen.
- Les parties s'enchaînent selon leur durée cumulée. Une question d'une partie non encore ouverte ou déjà terminée ne peut plus être modifiée.
- Une réponse peut être modifiée tant que sa partie est ouverte.
- Le moteur enregistre uniquement le choix du candidat. Il ne calcule aucun score et ne renvoie aucune correction pendant l'épreuve.
- La remise anticipée est possible. À l'échéance totale, la session est expirée.
- Une session remise ou expirée n'accepte plus de réponse.

## Sécurité de la projection candidat

Le module reconstruit explicitement chaque question à partir d'une liste blanche de champs publics. Même si un objet reçu contient des propriétés supplémentaires inattendues (réponse, explication, notes ou validations internes), elles ne sont pas copiées dans la session.

Les réponses officielles et explications restent dans le dépôt éditorial privé. La correction après l'épreuve devra être produite par un service serveur séparé, à partir des versions réellement délivrées et des réponses stockées côté serveur.

## API métier

- `createMockExamSession` : crée une session à partir d'une politique vérifiée et des questions publiques de chaque partie.
- `getMockExamProgress` : calcule la partie active, le temps restant et le nombre de réponses sans muter la session.
- `recordMockExamAnswer` : ajoute ou modifie un choix si la partie correspondante est active.
- `submitMockExam` : remet l'épreuve ou la marque expirée à l'échéance.

## Limites explicites

Ce module n'est pas encore relié à un compte, une API ou une base. L'heure fournie par le navigateur ne peut pas faire autorité en production : le serveur devra dater le démarrage et les réponses, vérifier les échéances et persister chaque réponse dans une transaction. Une application réelle devra également gérer les interruptions réseau, la reprise de session, les règles de navigation validées pour chaque organisateur et la correction différée.

Les durées nationales utilisées par les politiques actuelles ont été vérifiées dans les textes référencés le 04/12/2026. Avant toute session réelle, l'équipe devra recontrôler l'arrêté d'ouverture et les consignes de l'organisateur.
