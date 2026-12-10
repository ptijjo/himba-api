# Base de données, schéma et migrations

## Prisma / PostgreSQL

Fichiers principaux : `prisma/schema.prisma`, `prisma.config.ts`, `prisma/migrations/`, `src/prisma/prisma.service.ts`.

Le client Prisma 7 est généré dans `src/generated/prisma` (`generator client`). L'accès PostgreSQL utilise un `Pool` et l'adaptateur `PrismaPg`. Le schéma est versionné avec les migrations SQL.

## Entités du schéma observées

| Domaine | Modèles |
|---|---|
| Comptes et sécurité | `User`, `LoginAttempt` |
| Artistes et identité | `Artist`, `ArtistKycDocument` |
| Catalogue | `Album`, `Track` |
| Écoute et bibliothèque | `Playlist`, `PlaylistTrack`, `Follow`, `Favorite`, `AlbumFavorite`, `Rating`, `PlayEvent` |
| Commerce | `Purchase`, `AlbumPurchase` |
| Notifications | `DevicePushToken`, `Notification` |
| Modération | `Report`, `ContentReview` |

Enums clés : `UserRole` (`LISTENER`, `ARTIST`, `ADMIN`), `UserStatus`, `ArtistKycStatus`, `ArtistKycMethod`, `PaymentProvider` (`STRIPE`, `HUB2`), `PaymentCurrency` (`EUR`, `XOF`), `TrackGenre`, statuts et motifs de signalements.

## Commandes

```bash
npx prisma generate
npm run prisma:migrate       # prisma migrate dev, DEV seulement
npx prisma migrate deploy   # Production / CI après sauvegarde
npm run prisma:seed
npx prisma studio
```

**Jamais** de `prisma db push` ou `prisma migrate reset` sur la base client sans procédure de changement et plan de retour arrière.

## Seeder — comportement à connaître absolument

`prisma/seed.ts` lit `SEEDER_EMAIL`, `SEEDER_PASSWORD`, `SEEDER_USERNAME` et `BCRYPT_ROUNDS`. `seedAdminUser()` :

1. Crée un administrateur s'il n'existe pas.
2. Si un utilisateur avec le même e-mail existe, **met à jour son hash de mot de passe**, force `role=ADMIN`, `status=ACTIVE` et confirme son email.
3. Si le pseudo est occupé par une autre adresse, l'opération échoue.

`docker-entrypoint.sh` lance `npx prisma migrate deploy` **puis** `npx tsx prisma/seed.ts` à chaque démarrage dès que `DATABASE_URL` est défini. Cela signifie qu'un redémarrage peut réinitialiser les identifiants de l'administrateur ! Prévoir une séparation `migrate`/`seed` et rendre le seeding explicite avant un transfert opérationnel, puis tester le comportement après modifications.

## Données de production

Organiser un transfert chiffré et contrôlé (dump de base, procédures, restrictions d'accès), établir l'inventaire des volumes, journaux et données personnelles. Le dépôt ne contient pas les données ni les accès à la base réelle. Ne pas copier des données utilisateurs ou pièces KYC sur un poste de développement sans base légale et protections adéquates.
