# Diagnostic initial — couverture par objectif pédagogique

## Pourquoi un contrôle par objectif

Un chapitre peut contenir plusieurs compétences distinctes. Un simple décompte de questions par chapitre peut donc afficher une couverture suffisante alors que toutes les questions portent sur la même compétence. Le blueprint contrôle maintenant chaque objectif pédagogique déclaré dans le catalogue de la voie active.

## Règle produit provisoire

- Chaque objectif pédagogique doit disposer d'au moins une question publiée.
- Seules les questions au statut `published` et dont la version correspond à `current_version` sont comptabilisées.
- Les brouillons, questions retirées, versions historiques et questions d'une autre voie ne contribuent pas à la couverture.
- Une question ne couvre que l'objectif auquel elle est rattachée.
- Les identifiants d'objectifs doivent être uniques dans le catalogue.

Cette règle est une règle de qualité éditoriale interne. Elle n'est ni une exigence officielle du concours, ni une garantie de validité psychométrique. Un diagnostic fiable nécessitera une banque plus large, une revue experte, une répartition équilibrée des difficultés et une analyse des résultats observés.

## Intégration livrée

- Le repository Neon agrège les questions publiées de la version courante par `learning_objective_id`, en plus du décompte historique par chapitre.
- Le service applique le blueprint au catalogue correspondant à la préparation active et à l'identité issue de la session authentifiée.
- L'API `GET /api/candidate/diagnostic/readiness` retourne la couverture par chapitre et par objectif.
- L'écran de préparation du diagnostic affiche les objectifs couverts et ceux qui restent à compléter.
- La disponibilité effective est vraie uniquement si le seuil par chapitre **et** le seuil par objectif sont tous deux atteints.
- L'API expose séparément `chapterReadinessReady` et `objectiveReadinessReady`, en plus du champ global `ready`.
- Les tests vérifient le filtrage sur la voie, le statut publié, la version courante et le périmètre du candidat.

## Limites

Le seuil d'une question publiée par objectif est un garde-fou éditorial interne, pas une validation psychométrique. L'écran mesure la disponibilité de la banque ; il ne lance pas encore le diagnostic interactif objectif. Aucun contenu n'est automatiquement publié.

## Pilotage éditorial — 31 décembre 2026

La banque éditoriale réelle (/admin) affiche par voie, domaine, chapitre et objectif :
- couverture publiée (version courante) ;
- objectifs non publiés avec au moins une question active en préparation ;
- objectifs sans question active.

Ces chiffres sont indépendants du filtre de statut et de la pagination. Les versions retirées ou historiques ne contribuent pas à la couverture. L'API est réservée aux rôles éditoriaux ; une question en préparation ne rend pas le diagnostic disponible.

Le lot SAP contient 30 questions originales, une par objectif des quinze chapitres, fondées sur les [références techniques nationales PSE de juillet 2026](https://www.securite-civile.interieur.gouv.fr/sites/securitecivile/files/medias/documents/2026-07/References-techniques-nationales-PSE_juillet-2026.pdf), avec la fiche et la page exactes. Avec les 12 brouillons de culture administrative existants, 42 brouillons couvrent 36 objectifs SPV. Importés **uniquement en base Preview isolée**, ils restent au statut brouillon, sans aucune validation préremplie. La couverture candidate ne change pas (15 objectifs publiés sur 91). Les 40 autres objectifs (incendie, opérations diverses, techniques opérationnelles) constituent le chantier suivant. Les questions opérationnelles et sanitaires doivent être relues et approuvées par un expert qualifié avant toute publication.

Export reproductible hors ligne des brouillons :

```sh
npx tsc --module commonjs --moduleResolution node --target ES2022 --skipLibCheck --esModuleInterop --outDir /tmp/spp-draft-build scripts/export-spv-drafts.ts
node /tmp/spp-draft-build/scripts/export-spv-drafts.js > /tmp/spv-draft-import.json
```

Le fichier contient `text` (requête SQL paramétrée) et `values` (JSON). Exécuter explicitement dans une transaction sur la seule base de prévisualisation choisie. L'import vérifie la structure et les liens au catalogue avant l'export, insère les versions/options/sources ensemble, ne crée aucune revue et ne met jamais à jour une clé stable déjà présente. Les clés existantes ne sont pas écrasées, y compris si elles ont été validées ou modifiées depuis un précédent import. Aucun déploiement ne lance automatiquement cet import ; aucune écriture en production n'est autorisée par cet export.

## Couverture opérationnelle complète en brouillon — 31 décembre 2026

Le nouveau lot ajoute 40 énoncés originaux pour les objectifs jusqu'alors sans question :
- incendie : 12, 6 chapitres ;
- opérations diverses : 12, 6 chapitres ;
- techniques opérationnelles : 16, 8 chapitres.

Les 82 brouillons techniques et administratifs couvrent ainsi 76 objectifs distincts, auxquels s'ajoutent les 15 objectifs de compréhension de texte. Toutes les questions restent en brouillon, sans revue expert fictive, et ne sont pas incluses dans les séances candidates. Le seuil éditorial ne suffira pas à garantir une couverture fiable après validation : l'ensemble doit être relu, les distracteurs affinés et la banque étoffée en variantes.

Les références sont attachées à chaque question, avec section et page pour les guides PDF. Sources principales : [GDO incendies de structures](https://www.securite-civile.interieur.gouv.fr/sites/securitecivile/files/medias/documents/2026-07/GDO-Interventions-Incendies-Structures.pdf), [GTO établissements et extinction](https://www.securite-civile.interieur.gouv.fr/sites/securitecivile/files/medias/documents/2026-07/GTO-Etablissement-Techniques-Extinction.pdf), [GTO sauvetages et mises en sécurité](https://www.securite-civile.interieur.gouv.fr/sites/securitecivile/files/medias/documents/2026-07/GTO-Sauvetages-Mise-En-Securite-V2.pdf), [GTO engagement en milieu vicié](https://www.securite-civile.interieur.gouv.fr/sites/securitecivile/files/medias/documents/2026-07/GTO-Engagement-Milieux-Vicies-V2.pdf), publications institutionnelles sur les inondations, retours d'expérience SDIS diffusés sur le PNRS de l'ENSOSP, consignes du gestionnaire GRDF, article L1424-2 du CGCT, et [IGN, lecture de carte](https://www.ign.fr/mag/apprendre-lire-une-carte-en-cinq-etapes). La portée locale des retours d'expérience est explicitée ; il ne s'agit pas de prescriptions opérationnelles universelles.
