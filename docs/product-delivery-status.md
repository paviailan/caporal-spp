# État de livraison produit — Caporal SPP

Dernière revue du périmètre : 31 décembre 2026. Le tableau historique du 19 décembre ci-dessous est complété par le statut actualisé en tête de document. Pour les ajouts du 30 décembre, voir [le suivi complémentaire](candidate-journey-2026-12-30.md).

## État de la branche de développement au 31/12/2026

- Prévisualisation Vercel sur la branche de développement uniquement, avec Neon Preview isolé : inscription/connexion, onboarding, diagnostic déclaratif, diagnostic objectif pour la voie classique, QCM, signalements, programme approbation/refus et suivi des séances, adaptations hebdomadaires explicites, relecture admin. Parcours synthétiques vérifiés en prévisualisation ; aucune fusion ni mise en production.
- Banque SPV : 91/91 objectifs couverts éditorialement, 15 questions publiées (lecture) et 82 brouillons restant à relire/valider. Le diagnostic objectif SPV et l’entraînement de spécialité restent indisponibles.
- [Séries chronométrées](timed-practice.md) de 10 questions/15 minutes avec correction différée et historique paginé, distinctes d’un sujet complet réglementaire ; tests réels en prévisualisation sur mobile. Annales authentiques 2021/2023/2025 (9 PDF éditeur, 6 par voie), notes de cadrage et rapports de jury en liens externes ; chronomètres individuels de 60 minutes avec historique. L’examen blanc interactif complet et corrigé nécessite des sujets originaux et modalités validées.
- [Préparation orale](oral-practice.md) : première tranche de simulation guidée autonome, chronométrée, sans audio ni notation automatique, auto-évaluation déclarée, nouvelles propositions intégrant jusqu’à trois créneaux de 20 minutes en fin de période, uniquement s'il reste du temps après le travail écrit. Lien par thème et suivi de séance manuel. Migrations manuelles uniquement sur environnement isolé.
- [Suivi physique facultatif](physical-practice.md) : activation/désactivation séparée, format réglementaire, mesures brutes datées par épreuve et historique sans note ni prescription ; agenda personnel facultatif distinct (choix activité, date, durée, aperçu, confirmation, suivi manuel, versions immuables).
- [Bibliothèque de fiches](lesson-library.md) : catalogue candidat strictement publié, éditeur de versions corrigées et relecture admin par version, 62 fiches originales en brouillon : 19 voie classique (55 objectifs), 43 voie SPV (91 objectifs), couvrant 100 % du catalogue éditorial des deux voies. Aucune fiche publiée ni validation humaine simulée.
- À poursuivre : éventuelle progression sportive individualisée avec encadrement adapté, relecture et publication humaine qualifiée du corpus QCM et fiches, sujets d’examens blancs complets et barèmes organisateur, simulation orale IA si souhaitée, essai de charge 500 candidats. Pas de publication commerciale autorisée à ce stade.

## Audit de remise en prévisualisation — 31/12/2026

- Deux sujets blancs originaux complets, en brouillon privé dans la base de prévisualisation isolée : classique (26 lecture + 22 maths) et SPV (26 lecture + 50 spécialité couvrant les 38 chapitres). Les énoncés et corrigés de ces deux sujets ne sont pas dans le dépôt. Aucune publication ou relecture humaine simulée.
- Parcours de deux comptes synthétiques vérifiés : inscription, auto-positionnement, diagnostic objectif classique (57 questions, reprise), indisponibilité SPV assumée, programme approuvé respectant les disponibilités, QCM et idempotence, série de 15 minutes avec correction à la clôture, lectures des modules annales/oral/physique/fiches/sujets. Requêtes croisées entre comptes refusées ; les modules d'entraînement ne modifient pas le programme approuvé. Huit écrans sur mobile (390 px) consultés pour chaque voie, sans débordement horizontal ni erreur JavaScript non interceptée.
- Une série de 500 calculs de programme synthétiques en mémoire a vérifié la séparation des voies et les plafonds journaliers/hebdomadaires. Ceci ne mesure **pas** la capacité d'hébergement à 500 comptes actifs ; le test de charge réseau + base reste à faire dans un environnement isolé et budgété.
- Durcissement HTTP : toutes les routes applicatives candidat, QCM et administration utilisent une réponse JSON privée avec `Cache-Control: private, no-store`, y compris les refus et erreurs de validation. Le contrôle de régression couvre ces familles de routes. Authentification : la réponse de session Better Auth indique déjà `no-store`.
- La validation humaine et la publication des contenus, la capacité mesurée, le durcissement des limites de débit et l'autorisation explicite de la mise en production demeurent des portes de sortie. L'accompagnement physique et l'oral avec IA restent des extensions possibles, pas des fonctionnalités prétendument livrées.

