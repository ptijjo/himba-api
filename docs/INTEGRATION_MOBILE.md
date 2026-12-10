# Intégration API ↔ application mobile — à compléter lors de l'audit du deuxième dépôt

Le dépôt mobile n'a pas encore été fourni. Cette page énumère **les contraintes backend observées**, non une description du code mobile.

## Contrats backend à prendre en compte

| Sujet | Contrat ou route backend | À vérifier dans le client mobile |
|---|---|---|
| URL API | `API_PUBLIC_URL` côté serveur, écoute `PORT` | URLs dev / test / production, variables build |
| Accès protégé | `Authorization: Bearer <access_token>` | Stockage chiffré, expiration, refresh, 401/403 |
| Refresh et logout | `/auth/refresh`, `/auth/logout` | Séquencement des appels et fermeture de session |
| Inscription | `/auth/register`, `/auth/verify-email` | Liens reçus par e-mail et retour dans l'app |
| KYC Stripe | `/artists/me/stripe/onboarding-link` | Ouverture navigateur et retour `himba://artist/kyc` |
| KYC manuel | `/artists/me/kyc/method`, `/documents`, `/submit` | Upload des pièces et traitement des erreurs |
| Catalogue | `/tracks`, `/albums`, `/recommendations` | Pagination, cache, dates, montants |
| Média | `/tracks/:id/stream`, `/tracks/:id/download` | Contrôle d'accès, URLs signées et player |
| Paiements | `/payments/*/intent`, Hub2 `/pay`, `/authenticate` | Statuts asynchrones et reprise après interruption |
| Notifications | `/devices/push-token`, `/notifications` | Permissions appareils, changement de token, logout |
| Modération | `POST /reports` | Motifs autorisés et retours d'état |

## Scénarios de recette transversale

1. Inscription → réception mail → vérification → connexion → accès au profil.
2. Connexion sur deux appareils → refresh → logout → révocation session.
3. Passage artiste → choix KYC → validation → première publication.
4. Upload couverture/audio → écoute → téléchargement selon droits d'accès.
5. Achat Stripe en mode test → webhook → accès débloqué → lecture.
6. Achat Hub2 en sandbox → callback asynchrone → accès débloqué.
7. Favori, playlist, suivi artiste → notification côté autre appareil.
8. Signalement → décision admin → notification utilisateur.
9. Perte réseau, timeout, retour arrière, suppression de compte / révocation.

La vérification de ces scénarios exige le deuxième dépôt et des environnements de tests, elle **n'a pas été effectuée**.

## À remplir après réception du deuxième dépôt

- Lien et SHA exact du dépôt mobile, stack et SDK.
- Nom des variables du mobile, stratégie d'environnement EAS/build.
- Navigation / deep link / Android App Links et iOS Universal Links.
- Modèles TypeScript client, écran par écran, et compatibilité DTO.
- Responsable de chaque fonctionnalité, matrice des dépendances API/mobile.
- Procédure de build Android/iOS, certificats, comptes stores et diffusion tests.
