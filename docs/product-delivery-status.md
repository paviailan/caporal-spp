# État de livraison produit — Caporal SPP

Dernière revue : 17 décembre 2026 (PR #51 en brouillon ; non fusionnée et non déployée).

Ce document distingue les briques présentes dans le dépôt des parcours réellement reliés. « Implémenté » signifie que du code existe et qu'il est couvert par des tests appropriés ; cela ne signifie pas que le service distant est provisionné ni que la fonction est ouverte au public.

## Parcours candidat

| Élément | État du code | Limite actuelle |
|---|---|---|
| Inscription / connexion | Implémenté avec Better Auth ; écran dédié d'inscription ajouté | À vérifier sur un environnement Neon/Worker réel |
| Onboarding profil et préparation | Code ajouté : profil, voie, date cible et disponibilités sauvegardés ensemble dans Neon | Migration 0006 et parcours API/UI prêts dans une PR ; restent à appliquer et tester sur un Neon de staging réel |
| Diagnostic initial | Couverture, moteur déterministe, persistance Neon, routes authentifiées démarrer/reprendre/répondre/terminer/abandonner, reprise automatique, écran interactif et bilan par objectif | Tests staging réels et migration à appliquer après revue ; résultats terminés non encore proposés comme historique consultable |
| QCM | API et interface candidate implémentées | Le contenu publié réellement disponible est insuffisant pour un usage complet |
| Correction et explication | Présentes dans le flux QCM | Dépendent de questions publiées et validées |
| Progression | Calcul métier, API et affichage dans l'espace QCM ; suivi par chapitre et par objectif pédagogique, avec nombre de réponses, diversité des questions, précision, date de pratique et confiance de l'indicateur | Pas encore de tableau de bord candidat global indépendant ; seuils de maîtrise provisoires, à valider pédagogiquement |
| Reprise de séance | Présente dans le flux QCM | À tester sur une base Neon de staging |
| Programme initial | Générateur déterministe ; peut désormais recevoir le diagnostic initial et prioriser les chapitres les moins réussis ; les évaluations QCM longitudinales restent prioritaires | Pas encore relié de bout en bout à la préparation persistée, à la persistance du programme et à son approbation par le candidat |
| Examens blancs | Modèle de session et règles de notation présents | Pas encore un parcours complet de bout en bout dans l'interface candidat |
| Préparation orale / physique | Spécifiés dans le périmètre produit | Non livrés comme modules opérationnels |

## Administration et contenus

| Élément | État |
|---|---|
| Interface d'administration éditoriale | Présente |
| Gestion des questions et versions | API et interface présentes |
| Revue pédagogique / experte et publication | Workflow et contrôles d'accès présents |
| Signalements candidats | API et interface présentes ; le candidat retrouve l'historique de ses propres signalements avec l'instantané de l'énoncé et la décision éditoriale |
| Catalogue pédagogique | Les deux voies sont structurées et séparées |
| Banque de questions de démonstration | Six questions originales de mathématiques MATH-01 dans le dépôt, en statut brouillon |
| Banque SPV publiée | Pas de volume de questions publiées suffisant à ce stade |
| Cours rédigés et validés | À produire et faire valider par des personnes qualifiées |

Les six questions pilotes ne sont pas publiées automatiquement. Elles ne doivent pas être considérées comme une banque de QCM prête à ouvrir aux candidats.

## Infrastructure et exploitation

- Authentification et routes API existent dans le code.
- Les tests CI valident typage, tests unitaires, build et migrations sur PostgreSQL jetable.
- La compilation OpenNext Cloudflare et le wrangler deploy --dry-run ont réussi sur la branche technique précédente.
- Le projet n'a pas encore d'environnement Cloudflare + Hyperdrive + Neon de staging validé de bout en bout.
- Aucun test de charge réel à 500 candidats n'a été exécuté.
- Aucun déploiement de production ni migration sur une base réelle n'a été effectué.


## État des contrôles — 16/12/2026

- La PR #48 regroupe l'historique des signalements candidat et l'évolution du suivi pédagogique par objectif. Elle est encore en brouillon, ouverte et non fusionnée.
- Sur son dernier commit contrôlé, les jobs CI qualité et base PostgreSQL jetable sont réussis : TypeScript, tests unitaires, build de production, migrations Neon sur base jetable, tests de schéma/transactions/RLS et cycle de vie Better Auth.
- La preuve de compilation OpenNext pour Cloudflare Workers et la validation du bundle en mode dry-run sont réussies. Aucun déploiement n'a été exécuté.
- Le suivi par objectif utilise les affectations éditoriales `learning_objective_id` des questions et le catalogue pédagogique. Les réponses invalidées ou interrompues ne contribuent pas aux indicateurs. Les seuils « à renforcer / en progression / consolidé » sont des règles produit provisoires, pas une certification de maîtrise.
- Ces contrôles ne remplacent pas un test E2E sur une base Neon de staging ni une validation des parcours avec des candidats réels.

## Ordre de livraison retenu

1. Finaliser l'entrée candidat : inscription et connexion claires.
2. Relier l'onboarding candidat persistant : voie, date du concours et disponibilités (implémentation en revue dans la PR produit en cours).
3. Ajouter le diagnostic initial, le niveau et les objectifs à une évaluation sauvegardée par candidat.
4. Générer un programme initial, le présenter et recueillir l'approbation explicite du candidat.
5. Étoffer et faire valider une première banque de questions sur les deux voies.
6. Finaliser le parcours d'entraînement et le tableau de bord de progression.
7. Relier les examens blancs de bout en bout.
8. Ouvrir un environnement de staging et effectuer les tests fonctionnels, sécurité et charge.

## Critère de sortie du premier jalon candidat

Un candidat doit pouvoir créer un compte, compléter son profil et sa préparation, passer un diagnostic, recevoir un programme cohérent, l'approuver, réaliser des QCM, consulter sa progression et retrouver ses données après déconnexion/reconnexion. Ce parcours doit être testé de bout en bout sur un environnement de staging avant d'être présenté comme disponible.

Les étapes nécessitant des ressources externes (compte Cloudflare, base Neon de staging, secrets, domaine ou déploiement) restent bloquées tant que l'environnement n'est pas configuré et autorisé.


## Diagnostic initial — couverture de la banque (14/12/2026)

- Ajout d'un contrôle serveur authentifié de couverture par chapitre pour la voie active du candidat.
- Le contrôle compte uniquement les questions au statut `published` et leur version courante.
- Le diagnostic reste bloqué tant que chaque chapitre du catalogue ne dispose pas d'au moins deux questions publiées distinctes.
- Le seuil de deux questions par chapitre est une règle interne provisoire, pas une règle officielle ni une validation psychométrique.
- Page candidat : `/candidat/diagnostic`. Elle affiche la couverture et les chapitres manquants sans prétendre réaliser déjà une évaluation.
- Le questionnaire interactif et le rapport de niveau initial ont été livrés ensuite dans la PR #51 ; la banque de questions doit toujours être enrichie et validée.


## Moteur de diagnostic — évolution du 16/12/2026

- La branche de travail de la PR #49 ajoute un moteur métier autonome : sélection déterministe, répartition des questions par objectif, contrôle strict de la voie de concours et calcul des résultats par objectif.
- Les livraisons candidat excluent explicitement le corrigé et l'explication ; l'évaluation utilise l'instantané complet côté serveur.
- Le diagnostic dispose d'un modèle de résultat séparé des tentatives de QCM ordinaires : ses réponses ne doivent pas polluer les séances ni les indicateurs de pratique.
- Les tests couvrent la répartition, la déterminisme, l'isolation de voie, l'absence de corrigé dans la livraison, le score partiel, les réponses invalides et les métadonnées incorrectes.
- Limite : cette PR n'ajoute pas encore la persistance SQL, les routes de session ou l'interface interactive. Elle livre le moteur métier, pas le parcours candidat complet.


## Persistance du diagnostic — évolution du 17/12/2026

- La PR #50 ajoute la migration Neon 0007 avec deux tables dédiées : sessions diagnostiques et réponses. Elles sont isolées des tables de pratique QCM.
- Le dépôt serveur vérifie la préparation active, l'appartenance du candidat, la voie, les questions et les options ; il fige un instantané serveur qui conserve les corrigés sans les inclure dans la projection candidat.
- Les réponses sont sauvegardées dans une transaction, une seule réponse par question ; une répétition identique est idempotente et une modification ultérieure est refusée.
- La finalisation calcule et persiste le résultat par objectif côté serveur. Les réponses diagnostiques ne sont jamais insérées dans les tentatives QCM.
- Des tests unitaires du dépôt et un smoke test PostgreSQL sont ajoutés. Leur passage doit être confirmé par la CI de cette PR.
- Limite : les routes HTTP démarrer/reprendre/répondre/terminer et l'interface candidate ne sont pas encore reliées. Le stockage n'est pas activé en production ; migration manuelle uniquement.


## Parcours interactif de diagnostic — évolution du 17/12/2026

- PR #51 : service serveur authentifié, sélection de questions publiées sur la version courante, routes API de session et écran candidat avec sauvegarde automatique.
- Lancement bloqué si la couverture des chapitres ou objectifs est insuffisante ; démarrage idempotent qui retrouve une session déjà active.
- Réponses liées à l'utilisateur Better Auth, sans identifiant candidat fourni par le navigateur. Les corrigés ne sortent pas du serveur.
- Finalisation refusée tant que toutes les questions n'ont pas reçu de réponse ; résultats globaux et par objectif affichés après finalisation.
- Tests unitaires et tests de routes ajoutés. La CI de PR #51 doit encore confirmer TypeScript, tests, PostgreSQL et build.
- Le générateur initial accepte maintenant un résultat diagnostique en entrée : il agrège les réussites par chapitre et donne la priorité aux chapitres les plus fragiles. Les évaluations longitudinales issues des entraînements QCM conservent la priorité lorsqu'elles existent ; un diagnostic ponctuel ne déclare jamais un chapitre maîtrisé.
- L'interface reprend automatiquement une session active à son chargement. Le message de couverture a été actualisé pour indiquer que le diagnostic est lançable lorsque les conditions sont réunies.
- Limite : le résultat persisté n'est pas encore transmis automatiquement au générateur depuis le parcours candidat. La collecte des disponibilités, la persistance de la proposition et son approbation explicite restent à raccorder. Pas de déploiement, et aucune migration réelle appliquée.


## Proposition de programme candidat — évolution du 17/12/2026

- La branche `product/candidate-program-proposals` ajoute une proposition persistée à partir de la préparation active, de la date prévisionnelle, des disponibilités, du volume hebdomadaire et du diagnostic terminé de la même voie.
- Le programme est stocké comme un instantané JSON immuable avec un statut `pending_approval`, `approved` ou `superseded`. Il ne devient pas actif à la génération.
- Le candidat dispose d'un écran de revue semaine par semaine et d'une action explicite d'approbation. L'approbation est refusée si la préparation n'est plus active.
- Les routes sont limitées à l'utilisateur Better Auth côté serveur ; le navigateur ne fournit aucun identifiant de candidat.
- Migration Neon 0008 et smoke test PostgreSQL ajoutés. Ils doivent être exécutés en CI puis sur un staging Neon avant validation fonctionnelle.
- Limites : aucune modification manuelle des séances, replanification ou validation pédagogique experte n'est incluse. Pas de déploiement ni de migration réelle appliquée.
