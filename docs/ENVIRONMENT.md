# Variables d'environnement — Himba API

L'API lit `.env` via `ConfigModule.forRoot` (`src/app.module.ts`) et certaines commandes Prisma utilisent `dotenv/config`. Le dépôt étudié contient `.env.production.example`, mais **pas** de modèle local complet. Le présent pack fournit `.env.example` (sans secrets réels).

Les champs signalés « requis » sont nécessaires au démarrage ou à l'usage de la fonctionnalité, selon le cas. Le caractère optionnel peut dépendre de l'environnement et des chemins exécutés.

| Variable | Usage | Remarque |
|---|---|---|
| `NODE_ENV` | `development`, `test`, `production` | Active les contrôles de secrets et désactive Swagger en prod |
| `PORT` | Port HTTP | Défaut `8989` dans `src/main.ts` |
| `API_PUBLIC_URL` | URL publique de l'API | Liens de vérification / retours paiement |
| `DATABASE_URL` | Connexion PostgreSQL | Requise pour Prisma et seed |
| `REDIS_HOST`, `REDIS_PORT` | Accès Redis | Défauts `localhost`, `6379` |
| `REDIS_USERNAME`, `REDIS_PASSWORD` | Auth Redis | Si ACL / mot de passe configuré |
| `JWT_SECRET` | Signature access token | Requis ; 32+ caractères en prod |
| `JWT_REFRESH_SECRET` | Signature refresh token | Distinct du précédent |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Durées JWT | Défauts dans `src/auth/auth.service.ts` / module |
| `CORS_ORIGINS` | Origines web autorisées, séparées par virgules | Obligatoire et non `*` en prod ; ne régit pas les clients React Native natifs |
| `AUTH_MAX_SESSIONS` | Sessions simultanées | Réglage facultatif |
| `AUTH_LOGIN_MAX_ATTEMPTS` | Limite des échecs de connexion | Réglage facultatif |
| `AUTH_LOGIN_LOCKOUT_TTL_SEC` | Durée de blocage | Réglage facultatif |
| `EMAIL_VERIFY_TTL_HOURS` | Durée de lien de confirmation | Réglage facultatif |
| `RESET_PASSWORD_TTL_HOURS` | Durée du lien de réinitialisation | Réglage facultatif |
| `BCRYPT_ROUNDS` | Coût du hachage | Défaut 14 dans `resolveBcryptRounds` |
| `SEEDER_EMAIL`, `SEEDER_USERNAME`, `SEEDER_PASSWORD` | Compte admin initial | **Attention : réécrit le hash et rôle d'un admin existant** |
| `MJ_APIKEY_PUBLIC`, `MJ_APIKEY_PRIVATE` | API Mailjet | Secrets de fournisseur |
| `MAILJET_SENDER_EMAIL`, `MAILJET_SENDER_NAME` | Expéditeur transactionnel | Adresse vérifiée auprès du fournisseur |
| `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | Credentials S3 de R2 | Ne jamais committer |
| `CLOUDFLARE_R2_ENDPOINT` | Endpoint R2 médias | Forme `https://<account>.r2.cloudflarestorage.com` |
| `CLOUDFLARE_R2_BUCKET_NAME` | Bucket média | Requis par `StorageService` |
| `CLOUDFLARE_R2_PUBLIC_BASE_URL` | URL publique de lecture | À préciser selon le bucket/domaine |
| `CLOUDFLARE_R2_KYC_BUCKET_NAME` | Bucket privé KYC | Production : distinct et privé |
| `CLOUDFLARE_R2_KYC_ENDPOINT` | Endpoint de juridiction KYC | Peut être EU : `https://<account>.eu.r2.cloudflarestorage.com` |
| `SIGNED_URL_TTL_SECONDS` | Durée des URLs média signées | Réglage facultatif |
| `TRACK_PRICE_MIN`, `TRACK_PRICE_MAX` | Bornes de prix des titres | Facultatifs, valeurs par défaut dans les services |
| `ALBUM_TRACKS_MAX` | Limite de titres par album | Facultatif |
| `STRIPE_SECRET_KEY` | Clé serveur Stripe | Toujours secret |
| `STRIPE_WEBHOOK_SECRET` | Vérification des webhooks Stripe | Valeur `whsec_…` de la destination |
| `STRIPE_CONNECT_RETURN_URL`, `STRIPE_CONNECT_REFRESH_URL` | URLs d'onboarding artistes | Retours API publics |
| `HUB2_API_KEY`, `HUB2_MERCHANT_ID` | Paiements Hub2 | Credentials sandbox / production |
| `HUB2_ENVIRONMENT`, `HUB2_API_BASE_URL` | Endpoint Hub2 | `sandbox` par défaut, URL dans le code |
| `HUB2_WEBHOOK_SECRET` | Signature webhook Hub2 | Secret séparé |
| `HUB2_XOF_PER_EUR` | Conversion EUR → XOF | Paramètre métier, à valider avec le client |
| `HUB2_FEE_PERCENT` | Frais Hub2 | Paramètre métier, à valider |
| `PLATFORM_COMMISSION_PERCENT` | Commission plateforme | Paramètre métier, à valider |

## Sécurité

- Utiliser un `.env` local ignoré par Git, un coffre de secrets en production et **aucune valeur authentique** dans `.env.example`.
- `SEEDER_PASSWORD` n'est pas un secret à laisser actif indéfiniment : il peut être réutilisé à chaque redémarrage du conteneur.
- Ne pas réutiliser des credentials production pour les tests locaux ; séparer R2 KYC des médias publics.
- Les noms et les valeurs des variables de ce pack sont tirés de fichiers sélectionnés et de leurs dépendances ; vérifier tout nouvel usage de `process.env` avant la mise en service.
