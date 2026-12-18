# Moteur de replanification des séances

## Périmètre de cette première étape

Le module `src/planning/program-rescheduling.ts` fournit une opération pure qui déplace une séance dans un instantané de programme et retourne un nouvel instantané sans modifier l'original.

L'opération :
- conserve l'identifiant, le contenu, le type et la durée de la séance ;
- recalcule la semaine cible et le volume planifié des semaines source et cible ;
- refuse le déplacement d'une séance marquée comme terminée par l'appelant ;
- vérifie la période de préparation, le jour de disponibilité, la capacité quotidienne et le plafond hebdomadaire ;
- ne déplace jamais implicitement d'autres séances ;
- ne modifie pas les données d'entrée.

## Contrat de sécurité et d'intégration

Le module est volontairement indépendant de la base de données et de l'interface. L'appelant doit fournir les identifiants des séances terminées à partir d'une source serveur fiable, et non depuis un état déclaré par le navigateur.

Le résultat doit être enregistré comme une nouvelle révision du planning approuvé, avec contrôle de propriété côté serveur et transaction. Cette persistance, les routes API et l'interface candidat ne sont pas incluses dans cette étape. Il n'y a donc pas encore de replanification disponible dans l'espace candidat.

## Vérifications automatisées

Les tests couvrent les déplacements dans la même semaine et entre semaines, l'immutabilité de l'entrée, les séances terminées, les dates invalides/hors période, les jours indisponibles, les limites quotidiennes et hebdomadaires et les identifiants inconnus.
