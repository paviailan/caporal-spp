# État de livraison produit — Caporal SPP

Dernière revue : 14 décembre 2026.

Ce document distingue les briques présentes dans le dépôt des parcours réellement reliés. « Implémenté » signifie que du code existe et qu'il est couvert par des tests appropriés ; cela ne signifie pas que le service distant est provisionné ni que la fonction est ouverte au public.

## Parcours candidat

| Élément | État du code | Limite actuelle |
|---|---|---|
| Inscription / connexion | Implémenté avec Better Auth ; écran dédié d'inscription ajouté | À vérifier sur un environnement Neon/Worker réel |
| Onboarding profil et préparation | Code ajouté : profil, voie, date cible et disponibilités sauvegardés ensemble dans Neon | Migration 0006 et parcours API/UI prêts dans une PR ; restent à appliquer et tester sur un Neon de staging réel |
| Diagnostic initial | Auto-positionnement déclaratif par chapitre, séparé par voie, sauvegardé et versionné dans Neon ; les résultats QCM restent la mesure objective distincte | L'auto-positionnement ne remplace pas un diagnostic QCM objectif ; la banque publiée doit être suffisamment étoffée pour construire un test calibré |
| QCM | API et interface candidate implémentées | Le contenu publié réellement disponible est insuffisant pour un usage complet |
| Correction et explication | Présentes dans le flux QCM | Dépendent de questions publiées et validées |
| Progression | Calcul métier, API et affichage dans l'espace QCM | Pas encore de tableau de bord candidat global indépendant |
| Reprise de séance | Présente dans le flux QCM | À tester sur une base Neon de staging |
| Programme initial | Générateur déterministe, proposition persistée dans Neon, affichage semaine par semaine, approbation/refus candidat et historique versionné | Le suivi d'exécution des séances, leur validation et les ajustements adaptatifs ne sont pas encore reliés au programme approuvé |
| Examens blancs | Modèle de session et règles de notation présents | Pas encore un parcours complet de bout en bout dans l'interface candidat |
| Préparation orale / physique | Spécifiés dans le périmètre produit | Non livrés comme modules opérationnels |

## Administration et contenus

| Élément | État |
|---|---|
| Interface d'administration éditoriale | Présente |
| Gestion des questions et versions | API et interface présentes |
| Revue pédagogique / experte et publication | Workflow et contrôles d'accès présents |
| Signalements candidats | API et interface présentes |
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

## Ordre de livraison retenu

1. Finaliser l'entrée candidat : inscription et connexion claires.
2. Relier l'onboarding candidat persistant : voie, date du concours et disponibilités (implémentation en revue dans la PR produit en cours).
3. Confronter l'auto-positionnement au diagnostic QCM objectif, une fois la banque publiée suffisamment étoffée.
4. Générer un programme initial, le présenter et recueillir l'approbation explicite du candidat.
5. Étoffer et faire valider une première banque de questions sur les deux voies.
6. Finaliser le parcours d'entraînement et le tableau de bord de progression.
7. Relier les examens blancs de bout en bout.
8. Ouvrir un environnement de staging et effectuer les tests fonctionnels, sécurité et charge.

## Critère de sortie du premier jalon candidat

Un candidat doit pouvoir créer un compte, compléter son profil et sa préparation, faire un auto-positionnement puis un diagnostic QCM objectif, recevoir un programme cohérent, l'approuver, réaliser des QCM, consulter sa progression et retrouver ses données après déconnexion/reconnexion. Ce parcours doit être testé de bout en bout sur un environnement de staging avant d'être présenté comme disponible.

Les étapes nécessitant des ressources externes (compte Cloudflare, base Neon de staging, secrets, domaine ou déploiement) restent bloquées tant que l'environnement n'est pas configuré et autorisé.
