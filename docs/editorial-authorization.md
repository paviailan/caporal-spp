# Autorisations éditoriales côté serveur

Statut : politique métier et orchestration transactionnelle couvertes par tests unitaires ; pas encore reliées à Supabase Auth ni à un dépôt PostgreSQL réel.

## Principe

Le rôle d'un utilisateur ne vient jamais du navigateur. Le service authorizeEditorialAction reçoit l'identifiant provenant de la session Auth validée par le serveur, puis demande les rôles au dépôt privé EditorialAuthorizationRepository.

L'implémentation future de ce dépôt devra :
- interroger user_roles côté serveur uniquement ;
- ne jamais exposer de clé privilégiée au navigateur ;
- ne pas accepter de rôles provenant du corps JSON, des paramètres URL ou de métadonnées utilisateur modifiables ;
- renvoyer les rôles affectés à cet identifiant Auth, avec un résultat transactionnel/cohérent avec l'action exécutée.

## Matrice de permissions

| Action | Candidat | Éditeur | Expert validateur | Administrateur |
|---|---:|---:|---:|---:|
| Lire la file de signalements | Non | Oui | Oui | Oui |
| Passer un signalement en revue | Non | Oui | Non | Oui |
| Résoudre sans changement / rejeter / doublon | Non | Oui | Non | Oui |
| Corriger une question (nouvelle version) | Non | Oui | Non | Oui |
| Suspendre une question | Non | Non | Non | Oui |
| Valider une source | Non | Oui | Non | Oui |
| Valider pédagogiquement | Non | Oui | Non | Oui |
| Valider l'expertise | Non | Non | Oui | Oui |
| Publier une question | Non | Non | Non | Oui |
| Gérer les rôles | Non | Non | Non | Oui |

Les droits cumulés sont explicites : un utilisateur qui possède plusieurs rôles bénéficie de l'union des autorisations associées. Un rôle inconnu ou dupliqué renvoie un refus fermé, au lieu d'être ignoré.

## Garanties et limites

- La liste d'actions est une union TypeScript fermée et revérifiée à l'exécution.
- L'identifiant d'utilisateur est validé avant tout appel au dépôt.
- Le dépôt de rôles est interrogé uniquement avec l'identifiant Auth fourni au service.
- Les rôles candidate, editor, expert_validator et admin sont les seuls acceptés.
- Le service ne réalise pas lui-même l'authentification : son appelant doit fournir un identifiant issu d'une session Auth validée.
- Le service éditorial orchestre la vérification des rôles, la lecture du signalement et de la question, la mise à jour conditionnelle, puis l'événement d'audit dans une transaction fournie par le dépôt.
- Le dépôt doit garantir l'atomicité et appliquer les conditions de version/statut en SQL ; une simple implémentation en mémoire ne constitue pas une protection contre les accès concurrents.
- Le service ne remplace ni les transactions SQL, ni les contraintes, ni RLS. L'action métier devra être exécutée dans le même périmètre de confiance que la vérification des rôles, avec une revalidation adaptée pour éviter une révocation concurrente.
- Aucune route HTTP ni interface d'administration n'est connectée à ce stade. Le dépôt transactionnel reste une interface à implémenter.

## Tests

La suite couvre les permissions positives et négatives, les cumuls de rôles, l'interdiction de publication/suspension pour un éditeur, l'isolation du rôle expert, les rôles inconnus/dupliqués, les identifiants invalides, le fait que les rôles ne sont pas fournis par le client, les résolutions transactionnelles, les mises à jour conditionnelles et la journalisation des événements.
