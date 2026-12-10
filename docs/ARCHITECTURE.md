# Architecture technique

**Source :** `src/app.module.ts`, modules Nest sous `src/`, `prisma/schema.prisma`, `src/main.ts`.

## Vue d'ensemble

```mermaid
flowchart TD
  M[Application mobile — dépôt séparé] -->|HTTP / Bearer JWT| API[Himba API — NestJS]
  A[Outil d'administration — à identifier] -->|HTTP / Bearer JWT| API
  API --> AUTH[Auth / Users / Artists]
  API --> MUSIC[Tracks / Albums / Library / Playlists]
  API --> PAY[Payments / KYC]
  API --> MOD[Reports / Content moderation]
  AUTH --> PG[(PostgreSQL / Prisma)]
  MUSIC --> PG
  PAY --> PG
  MOD --> PG
  API --> REDIS[(Redis)]
  API --> R2[Cloudflare R2 — médias + documents KYC]
  API --> MJ[Mailjet — e-mails]
  API --> EXP[Expo Push — notifications]
  PAY --> STRIPE[Stripe / Connect]
  PAY --> HUB[Hub2 — Mobile Money]
```

Le client mobile n'a pas encore été inspecté : sa technologie, les écrans et le contrat exact d'authentification restent à confirmer.

## Organisation du code

```text
src/
  main.ts                     # Bootstrap, helmet, CORS, Swagger, DTO
  app.module.ts               # Composition des modules et guards globaux
  auth/                       # Inscription, login, refresh, sessions, vérification e-mail
  users/                      # Profils, modération des utilisateurs
  artists/                    # Profils d'artistes, onboarding et KYC
  albums/, tracks/            # Catalogue, création, publication, accès média
  library/, playlists/        # Suivis, favoris, playlists
  ratings/, plays/            # Notes et événements de lecture
  recommendations/            # Suggestions
  payments/                   # Stripe, Hub2, achats, webhooks
  notifications/              # Notifications et jetons push
  reports/                    # Signalements utilisateur
  content-moderation/         # Contrôles catalogue et décisions de modération
  storage/                    # Stockage R2 + URLs signées et contrôles de fichiers
  mail/                       # Mailjet
  prisma/, redis/             # Adaptateurs infrastructure
  common/                     # Pagination, argent, sécurité, cryptographie
  seed/                       # Logique de création/actualisation de l'admin
prisma/
  schema.prisma
  migrations/
  seed.ts
```

## Principaux flux

**Authentification :** une requête mobile porte un access token dans `Authorization: Bearer <token>` (`src/auth/strategies/jwt.strategy.ts`). Le guard JWT est global ; certaines routes publiques utilisent le décorateur `@Public()`. Les refresh tokens et mécanismes de sessions s'appuient sur Redis. Le profil de l'utilisateur est rechargé pour les requêtes authentifiées afin de tenir compte des changements de rôle/statut.

**Publication de musique :** un artiste passe par un processus KYC ; l'API gère les métadonnées des titres/albums dans PostgreSQL et les médias dans R2. L'accès aux fichiers audio utilise les routes `tracks/:id/stream` et `tracks/:id/download` ; vérifier leurs règles d'accès dans le service avant de modifier les URLs ou le lecteur mobile.

**Paiement :** l'utilisateur crée une intention d'achat de titre ou d'album ; les prestataires sont Stripe (EUR) et Hub2 (Mobile Money / XOF). Les webhooks `POST /webhooks/stripe` et `POST /webhooks/hub2` traitent les événements côté serveur. Les calculs financiers utilisent `Prisma.Decimal` et les helpers de `src/common/money/money.ts`, évitant les opérations monétaires en `number` flottant.

**KYC :** deux parcours sont définis par `ArtistKycMethod` : `STRIPE` et `MANUAL`. La voie manuelle stocke les documents dans un bucket R2 privé, avec consultation réservée à l'administration et URLs signées. Les décisions `VERIFIED`, `PENDING` ou `RESTRICTED` influent sur l'accès artiste.

**Modération :** gestion de signalements et contrôle du catalogue ; routes sous `moderation/`. Les rôles `LISTENER`, `ARTIST`, `ADMIN` sont définis dans Prisma. Les contrôleurs utilisent le décorateur `@Roles()` et le guard global.

## Principes observés

- NestJS modulaire : `controller` → `service` → Prisma / services externes.
- Validation globale `ValidationPipe` avec `whitelist`, `forbidNonWhitelisted`, `transform`.
- Sécurité globale : Helmet, CORS explicite, rate limiting, guards JWT/rôles.
- Swagger en développement seulement : `/docs`.
- Webhooks : conservation des octets du `rawBody` pour validation de signature.
- Les tests `*.spec.ts` se trouvent à proximité des services et contrôleurs.

## Points de couplage à documenter avec le dépôt mobile

- URL de base et environnements dev / staging / prod.
- Schéma de stockage et rotation des tokens ; comportement en cas de 401 / 403.
- Modèles des DTO et sérialisation des prix et dates.
- Uploads multipart, tailles et types MIME, et téléchargement/streaming.
- Retours Stripe Connect et deep link `himba://artist/kyc`.
- Gestion des notifications push et des autorisations système.
- Écran de paiement Stripe/Hub2 et traitement des états asynchrones.
