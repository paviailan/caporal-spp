# Banque de QCM et gouvernance éditoriale — V1 technique

## Modèle d'une question

Chaque question est une ressource versionnée, rattachée sans ambiguïté à un parcours externe, un domaine, un chapitre et un objectif d'apprentissage identifié. Chaque version de QCM V1 comporte exactement quatre propositions distinctes, un identifiant de bonne réponse existant, une explication détaillée, un niveau de difficulté de 1 à 4, un temps indicatif et au moins une référence source. Les identifiants des objectifs sont stables et dérivés de l'identifiant du chapitre, par exemple CHAPTER-OBJ-01.

## Références et traçabilité

Une source conserve son type (réglementaire, institutionnel, pédagogique, contenu original ou complément vérifié), son titre, son émetteur, sa référence précise, son URL éventuelle, sa date de publication, sa date de vérification et une note de licence si nécessaire. Le fait de référencer un texte réglementaire ne signifie pas que l'énoncé ou les propositions sont reproduits de ce texte. Les contenus originaux doivent être distingués des citations ou reproductions et leurs droits vérifiés.

## Circuit éditorial

États possibles : brouillon, contrôle des sources, relecture pédagogique, validation experte, publié, mise à jour requise, suspendu, archivé.

La publication exige une validation de la source et une validation pédagogique. Une validation experte supplémentaire est exigée pour les domaines qui l'imposent. Pour la V1, les cinq domaines du QCM SPV sont soumis à une validation experte, compte tenu de leur caractère opérationnel, sanitaire ou réglementaire. Les contenus SAP et opérationnels doivent aussi être confrontés aux référentiels en vigueur et validés par des personnes qualifiées. Ce verrou est conservateur ; il ne signifie pas que le catalogue est déjà validé par un expert.

Une question en brouillon, en relecture, suspendue, archivée ou nécessitant une mise à jour ne doit pas apparaître dans les QCM candidats. Seul l'état publié rend une question disponible pour les entraînements.

## Historique et signalements

- Toute modification substantielle crée une nouvelle version ; les tentatives passées conservent la version réellement présentée.
- Une question signalée comme ambiguë, erronée ou obsolète passe en revue ; si nécessaire elle est suspendue immédiatement des nouveaux entraînements.
- La suspension n'efface pas l'historique des tentatives.
- Les questions invalidées sont exclues des futurs calculs de maîtrise après traitement éditorial, sans réécrire silencieusement les réponses historiques.
- Les droits de reproduction, licences et autorisations doivent être contrôlés avant publication.

## Limites actuelles

Le modèle et ses validations sont implémentés côté TypeScript. La persistance en base, le back-office de relecture, la gestion des signalements, l'authentification des rôles et les contrôles d'accès serveur restent à construire. Les données de démonstration ne sont pas un corpus de questions publiables.
