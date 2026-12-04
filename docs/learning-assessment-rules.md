# Règles d'évaluation de la maîtrise — V1 technique

## Statuts pédagogiques

- `not-evaluated` : aucune réponse valide disponible.
- `to-discover` : échantillon trop faible ou une seule session.
- `in-progress` : plusieurs sessions, mais critères de maîtrise durable non atteints.
- `fragile` : réussite inférieure à 60 % ou catégorie d'erreur récurrente.
- `mastered` : critères de maîtrise atteints ; l'entretien reste planifié.
- `to-review` : chapitre précédemment maîtrisé dont la révision d'entretien est arrivée à échéance.

## Données prises en compte

Chaque évaluation est rattachée à un seul parcours (`external-classic` ou `external-spv`) et à un chapitre de ce parcours. Les résultats des deux parcours ne sont jamais agrégés ensemble. Chaque tentative porte également le parcours auquel elle appartient ; une tentative dont le parcours diffère de celui du bilan invalide l'évaluation. Elle référence un identifiant unique, une question, une session, une date, un résultat et un niveau de difficulté. Un identifiant de session ne peut pas couvrir plusieurs dates. Les erreurs peuvent être classées : lacune de connaissance, confusion, calcul, mauvaise lecture, raisonnement ou précipitation.

Les questions invalidées et interruptions techniques sont exclues des calculs. Une date future, un identifiant dupliqué ou une session réutilisée sur plusieurs dates ou une donnée incohérente invalide l'évaluation plutôt que de produire une estimation silencieusement erronée.

## Critères provisoires de maîtrise durable

La maîtrise n'est reconnue que si toutes les conditions sont réunies :

- au moins 8 réponses valides ;
- au moins 5 questions distinctes ;
- au moins 2 sessions distinctes ;
- au moins 80 % de réussite globale ;
- au moins 2 niveaux de difficulté représentés ;
- les deux sessions les plus récentes présentent chacune au moins 70 % de réussite ;
- aucune catégorie d'erreur n'est récurrente (au moins 2 erreurs de cette catégorie).

Ces seuils sont des paramètres pédagogiques initiaux à calibrer sur des données réelles ; ils ne sont ni des seuils réglementaires ni une garantie de réussite au concours. Le niveau de confiance est séparé du taux de réussite brut. Le score de maîtrise est pondéré par cette confiance et dépend du volume, du nombre de questions distinctes et du nombre de sessions.

## Révisions espacées initiales

- chapitre non évalué, à découvrir ou fragile : réévaluation sous 1 jour ;
- chapitre en cours d'acquisition : réévaluation sous 3 jours ;
- chapitre maîtrisé : révision d'entretien sous 21 jours.

Une réussite durable ne supprime donc jamais définitivement le chapitre du programme.


## Raccordement au planning hebdomadaire

Les bilans de chapitre arrivés à échéance peuvent être transformés en tâches candidates par le module de raccordement au planning. Le parcours de chaque bilan doit correspondre au parcours du planning ; un bilan d'un autre parcours provoque une erreur explicite. Une tâche déjà présente pour le même chapitre dans la semaine n'est pas ajoutée une seconde fois.

Les tâches candidates sont transmises au moteur hebdomadaire existant. Celui-ci arbitre selon la capacité disponible et la priorité, sans modifier le planning actif. Une proposition de révision n'est appliquée qu'après acceptation explicite du candidat ; un refus laisse le planning inchangé et une acceptation partielle n'applique que les changements sélectionnés. Les détails pratiques de chaque séance (titre, durée et date) doivent être fournis explicitement par le catalogue pédagogique ; ils ne sont pas inventés par le moteur de maîtrise.
