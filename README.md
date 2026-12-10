# Himba — API de streaming musical

**Documentation de passation technique — 10 décembre 2026**  
**Dépôt :** https://github.com/ptijjo/himba-api  
**Branche étudiée :** `main` — commit `1adae076455b93a7a60bfd86cf2f2547d877d120`  
**Périmètre :** API backend uniquement. L'application mobile se trouve dans un dépôt distinct et n'a pas encore été auditée.

## Présentation

Himba est une plateforme de streaming et de vente de musique. L'API gère notamment les comptes auditeurs et artistes, les publications de titres et d'albums, la bibliothèque personnelle, les favoris et playlists, les lectures et recommandations, les achats, les notifications, le signalement et la modération. L'accès artiste est associé à un parcours de vérification d'identité (Stripe Connect ou manuel). Les paiements utilisent Stripe et Hub2 (Mobile Money).

> Les fonctionnalités décrites correspondent aux modules/contrôleurs présents dans le code ; elles ne sont **pas** toutes garanties fonctionnellement en production. La validation métier, les intégrations externes et les tests en environnement réel sont à effectuer pendant la passation.

## Stack identifiée

| Couche | Technologie |
|---|---|
| Serveur | Node.js, TypeScript, NestJS 11 |
| Base de données | PostgreSQL, Prisma 7.9 et adaptateur `@prisma/adapter-pg` |
| Sessions et données temporaires | Redis (`ioredis`) |
| Authentification | JWT access/refresh, Bearer Token, Passport, bcrypt |
| Fichiers audio/images/KYC | Cloudflare R2 via API S3 ; traitement d'images Sharp |
| Paiements | Stripe et Hub2 |
| E-mails transactionnels | Mailjet REST v3.1 |
| Notifications mobiles | Jetons appareil et API Expo Push |
| Documentation API | Swagger en environnement non-production |
| Tests | Jest / ts-jest / Supertest ; objectif de couverture 80 % configuré |
| Déploiement | Dockerfile multi-stage, compatible hébergement Docker/Coolify |

## Démarrage rapide (environnement de développement neuf)

Prérequis : **Node.js 22** et npm, Docker avec Docker Compose, une connexion réseau pour installer les paquets. Les médias, paiements et e-mails nécessitent des comptes tiers si l'on souhaite les tester.

```powershell
# Windows PowerShell
 git clone https://github.com/ptijjo/himba-api.git
 cd himba-api
 Copy-Item .env.example .env
 docker compose -f docker-compose.dev.yml up -d
 npm ci
 npx prisma generate
 npx prisma migrate dev
 npm run prisma:seed
 npm run start:dev
```

**Avant `prisma:seed`**, remplacer les secrets JWT et `SEEDER_PASSWORD` dans `.env`. Le seeder modifie un compte admin déjà existant portant le même e-mail ; n'utilisez jamais le seeder sur une base partagée sans en mesurer l'impact. Pour une première installation, `npm run prisma:seed` est facultatif si aucun compte administrateur n'est requis immédiatement. Les opérations multimédias échoueront tant que Cloudflare R2 n'aura pas été configuré ; certains modules imposent une configuration R2 au démarrage (voir guide d'installation).

En fonctionnement local :
- API : `http://localhost:8989`
- Vérification de vie : `GET http://localhost:8989/health`
- Swagger : `http://localhost:8989/docs` (uniquement hors production)

La configuration d'exemple `.env.example` et `docker-compose.dev.yml` fournie avec ce pack est une **proposition de développement**, à adapter puis vérifier ; elle ne figure pas dans le dépôt étudié.

## Parcours de lecture

1. [INSTALLATION](docs/INSTALLATION.md) — poste de développement et première connexion.
2. [ARCHITECTURE](docs/ARCHITECTURE.md) — découpage Nest et services externes.
3. [ENVIRONMENT](docs/ENVIRONMENT.md) — inventaire des variables sans divulguer de secrets.
4. [DATABASE](docs/DATABASE.md) — Prisma, migrations et seeders.
5. [API](docs/API.md) — familles de routes pour le mobile et l'administration.
6. [SECURITY](docs/SECURITY.md) — authentification, rôles, secrets, données sensibles.
7. [DEPLOYMENT](docs/DEPLOYMENT.md) — conteneurisation et checklist de mise en production.
8. [INTEGRATION_MOBILE](docs/INTEGRATION_MOBILE.md) — contrat à rapprocher du dépôt mobile.
9. [HANDOVER](docs/HANDOVER.md) — risques, questions ouvertes et recette de reprise.

## Scripts du projet

```bash
npm ci
npm run start:dev
npm run build
npm run start:prod
npm test
npm run test:cov
npm run test:e2e
npx prisma generate
npm run prisma:migrate
npm run prisma:seed
npm run prisma:studio
```

`npm run prisma:migrate` exécute `prisma migrate dev` (développement). Pour un déploiement non interactif, utiliser `npx prisma migrate deploy` après sauvegarde de la base.

## Important pour le successeur

Ce dépôt ne contient **pas** l'interface mobile. Ne pas modifier le format des DTO, routes, réponses d'authentification, règles d'accès média ou deep links sans une vérification simultanée dans le dépôt mobile. Les clés des services tiers, les accès serveurs, les sauvegardes et les procédures de rollback doivent être transférés par un canal sécurisé, séparément de GitHub.
