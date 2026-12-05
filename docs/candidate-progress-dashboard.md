# Tableau de bord de progression candidat

Le tableau de bord présente les indicateurs calculés par `buildLearningProgress` : volume de réponses valides, réussite globale, tendance, maîtrise et confiance par chapitre, catégories d'erreurs déclarées, révisions dues et historique récent.

La démonstration utilise exclusivement des tentatives synthétiques créées côté serveur au rendu de la page. Aucun compte, aucune tentative réelle et aucune donnée privée ne sont consultés. Les données affichées sont explicitement signalées comme fictives.

Les erreurs sont des catégories auto-déclarées par le candidat après une réponse incorrecte ; elles ne sont pas présentées comme un diagnostic automatique. Les révisions affichées proviennent des dates calculées par l'évaluation de maîtrise. Les seuils de tendance et de maîtrise restent provisoires.

La page est une présentation UI, pas encore un espace connecté. La future version réelle devra charger les tentatives du candidat authentifié côté serveur, filtrer strictement par utilisateur et parcours, appliquer RLS, paginer l'historique, et ne jamais exposer les réponses correctes avant validation d'une tentative.