## Conditions d'une ouverture de test à des candidats réels

- Garder le déploiement de prévisualisation et la base isolés ; la production n'est pas modifiée par les travaux de développement.
- Valider les 62 fiches et les QCM non publiés avec les rôles distincts et les compétences exigées par domaine. Pour la voie SPV, l'ouverture du diagnostic objectif dépend de la couverture publiée suffisante, pas de la couverture éditoriale.
- Vérifier les sujets d'examen et modalités de notation avant de présenter un entraînement comme examen blanc complet.
- Réaliser les tests de sécurité et parcours de bout en bout avec comptes de test, puis un test de capacité isolé et budgété avant une montée à 500 profils.
- Avant une mise en production, soumettre au propriétaire la portée, les migrations, le plan de retour arrière et la décision de publication ; aucune fusion ou action de production automatique.

## État historique du 19/12/2026

Ce document distingue les briques présentes dans le dépôt des parcours réellement reliés. « Implémenté » signifie que du code existe et qu'il est couvert par des tests appropriés ; cela ne signifie pas que le service distant est provisionné ni que la fonction est ouverte au public.

## Parcours candidat

| Élément | État du code | Limite actuelle |
|---|---|---|
| Inscription / connexion | Implémenté avec Better Auth ; écran dédié d'inscription ajouté | À vérifier sur un environnement Neon/Worker réel |
| Onboarding profil et préparation | Implémenté dans le dépôt : profil, voie, date cible et disponibilités sauvegardés ensemble dans Neon | Migration 0006, API, interface et tests CI PostgreSQL prêts ; restent à appliquer et tester sur un Neon de staging réel |
| Auto-positionnement initial | Diagnostic déclaratif par chapitre, distinct des résultats mesurés en QCM, sauvegardé et versionné dans Neon ; historique conservé | Ce n'est pas un test QCM objectif ni une preuve de maîtrise |
| Préparation du diagnostic QCM objectif | Contrôle serveur de couverture par chapitre et par voie, comptant les questions publiées et leur version courante | Seuil de deux questions distinctes par chapitre interne et provisoire ; questionnaire objectif encore à concevoir, valider et activer |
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
4. Préparation du diagnostic QCM objectif : contrôle de couverture implémenté ; le questionnaire objectif reste à concevoir, valider et activer.
5. Programme initial : génération, persistance, consultation et approbation/refus explicites implémentés ; reste le suivi d'exécution et l'adaptation hebdomadaire.
6. Étoffer et faire valider une première banque de questions sur les deux voies.
7. Finaliser le parcours d'entraînement et le tableau de bord de progression.
8. Relier les examens blancs de bout en bout.
9. Ouvrir un environnement de staging et effectuer les tests fonctionnels, sécurité et charge.

## Critère de sortie du premier jalon candidat

Un candidat doit pouvoir créer un compte, compléter son profil et sa préparation, faire un auto-positionnement, vérifier que la banque est prête pour un diagnostic QCM objectif, puis réaliser ce diagnostic lorsqu'il sera activé et recevoir une proposition de programme cohérente, l'approuver explicitement, réaliser des QCM, consulter sa progression et retrouver ses données après déconnexion/reconnexion. Ce parcours doit être testé de bout en bout sur un environnement de staging avant d'être présenté comme disponible.

Les étapes nécessitant des ressources externes (compte Cloudflare, base Neon de staging, secrets, domaine ou déploiement) restent bloquées tant que l'environnement n'est pas configuré et autorisé.

### Sujet blanc original complet (brouillon privé)
Premier sujet classique v1 : 26 questions documentaires, 22 mathématiques, deux parties de 60 min. Consultation éditoriale privée via /admin/sujets-blancs. Pas d'accès candidat, de validation fabriquée ni de publication ; voir [sujets blancs complets](full-mock-subjects.md).

