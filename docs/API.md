# Cartographie des endpoints HTTP

**Source :** décorateurs `@Controller`, `@Get`, `@Post`, `@Patch`, `@Delete` et `@Put` des fichiers `src/**/*.controller.ts` (branche inspectée). Les chemins relatifs ci-dessous sont montés à la racine ; aucun `setGlobalPrefix` n'a été identifié dans `src/main.ts`.

> Cette liste représente la **surface des routes identifiée**, pas une spécification complète de DTO, permissions, statuts HTTP ou réponses. Utiliser les contrôleurs/DTO et Swagger (`/docs` hors production) comme référence pour implémenter les clients.

| Domaine | Exemples de routes identifiées |
|---|---|
| Santé | `GET /health` |
| Authentification | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/verify-email`, `GET /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/change-password`, `GET /auth/sessions`, `GET /auth/login-history`, `DELETE /auth/sessions/:sessionId` |
| Utilisateurs | `GET /users/me`, `PATCH /users/me`, `GET /users/:id/public`, `GET /users/:id/playlists`, `GET /users/:id/follows` |
| Artistes | `POST /artists/become`, `GET /artists/me`, `GET /artists/:id`, `PATCH /artists/:id`, `POST /artists/me/stripe/onboarding-link`, `GET /artists/stripe/return`, `GET /artists/stripe/refresh` |
| KYC manuel | `POST /artists/me/kyc/method`, `POST /artists/me/kyc/documents`, `POST /artists/me/kyc/submit` |
| Titres | `GET /tracks`, `GET /tracks/:id`, `GET /tracks/genres`, `POST /tracks`, `PATCH /tracks/:id`, `DELETE /tracks/:id`, `GET /tracks/:id/stream`, `GET /tracks/:id/download` |
| Albums | `GET /albums`, `GET /albums/:id`, `POST /albums`, `PATCH /albums/:id`, `DELETE /albums/:id`, `POST /albums/:id/tracks`, `DELETE /albums/:id/tracks/:trackId` |
| Bibliothèque | `GET /library/follows`, `POST /library/follows/:artistId`, `DELETE /library/follows/:artistId`, mêmes groupes `/library/favorites/:trackId` et `/library/album-favorites/:albumId` |
| Playlists | `GET /playlists`, `GET /playlists/:id`, `POST /playlists`, `PATCH /playlists/:id`, `DELETE /playlists/:id`, `POST /playlists/:id/tracks`, `DELETE /playlists/:id/tracks/:trackId` |
| Écoutes, avis, suggestions | `POST /plays`, `PUT /ratings`, `GET /recommendations` |
| Achats Stripe | `GET /payments/purchases`, `POST /payments/tracks/:trackId/intent`, `POST /payments/albums/:albumId/intent` |
| Achats Hub2 | `POST /payments/tracks/:trackId/hub2/intent`, `POST /payments/albums/:albumId/hub2/intent`, `POST /payments/hub2/intents/:intentId/pay`, `POST /payments/hub2/intents/:intentId/authenticate` |
| Webhooks | `POST /webhooks/stripe`, `POST /webhooks/hub2` |
| Notifications | `POST /devices/push-token`, `DELETE /devices/push-token`, `GET /notifications`, `PATCH /notifications/read-all`, `PATCH /notifications/:id/read`, `DELETE /notifications/:id`, `DELETE /notifications/all` |
| Signalements | `POST /reports`, `GET /moderation/reports`, `PATCH /moderation/reports/:id` |
| Administration | `/moderation/users/*`, `/moderation/security`, `/moderation/login-attempts`, `/moderation/login-locks`, `/moderation/login-unlock`, `/moderation/content/*`, `/moderation/artists/*/kyc`, `/moderation/sales*` |

## Contrat d'authentification

Le guard Jwt utilise l'en-tête HTTP :

```http
Authorization: Bearer <access_token>
```

La stratégie `JwtStrategy` contrôle notamment l'existence du compte et son statut `BANNED`. Les échanges de refresh sont définis dans `src/auth/dto/refresh.dto.ts` et `src/auth/auth.controller.ts`. Le dépôt mobile devra confirmer le stockage sécurisé des tokens, la gestion d'expiration et la déconnexion.

## Téléversement et média

Les controllers `tracks`, `albums`, `artists`, `users`, `artists-kyc` utilisent des interceptors multipart pour différents fichiers. Se référer à leurs champs de formulaire ; ne pas supposer que toutes les requêtes sont JSON. Dans `storage.constants.ts`, limites des fichiers : image 5 MiB, audio 50 MiB, pièce KYC 10 MiB. Formats permis : JPEG/PNG/WebP pour image, AAC/M4A/MP3 pour audio, JPEG/PNG/PDF pour KYC. L'API effectue des contrôles côté serveur ; les déclarations MIME du client ne suffisent pas.

## Webhooks

Les signatures doivent être validées à partir des octets JSON d'origine : `rawBody` est sauvegardé par le middleware JSON de `src/main.ts`. Pour Stripe, header `stripe-signature` ; pour Hub2, `HUB2-Signature`. Ne pas remplacer le body parser sans conserver ce comportement.

## Vérifier automatiquement les endpoints

Le développeur peut lancer le serveur local et comparer la surface de Swagger `/docs` aux DTOs, puis créer une collection Postman/Bruno versionnée si le client le demande. Une couverture de test E2E exhaustive par route n'est **pas** attestée par cet audit.
