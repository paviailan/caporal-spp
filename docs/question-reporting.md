# Signalement d'erreur sur un QCM

## Côté candidat

Depuis une question d'entraînement, le candidat peut ouvrir « Signaler une erreur », choisir un motif (réponse incorrecte, énoncé ambigu, plusieurs réponses possibles, référence obsolète, explication incorrecte, erreur de calcul ou autre), décrire le problème et proposer librement la réponse qu'il estime correcte.

Le texte proposé est un **avis du candidat**, jamais une clé de correction. Le signalement conserve l'identifiant et la version de la question ainsi qu'un instantané de son énoncé. Il peut être transmis sans modifier la question, sa bonne réponse, son explication, son score ou son statut de publication.

## Côté équipe éditoriale

Les éditeurs et administrateurs disposent d'une file de signalements et peuvent prendre une décision tracée. Un éditeur peut confirmer sans modification, corriger, rejeter ou classer en doublon. La suspension reste réservée à l'administrateur :
- confirmé sans modification ;
- correction nécessaire ;
- question suspendue ;
- signalement rejeté ;
- doublon.

Une correction crée obligatoirement une nouvelle version ; elle n'écrase jamais la version déjà présentée aux candidats. La question passe alors en « mise à jour requise » et sort des nouveaux entraînements jusqu'à ce que les validations source et pédagogiques (et experte si le domaine l'exige) soient renouvelées. Une suspension retire immédiatement la question des prochains entraînements, sans effacer l'historique.

Chaque décision conserve l'identifiant de l'acteur éditorial, la date et un commentaire obligatoire. Un signalement déjà résolu ne peut pas être traité une seconde fois.

## Sécurité et limites techniques

Le modèle TypeScript contrôle les transitions métier, mais le champ de rôle transmis à ces fonctions n'est pas une preuve d'identité. Dans l'application réelle, l'API devra vérifier côté serveur la session et les rôles issus du système d'authentification et du stockage privé. La matrice autorise l'éditeur à traiter les signalements et corriger, l'expert validateur à valider l'expertise, et réserve la suspension, la publication et la gestion des rôles à l'administrateur. ; le client ne doit jamais pouvoir appeler directement une opération de correction ni écrire dans la clé de réponse.

La persistance devra appliquer des politiques RLS : un candidat peut créer et consulter ses propres signalements, sans modifier leur décision ; les éditeurs et administrateurs autorisés peuvent consulter et traiter la file selon leurs permissions. Les opérations de correction et de résolution devront être transactionnelles et journalisées. Aucun formulaire de signalement ne doit exposer le champ de bonne réponse officiel.

Le modèle ne remplace pas encore un back-office ni un dépôt de rôles connecté à la base de données : ces éléments restent à construire.