### Relecture des sujets blancs (0020)
Deux étapes humaines, source puis pédagogie, décisions immuables par version. Refus motivé et correction nécessaire ; aucune publication, aucune validation fictive. Rencontre du rôle et de l’auteur contrôlée côté serveur et en base. Voir [sujets blancs complets](full-mock-subjects.md).

### Correction de sujet complet (0022)
Éditeur privé structuré, aperçu et création atomique vN+1 d’une révision réellement modifiée, validation stricte du contenu et auteur authentifié. Aucune reprise de relecture, aucune publication.

### Moteur des examens complets (0023)
Registre de publication privé (aucune activation), backend candidat, deux durées séparées, réponses multiples, expiration et résultat figé. Catalogue vide tant qu’aucun sujet original n’est réellement publié. Interface et publication administrative détaillées dans les sections suivantes.

### Interface des sujets originaux
Page candidat mobile, choix multiples avec confirmation serveur, chrono et reprise, dossier et navigation, remise explicite et historique corrigé fermé. Aucun sujet réel publié ; afficher les annales/séries en solution d'attente. La publication administrative requiert une décision humaine explicite.

### Publication et retrait (0024)
État réel par version, confirmation administrative après relectures, retrait motivé immuable sans retour automatique à la version précédente. Prévisualisation toujours sans publication réelle.

### Généralisation des examens originaux SPV (0025)
Modèle, moteur, interface et publication compatibles avec lecture + compétences équipier en deux fois 60 min, expertise SPV humaine qualifiée obligatoire en troisième étape. Aucun vrai sujet SPV importé dans cette tranche ; le classique et ses deux relectures restent inchangés.

### Références et signalements étendus (0026)
La référence exacte d'une version de QCM est désormais visible dans sa correction (y compris les contenus originaux sans lien externe). Les séries nouvelles conservent leurs références avec l'instantané, le diagnostic affiche les références après clôture, le sujet blanc affiche ses références après remise. Le signalement est accessible dès la question et dans le corrigé, sur les fiches, les annales, les thèmes d'oral et les règles sportives. Les retours sont privés, attachés à la version et à la voie vérifiées par le serveur ; le candidat retrouve son historique, les éditeurs disposent d'une file distincte et peuvent clôturer avec une réponse motivée, sans modifier ou publier automatiquement un contenu. Le processus de validation qualifiée reste distinct des signalements. Migration et attribution de privilèges sur la prévisualisation isolée avant livraison.

### Accès bêta aux contenus provisoires (0027)
Une autorisation explicite du propriétaire permet de diffuser des **versions exactes** de brouillons via le registre séparé `content_beta_releases`, sans enregistrer de relecture ou publication éditoriale. L'accès candidat authentifié respecte la voie active, exclut les brouillons non libérés, rejetés, remplacés, retirés ou promus. Les fiches et QCM provisoires sont accessibles dans `/candidat/contenus-provisoires`, clairement identifiés comme non relus par un expert, avec références et signalement par version. Le corrigé QCM n'est renvoyé qu'après sélection d'une option ; aucune tentative n'est ajoutée à la progression, au diagnostic ou au programme. Les QCM du corpus initial déjà diffusés affichent leur provenance originale et l'absence de relecture humaine documentée. Le registre prévoit aussi le type sujet blanc, dont le moteur bêta distinct reste à relier avant la mise en production.

### Examens blancs interactifs provisoires (0028)
Les deux sujets originaux non encore validés par un expert peuvent être diffusés par une autorisation bêta explicite et versionnée, sans aucun changement de statut éditorial. L'écran `/candidat/contenus-provisoires/sujets-blancs` utilise un moteur serveur de 60 minutes distinct des sessions validées, avec les mêmes contrôles de préparation/voie, réponses multiples, échéance, reprise, correction exacte et résultat figé. Les références du sujet et les explications sont accessibles seulement après clôture, le signalement est accessible dès chaque question. Un retrait empêche les nouveaux démarrages, sans écraser un résultat historique. Aucun résultat provisoire ne compte dans le diagnostic, le programme ou la maîtrise. Les publications et validations humaines restent distinctes et ne sont jamais simulées.
