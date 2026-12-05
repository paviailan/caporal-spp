# Tableau de bord de progression candidat

Le tableau de bord présente les indicateurs calculés par `buildLearningProgress` : volume de réponses valides, réussite globale, tendance, maîtrise et confiance par chapitre, catégories d'erreurs déclarées, révisions dues et historique récent.

La démonstration utilise exclusivement des tentatives synthétiques créées côté serveur au rendu de la page. Aucun compte, aucune tentative réelle et aucune donnée privée ne sont consultés. Les données affichées sont explicitement signalées comme fictives.

Les erreurs sont des catégories auto-déclarées par le candidat après une réponse incorrecte ; elles ne sont pas présentées comme un diagnostic automatique. Les révisions affichées proviennent des dates calculées par l'évaluation de maîtrise. Les seuils de tendance et de maîtrise restent provisoires.

La page est une présentation UI, pas encore un espace connecté. La future version réelle devra charger les tentatives du candidat authentifié côté serveur, filtrer strictement par utilisateur et parcours, appliquer RLS, paginer l'historique, et ne jamais exposer les réponses correctes avant validation d'une tentative.


## Démonstration de la décision adaptative

La page candidat inclut également une simulation de proposition de révision. Elle réutilise le moteur métier déterministe pour afficher les chapitres à retravailler, les raisons, les durées et le temps disponible. Le visiteur peut tout accepter, valider une sélection ou refuser la proposition.

Cette interaction est strictement locale et temporaire : elle n'appelle aucune API, ne crée aucun compte et n'enregistre aucun changement. Le refus conserve les tâches initiales dans la simulation. La validation partielle n'ajoute que les révisions sélectionnées. La démonstration n'est pas encore un workflow de compte candidat connecté.
