# Installation pour un nouveau développeur

## Prérequis

- Git ; Node.js **22** recommandé (cohérent avec le Dockerfile, image `node:22-bookworm-slim`) ; npm.
- Docker / Docker Compose pour la base PostgreSQL et Redis de développement.
- Pour les flux réels : accès Cloudflare R2, Mailjet, Stripe (test) et Hub2 (sandbox), chacun transmis séparément.
- Port HTTP API par défaut **8989**, PostgreSQL **5432**, Redis **6379**.

## Installer depuis zéro

```powershell
# 1. Cloner
 git clone https://github.com/ptijjo/himba-api.git
 cd himba-api

# 2. Créer .env à partir du modèle fourni
 Copy-Item .env.example .env

# 3. Démarrer les services locaux
 docker compose -f docker-compose.dev.yml up -d

# 4. Installer et générer Prisma
 npm ci
 npx prisma generate

# 5. Appliquer les migrations en développement
 npx prisma migrate dev

# 6. Initialiser éventuellement l'admin (après avoir rempli SEEDER_*)
 npm run prisma:seed

# 7. Démarrer l'API
 npm run start:dev
```

Sur macOS ou Linux : `cp .env.example .env`. La variable `DATABASE_URL` doit pointer sur la base de développement, **jamais** sur une base partagée ou de production.

Le compose fourni crée une base de test et un Redis local. Il ne reflète pas l'infrastructure actuelle de production. Il faut remplacer ses identifiants avant de le réutiliser hors d'un poste local.

## Générer deux secrets JWT distincts

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copier une valeur différente dans `JWT_SECRET` et `JWT_REFRESH_SECRET`. La production exige au moins 32 caractères et des valeurs différentes (contrôle au démarrage).

## Configuration R2 et Mailjet

Le service de stockage exige `CLOUDFLARE_R2_BUCKET_NAME` dès son instanciation ; il peut donc être nécessaire de fournir un nom factice local pour démarrer, **mais tout accès réel aux médias échouera** tant que les identifiants et endpoints R2 ne sont pas valides. Les tests de parcours utilisateur impliquant upload/stream ne doivent pas être considérés validés sans ces services.

En développement, Mailjet peut manquer : `MailService` journalise alors l'absence de configuration et ne transmet pas les e-mails. En production, la tentative d'envoi sans configuration lève une erreur. La vérification des e-mails doit être testée avec un fournisseur fonctionnel, ou avec une stratégie de tests isolés dédiée.

## Vérifications d'installation

```powershell
curl.exe http://localhost:8989/health
npm run build
npm test -- --runInBand
npm run test:cov -- --runInBand
npm run test:e2e -- --runInBand
```

Swagger : `http://localhost:8989/docs` en environnement autre que `production`.

Les tests n'ont **pas été exécutés** lors de la rédaction de ce dossier. Le prochain développeur doit noter leurs résultats et toute divergence avec ce guide.

## Problèmes fréquents

| Symptôme | Vérification |
|---|---|
| Prisma ne trouve pas les modèles générés | `npx prisma generate` après `npm ci` |
| Connexion PostgreSQL refusée | `docker compose -f docker-compose.dev.yml ps`, `DATABASE_URL`, port 5432 |
| Connexion Redis refusée | Redis doit être démarré ; vérifier `REDIS_HOST`, `REDIS_PORT`, mot de passe |
| JWT secret absent ou trop faible en production | Valeurs distinctes de 32+ caractères ; `NODE_ENV` |
| Échec upload R2 | Bucket, endpoint, credentials et autorisations ; KYC sur bucket privé |
| Aucun e-mail reçu | Identifiants Mailjet, expéditeur vérifié, environnement |
| Échec paiement | Clés d'environnement sandbox/test, signatures webhook, URLs publiques |
| Port déjà occupé | Ajuster `PORT` et config mobile correspondante |

**Ne pas lancer** `prisma migrate reset` sur une base qui contient des données utiles : cette commande détruit des données.
