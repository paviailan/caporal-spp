# État de livraison produit — Caporal SPP

Dernière revue : 19 décembre 2026.

Ce document distingue les briques présentes dans le dépôt des parcours réellement reliés. « Implémenté » signifie que du code existe et qu'il est couvert par des tests appropriés ; cela ne signifie pas que le service distant est provisionné ni que la fonction est ouverte au public.

## Parcours candidat

| Élément | État du code | Limite actuelle |
|---|---|---|
| Inscription / connexion | Implémenté avec Better Auth ; écran dédié d'inscription ajouté | À vérifier sur un environnement Neon/Worker réel |
| Onboarding profil et préparation | Implémenté dans le dépôt : profil, voie, date cible et disponibilités sauvegardés ensemble dans Neon | Migration 0006, API, interface et tests CI PostgreSQL prêts ; restent à appliquer et tester sur un Neon de staging réel |
| Auto-positionnement initial | Diagnostic déclaratif par chapitre, distinct des résultats mesurés en QCM, sauvegardé et versionné dans Neon ; historique conservé | Ce n'est pas un test QCM objectif ni une preuve de maîtrise ; la banque publiée doit être suffisamment étoffée pour construire un diagnostic objectif |
| QCM | API et interface candidate implémentées | Le contenu publié réellement disponible est insuffisant pour un usage complet |
| Correction et explication | Présentes dans le flux QCM | Dépendent de questions publiées et validées |
| Progression | Calcul métier, API et affichage dans l'espace QCM | Pas encore de tableau de bord candidat global indépendant |
| Reprise de séance | Présente dans le flux QCM | À tester sur une base Neon de staging |
| Programme initial | Proposition déterministe persistée dans Neon, revue semaine par semaine, approbation/refus explicite et historique des versions | Le suivi d'exécution des séances et l'adaptation hebdomadaire restent à réaliser |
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
- La compilation OpenNext Cloudflare et le wrangler deploy --dry-run ont réussi sur les branches techniques et produit.
- Le projet n'a pas encore d'environnement Cloudflare + Hyperdrive + Neon de staging validé de bout en bout.
- Aucun test de charge réel à 500 candidats n'a été exécuté.
- Aucun déploiement de production ni migration sur une base réelle n'a été effectué.

## Ordre de livraison retenu

1. Finaliser l'entrée candidat : inscription et connexion claires.
2. Onboarding candidat persistant : voie, date du concours et disponibilités implémentés dans le dépôt ; à valider sur Neon de staging.
3. Auto-positionnement déclaratif par chapitre : implémenté et sauvegardé ; à valider sur Neon de staging.
4. Diagnostic QCM objectif : à construire lorsque la banque publiée sera suffisamment complète.
5. Programme initial : adaptateur de brouillon déterministe présent ; reste à persister, présenter et faire approuver explicitement.
5. Étoffer et faire valider une première banque de questions sur les deux voies.
6. Finaliser le parcours d'entraînement et le tableau de bord de progression.
7. Relier les examens blancs de bout en bout.
8. Ouvrir un environnement de staging et effectuer les tests fonctionnels, sécurité et charge.

## Critère de sortie du premier jalon candidat

Un candidat doit pouvoir créer un compte, compléter son profil et sa préparation, faire un auto-positionnement puis un diagnostic QCM objectif, recevoir une proposition de programme cohérente, l'approuver explicitement, réaliser des QCM, consulter sa progression et retrouver ses données après déconnexion/reconnexion. Ce parcours doit être testé de bout en bout sur un environnement de staging avant d'être présenté comme disponible.

Les étapes nécessitant des ressources externes (compte Cloudflare, base Neon de staging, secrets, domaine ou déploiement) restent bloquées tant que l'environnement n'est pas configuré et autorisé.
