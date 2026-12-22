# Historique des signalements candidat

## Parcours
- Le candidat envoie un signalement depuis une question délivrée dans une séance QCM.
- Le serveur associe le signalement à l'identité de session authentifiée, à la livraison et à la version exacte de la question.
- L'espace candidat affiche les 100 signalements les plus récents appartenant au compte connecté.
- Le candidat voit la date, la catégorie, le texte de la question au moment du signalement, la version, le statut et la décision finale lorsqu'elle existe.

## Confidentialité et intégrité
- La route `GET /api/candidate/question-reports` n'accepte aucun identifiant de candidat fourni par le navigateur.
- La requête filtre exclusivement sur `question_reports.reporter_id` dérivé de la session serveur.
- Les commentaires internes de l'équipe éditoriale et les identifiants des relecteurs ne sont pas exposés.
- Le texte de question affiché est le `prompt_snapshot` enregistré au moment du signalement, pas le texte actuel susceptible d'avoir changé depuis.
- Le candidat ne peut ni modifier le statut ni changer la décision éditoriale.
- Cette lecture n'introduit aucune migration de base de données.

## Statuts
- `open` : signalement transmis, en attente d'examen.
- `in-review` : pris en charge par l'équipe éditoriale.
- `resolved` : décision enregistrée. Les décisions possibles sont confirmées sans modification, corrigée, suspendue, rejetée ou doublon.

## Vérifications
Les tests de service vérifient l'authentification obligatoire et la transmission de l'identité serveur. Le test d'intégration PostgreSQL vérifie l'isolation entre deux candidats et la conservation du snapshot de l'énoncé.
