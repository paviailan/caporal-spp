# Étape 10E — pagination des files éditoriales

## Objectif
L'espace connecté `/admin` permet maintenant de parcourir les files de questions et de signalements au-delà des 50 premiers résultats.

## Comportement
- Les deux files ont une pagination indépendante par lots de 50 éléments.
- Les commandes « Précédent » et « Suivant » sont désactivées lorsqu'il n'existe pas de page correspondante.
- Le nombre total de résultats et le numéro de page sont affichés.
- Les filtres de statut et de parcours réinitialisent la pagination des questions à la première page.
- Le filtre de statut des signalements réinitialise indépendamment la pagination de cette file.
- Les actualisations et les actions éditoriales conservent la page en cours.
- Les API existantes restent responsables de la validation des paramètres, de l'autorisation et du calcul des totaux.

## Sécurité et périmètre
- Aucun nouvel endpoint ni changement RBAC.
- Aucun rôle transmis par le navigateur n'est utilisé pour autoriser une action.
- Aucune migration SQL ou opération sur une base Neon réelle.
- Aucun secret, déploiement ou fusion.
