# Dossier de passation — Himba API

**Référence auditée :** `ptijjo/himba-api`, branche `main`, commit `1adae076455b93a7a60bfd86cf2f2547d877d120`.  
**Date :** 10 décembre 2026. **Statut :** analyse statique des fichiers principaux via GitHub ; **sans** exécution des tests ni contrôle de l'infrastructure.

## État des lieux

Le dépôt contient une API NestJS fonctionnellement structurée : identité utilisateur, artiste/KYC, titres, albums, bibliothèque, écoutes, recommandations, achats Stripe et Hub2, notifications et back-office de modération. PostgreSQL/Prisma, Redis, Cloudflare R2 et Mailjet sont intégrés dans le code. L'application mobile et son éventuel back-office sont dans d'autres dépôts non étudiés.

`README.md` reste le template NestJS ; `.env.production.example` ne décrit qu'une **partie** des variables utiles ; aucun compose de développement n'était présent dans l'arborescence auditée. Le pack fournit un README adapté, un guide d'installation, une vue d'architecture, un inventaire de variables, un catalogue de routes, des notes de sécurité, un plan de déploiement, et un fichier d'environnement et compose **à valider**.

## Registre des points prioritaires

| Priorité | Sujet | Constat et action proposée |
|---|---|---|
| **P0** | Seeder admin au démarrage | `docker-entrypoint.sh` appelle `prisma/seed.ts`, qui met à jour le mot de passe/role d'un admin existant. Isoler la création initiale et rendre cette opération explicite. |
| **P0** | Secrets et accès | Lister les comptes tiers réels (Postgres, Redis, R2, Mailjet, Stripe, Hub2), transférer les droits individuellement et renouveler les secrets ; ne pas les committer. |
| **P1** | R2/KYC | Confirmer buckets, juridiction, restrictions d'accès et rétention des pièces d'identité ; tester la séparation du bucket privé. |
| **P1** | Paiements / webhooks | Tester en sandbox Stripe et Hub2 (signatures, doublons, timeout, remboursement/échec) et vérifier commission, conversion EUR/XOF et frais côté métier. |
| **P1** | Couplage avec mobile | Auditer immédiatement le second dépôt et créer une matrice DTO/routes/écrans et une recette bout en bout. |
| **P1** | Documentation et setup | Remplacer le README template et normaliser l'installation locale (pack fourni). |
| **P1** | CI et protections Git | Pas de workflow CI trouvé dans l'arborescence ; branche `main` retournée non protégée lors de la lecture GitHub. Ajouter revue PR + exécution tests/build, vérifier avec le propriétaire. |
| **P2** | Validation qualité | La configuration Jest impose 80 % de couverture, mais ce chiffre n'a pas été mesuré. Lancer unit, coverage, e2e, build et conserver rapports. |
| **P2** | Production | Documenter versions d'images, sauvegardes, rollback, surveillance, DNS et comptes techniques, actuellement non vérifiables depuis GitHub. |

## Checklist de remise au successeur

- [ ] Le nouveau développeur possède accès GitHub aux deux dépôts.
- [ ] Un clone neuf démarre sans information orale du cédant.
- [ ] Les configurations local, préproduction et production sont documentées et distinctes.
- [ ] Les secrets sont remis par coffre-fort et remplacés au besoin.
- [ ] Le successeur peut restaurer une sauvegarde **de test**, appliquer les migrations et se connecter avec un compte dédié.
- [ ] Les tests, build et scénario d'achat de bout en bout sont validés.
- [ ] La branche de release / la version réellement déployée est identifiée.
- [ ] Les accès aux fournisseurs, DNS, R2, Mailjet, Stripe, Hub2, hébergeur et aux consoles push sont attribués.
- [ ] Les tickets bugs/fonctionnalités et la priorité métier sont remis.
- [ ] Un responsable est identifié pour la sécurité, la modération et la conservation des données KYC.

## Questions à poser au propriétaire métier et à l'équipe d'origine

1. Quelle version/commit est aujourd'hui en production, en préproduction et sur les appareils de test ?
2. Où sont hébergés PostgreSQL, Redis et les buckets R2, et comment restaurer un incident ?
3. Stripe Connect et Hub2 sont-ils configurés en production ou uniquement en test/sandbox ?
4. Quelle est la politique de commission, frais, conversion EUR/XOF et rémunération des artistes ?
5. Quelle est la politique de vérification, accès, conservation et suppression des documents KYC ?
6. Existe-t-il un site d'administration distinct et quel dépôt contient son code ?
7. Quelles fonctionnalités sont acceptées, en cours, bloquées ou signalées comme bugs ?
8. Quels magasins d'applications, comptes Expo/EAS, certificats et systèmes de push sont utilisés ?
9. Qui est propriétaire du dépôt, des noms de domaine et des secrets après la passation ?

## Modalité de livraison recommandée

Créer une branche `docs/technical-handover` dans le dépôt API, copier les fichiers de ce pack **après relecture**, puis Pull Request vers `main`. Ne pas inclure de `.env` réel. La documentation inter-dépôts devra être complétée après l'analyse du repo mobile.
