# Sécurité, identité et données sensibles

## Mesures présentes dans le code

- `ValidationPipe` global : suppression / rejet des propriétés inconnues et transformation des DTO.
- `helmet()` avec options par environnement et désactivation de `x-powered-by`.
- Contrôle des secrets JWT et des origines CORS en production dans `assertProductionSecrets` (deux secrets distincts de 32+ caractères, absence de wildcard).
- Authentification JWT Bearer et guard global ; décorateurs `@Public()` et `@Roles()`.
- Authentification avec bcrypt et coût par défaut 14 (modifiable par `BCRYPT_ROUNDS`).
- Rate limiting global (`120` requêtes / minute dans `app.module.ts`) avec quota spécifique `auth` (`10` / minute), et réglages par route.
- Rafraîchissement/session et protection de certains compteurs avec Redis.
- Validation de signature pour les webhooks Stripe et Hub2.
- Protection des fichiers audio et d'identité à vérifier lors de l'audit d'accès média ; stockage KYC prévu dans un bucket privé.

Les mesures présentes ne remplacent pas un pentest, une revue d'autorisation par ID et des tests réels.

## Priorités de passation

1. **Réviser le seeder administrateur exécuté à chaque démarrage Docker.** Il peut réécrire le mot de passe d'un compte existant ; séparer son exécution du démarrage normal.
2. **Transférer et renouveler les secrets** : JWT, PostgreSQL, Redis, Mailjet, R2, Stripe, Hub2 et éventuels secrets CI/CD. Ne rien transmettre par commit ou messagerie non sécurisée.
3. **Protéger l'administration** : vérifier les décorateurs `@Roles()` de toutes les routes `/moderation/*` et les comptes autorisés.
4. **Auditer les droits médias** : streaming de titres payants, URLs signées, jetons de téléchargement, révocation, expiration.
5. **Isoler les documents KYC** : bucket privé, accès à durée limitée, chiffrement et politique de conservation/suppression à définir avec le responsable de traitement.
6. **Tester l'idempotence des webhooks** : rejouer Stripe/Hub2, ordres des événements, échecs, doublons, états transitoires.
7. **Vérifier la protection du dépôt GitHub** : dépôt public au moment de l'audit, `main` signalée non protégée ; faire valider la confidentialité et les droits par le propriétaire.
8. **Réduire l'exposition** : HTTPS, pare-feu, backups, logs sans secrets ni documents d'identité, surveillance et alertes.

## RGPD / données sensibles

Le code manipule des e-mails, historiques de connexion, préférences, achats, documents KYC et éventuellement numéros de téléphone liés au paiement. Une documentation de conformité ne peut pas être déduite du code seul : vérifier politique de confidentialité, durées de conservation, lieu d'hébergement, sous-traitants, suppression et accès aux données, transferts éventuels hors UE.

## Limites de l'audit

Les tests automatisés n'ont pas été exécutés, les credentials n'ont pas été inspectés, les droits Cloudflare/Stripe/Hub2 réels n'ont pas été vérifiés et aucun scan de vulnérabilité ou test d'intrusion n'a été réalisé. Cette note n'est pas un certificat de sécurité.
