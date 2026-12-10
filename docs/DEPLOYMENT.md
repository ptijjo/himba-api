# Déploiement et exploitation

## Docker existant

Le dépôt contient `Dockerfile` multi-stage et `docker-entrypoint.sh` :

- Image Node 22 Debian slim ; installation de dépendances et génération Prisma au build.
- Build NestJS ; runtime exposant le port `8989` et exécutant `node dist/main.js`.
- Healthcheck GET `/health`.
- `docker-entrypoint.sh` exécute **à chaque démarrage** `prisma migrate deploy` puis `tsx prisma/seed.ts` dès que `DATABASE_URL` existe.

**Risque opérationnel majeur :** le seeder réinitialise le hash d'un admin existant (`seedAdminUser`). Modifier ce comportement et tester sur environnement de préproduction avant une mise en production ; ne pas simplement supprimer des variables sans vérifier le besoin de seed initial.

## Exemple de build local

```bash
docker build -t himba-api:local .
```

Le démarrage du conteneur demande une base, Redis et les variables de configuration ; ne pas utiliser l'exemple `docker-compose.dev.yml` comme configuration de production.

## Checklist de production

- [ ] Environnement `NODE_ENV=production` et HTTPS public opérationnel.
- [ ] PostgreSQL + Redis persistants, sécurisés et sauvegardés ; test de restauration fait.
- [ ] Migrations contrôlées et sauvegarde avant migration.
- [ ] Seeder admin décorrélé du redémarrage et secret de seed retiré après création.
- [ ] Variables injectées par gestionnaire de secrets, non versionnées.
- [ ] `JWT_SECRET` et `JWT_REFRESH_SECRET` différents, forts et non partagés avec le mobile.
- [ ] `CORS_ORIGINS` liste explicite des origines web autorisées (pas `*`).
- [ ] R2 médias et R2 KYC privés correctement séparés, droits de bucket vérifiés.
- [ ] Stripe (test/live) et Hub2 (sandbox/live) configurés avec URLs webhook publiques ; signatures contrôlées.
- [ ] Mailjet émetteur validé et délivrabilité testée.
- [ ] Service de notifications Expo vérifié sur appareil physique.
- [ ] Logs, métriques, alertes, limites de stockage, rétention, supervision et rollback définis.
- [ ] Procédure de rotation des clés et révocation des accès remise au successeur.
- [ ] Contrôle des rôles de modération et retours KYC effectués.

## URLs d'intégration connues du code

- API publique : valeur `API_PUBLIC_URL`.
- KYC Stripe : `GET /artists/stripe/return` et `/artists/stripe/refresh` ; deep link mobile `himba://artist/kyc`.
- Stripe webhook : `POST /webhooks/stripe`.
- Hub2 webhook : `POST /webhooks/hub2`.
- Swagger : **désactivé en production** (selon `main.ts`).

Le fichier `.env.production.example` donne un exemple de domaine et d'URLs. Ces informations ne prouvent **pas** que ce domaine, ses DNS, son certificat, ses webhooks ou le déploiement soient actuellement opérationnels.

## Informations à remettre hors Git

- URL et modalités d'accès à l'hébergeur/Coolify, gestionnaires DNS, fournisseurs et stockage.
- Inventaire des environnements, numéros de versions déployées, volumes persistants, politique de sauvegardes.
- Accès API externes et documents contractuels sans exposer de secrets dans la documentation.
- Procédure de rollback application + base de données (migrations généralement non automatiquement réversibles).
