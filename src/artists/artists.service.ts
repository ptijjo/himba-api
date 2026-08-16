import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Artist,
  ArtistKycDocType,
  ArtistKycMethod,
  ArtistKycStatus,
  UserRole,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from '../payments/payments.service';
import { StorageService } from '../storage/storage.service';
import { UsersService } from '../users/users.service';
import { RatingsService } from '../ratings/ratings.service';
import { BecomeArtistDto } from './dto/become-artist.dto';
import { UpdateArtistDto } from './dto/update-artist.dto';
import type Stripe from 'stripe';

export type ArtistMeResponse = {
  id: string;
  userId: string;
  displayName: string;
  bio: string | null;
  coverUrl: string | null;
  avatarUrl: string | null;
  stripeAccountId: string | null;
  kycStatus: ArtistKycStatus;
  kycMethod: ArtistKycMethod | null;
  kycRejectReason: string | null;
  manualKycSubmittedAt: Date | null;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  stripeRequirementsDue: string[];
  needsOnboarding: boolean;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class ArtistsService {
  private readonly apiPublicUrl: string;
  private readonly connectReturnUrl: string;
  private readonly connectRefreshUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly storage: StorageService,
    private readonly ratingsService: RatingsService,
    private readonly configService: ConfigService,
    @Inject(forwardRef(() => PaymentsService))
    private readonly paymentsService: PaymentsService,
  ) {
    this.apiPublicUrl = (
      this.configService.get<string>('API_PUBLIC_URL') ??
      'http://localhost:8989'
    ).replace(/\/$/, '');
    this.connectReturnUrl =
      this.configService.get<string>('STRIPE_CONNECT_RETURN_URL') ??
      `${this.apiPublicUrl}/artists/stripe/return`;
    this.connectRefreshUrl =
      this.configService.get<string>('STRIPE_CONNECT_REFRESH_URL') ??
      `${this.apiPublicUrl}/artists/stripe/refresh`;
  }

  /**
   * Devenir artiste (option A) :
   * 1. Créer Artist en KYC PENDING
   * 2. Ne pas passer en ARTIST tant que Stripe Connect n’a pas validé
   * 3. ADMIN conserve son rôle (peut uploader sans KYC)
   */
  async become(userId: string, dto: BecomeArtistDto): Promise<Artist> {
    const existing = await this.prisma.artist.findUnique({
      where: { userId },
    });
    if (existing) {
      throw new ConflictException('Profil artiste déjà créé');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    return this.prisma.artist.create({
      data: {
        userId,
        displayName: dto.displayName.trim(),
        bio: dto.bio,
        kycStatus: ArtistKycStatus.PENDING,
      },
    });
  }

  /**
   * Lien d’onboarding Stripe Connect (Accounts v2 + Account Link v2).
   * Marketplace Himba = compte recipient Express (transferts depuis la plateforme).
   */
  async createOnboardingLink(
    userId: string,
  ): Promise<{ onboardingUrl: string; stripeAccountId: string }> {
    this.assertHttpsConnectUrls();

    const artist = await this.prisma.artist.findUnique({
      where: { userId },
    });
    if (!artist) {
      throw new NotFoundException(
        'Profil artiste introuvable — utilise POST /artists/become d’abord',
      );
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    const stripe = this.paymentsService.getStripe();

    // 1. Compte Connect v2 (recipient + dashboard express) si premier onboarding
    let stripeAccountId = artist.stripeAccountId;
    if (!stripeAccountId) {
      const account = await stripe.v2.core.accounts.create({
        contact_email: user.email,
        display_name: artist.displayName,
        dashboard: 'express',
        identity: { country: 'FR' },
        defaults: {
          responsibilities: {
            fees_collector: 'application',
            losses_collector: 'application',
          },
        },
        configuration: {
          recipient: {
            capabilities: {
              stripe_balance: {
                stripe_transfers: { requested: true },
              },
            },
          },
        },
        metadata: {
          userId: user.id,
          artistId: artist.id,
        },
        include: ['configuration.recipient', 'identity', 'requirements'],
      });
      stripeAccountId = account.id;
      await this.prisma.artist.update({
        where: { id: artist.id },
        data: { stripeAccountId, kycMethod: ArtistKycMethod.STRIPE },
      });
    } else if (artist.kycMethod !== ArtistKycMethod.STRIPE) {
      await this.prisma.artist.update({
        where: { id: artist.id },
        data: { kycMethod: ArtistKycMethod.STRIPE },
      });
    }

    // 2. Account Link v2 (usage unique, HTTPS obligatoire)
    const link = await stripe.v2.core.accountLinks.create({
      account: stripeAccountId,
      use_case: {
        type: 'account_onboarding',
        account_onboarding: {
          configurations: ['recipient'],
          refresh_url: this.connectRefreshUrl,
          return_url: this.connectReturnUrl,
          collection_options: { fields: 'eventually_due' },
        },
      },
    });

    return {
      onboardingUrl: link.url,
      stripeAccountId,
    };
  }

  /** Account Links v2 exigent HTTPS même en test. */
  private assertHttpsConnectUrls(): void {
    for (const [label, url] of [
      ['STRIPE_CONNECT_RETURN_URL', this.connectReturnUrl],
      ['STRIPE_CONNECT_REFRESH_URL', this.connectRefreshUrl],
    ] as const) {
      if (!url.startsWith('https://')) {
        throw new BadRequestException(
          `${label} doit être en HTTPS (ex. https://himba.cellulenoire.fr/artists/stripe/return)`,
        );
      }
    }
  }

  /**
   * Sync KYC depuis un id de compte Connect (webhook v1 ou v2).
   * Source de vérité : capability recipient stripe_transfers (Accounts v2).
   */
  async syncStripeAccountById(stripeAccountId: string): Promise<void> {
    const stripe = this.paymentsService.getStripe();
    const account = await stripe.v2.core.accounts.retrieve(stripeAccountId, {
      include: ['configuration.recipient', 'identity', 'requirements'],
    });

    const transfersStatus =
      account.configuration?.recipient?.capabilities?.stripe_balance
        ?.stripe_transfers?.status ?? null;
    const transfersActive = transfersStatus === 'active';

    const requirementEntries = account.requirements?.entries ?? [];
    const currentlyDue = requirementEntries
      .filter((e) => e.minimum_deadline?.status === 'currently_due')
      .map((e) => e.description)
      .filter((s) => s.length > 0);

    const detailsSubmitted =
      transfersActive ||
      currentlyDue.length > 0 ||
      (account.applied_configurations?.includes('recipient') ?? false);

    await this.applyKycSync({
      stripeAccountId,
      detailsSubmitted,
      chargesEnabled: transfersActive,
      payoutsEnabled: transfersActive,
      currentlyDue,
    });
  }

  /**
   * Sync depuis webhook v1 `account.updated` (interop Accounts v2).
   * Apte = details_submitted && charges_enabled → VERIFIED + role ARTIST.
   */
  async syncStripeAccount(account: Stripe.Account): Promise<void> {
    const currentlyDue = account.requirements?.currently_due ?? [];
    const detailsSubmitted = account.details_submitted === true;
    const chargesEnabled = account.charges_enabled === true;
    const payoutsEnabled = account.payouts_enabled === true;

    await this.applyKycSync({
      stripeAccountId: account.id,
      detailsSubmitted,
      chargesEnabled,
      payoutsEnabled,
      currentlyDue,
    });
  }

  private async applyKycSync(params: {
    stripeAccountId: string;
    detailsSubmitted: boolean;
    chargesEnabled: boolean;
    payoutsEnabled: boolean;
    currentlyDue: string[];
  }): Promise<void> {
    const artist = await this.prisma.artist.findUnique({
      where: { stripeAccountId: params.stripeAccountId },
    });
    if (!artist) {
      return;
    }

    let kycStatus: ArtistKycStatus;
    if (params.detailsSubmitted && params.chargesEnabled) {
      kycStatus = ArtistKycStatus.VERIFIED;
    } else if (params.detailsSubmitted || params.currentlyDue.length > 0) {
      kycStatus = ArtistKycStatus.RESTRICTED;
    } else {
      kycStatus = ArtistKycStatus.PENDING;
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.artist.update({
        where: { id: artist.id },
        data: {
          kycStatus,
          chargesEnabled: params.chargesEnabled,
          payoutsEnabled: params.payoutsEnabled,
          detailsSubmitted: params.detailsSubmitted,
          stripeRequirementsDue: params.currentlyDue,
        },
      });

      if (kycStatus === ArtistKycStatus.VERIFIED) {
        const user = await tx.user.findUnique({
          where: { id: artist.userId },
        });
        if (user?.role === UserRole.LISTENER) {
          await tx.user.update({
            where: { id: artist.userId },
            data: { role: UserRole.ARTIST },
          });
        }
      }
    });
  }

  /**
   * Révocation Connect (account.application.deauthorized) :
   * remet PENDING et rétrograde ARTIST → LISTENER (ADMIN inchangé).
   */
  async handleConnectDeauthorized(stripeAccountId: string): Promise<void> {
    const artist = await this.prisma.artist.findUnique({
      where: { stripeAccountId },
    });
    if (!artist) {
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.artist.update({
        where: { id: artist.id },
        data: {
          stripeAccountId: null,
          kycStatus: ArtistKycStatus.PENDING,
          chargesEnabled: false,
          payoutsEnabled: false,
          detailsSubmitted: false,
          stripeRequirementsDue: [],
        },
      });
      const user = await tx.user.findUnique({ where: { id: artist.userId } });
      if (user?.role === UserRole.ARTIST) {
        await tx.user.update({
          where: { id: artist.userId },
          data: { role: UserRole.LISTENER },
        });
      }
    });
  }

  async findById(id: string, viewerUserId: string) {
    const artist = await this.prisma.artist.findUnique({
      where: { id },
      include: {
        user: { select: { avatarUrl: true } },
        _count: { select: { follows: true } },
      },
    });
    if (!artist) {
      throw new NotFoundException('Artiste introuvable');
    }
    const followingCount = await this.prisma.follow.count({
      where: { followerId: artist.userId },
    });
    const ratingSummary = await this.ratingsService.getSummary(
      { artistId: id },
      viewerUserId,
    );
    const { user, _count, stripeAccountId: _stripeAccountId, stripeRequirementsDue: _due, ...rest } =
      artist;
    return {
      id: rest.id,
      userId: rest.userId,
      displayName: rest.displayName,
      bio: rest.bio,
      coverUrl: this.storage.resolvePublicUrl(rest.coverUrl),
      avatarUrl: this.storage.resolvePublicUrl(user.avatarUrl),
      kycStatus: rest.kycStatus,
      createdAt: rest.createdAt,
      updatedAt: rest.updatedAt,
      followersCount: _count.follows,
      followingCount,
      ratingSummary,
    };
  }

  async findByUserId(userId: string): Promise<ArtistMeResponse | null> {
    const artist = await this.prisma.artist.findUnique({
      where: { userId },
      include: { user: { select: { avatarUrl: true } } },
    });
    if (!artist) {
      return null;
    }
    const { user, ...rest } = artist;
    return {
      ...rest,
      coverUrl: this.storage.resolvePublicUrl(rest.coverUrl),
      avatarUrl: this.storage.resolvePublicUrl(user.avatarUrl),
      needsOnboarding: rest.kycStatus !== ArtistKycStatus.VERIFIED,
    };
  }

  async update(
    artistId: string,
    actor: { id: string; role: UserRole },
    dto: UpdateArtistDto,
    cover?: Express.Multer.File,
  ) {
    const artist = await this.findById(artistId, actor.id);
    this.assertOwnerOrAdmin(artist, actor);

    const data: {
      displayName?: string;
      bio?: string | null;
      coverUrl?: string;
    } = {};
    if (dto.displayName !== undefined) {
      const trimmed = dto.displayName.trim();
      if (trimmed !== artist.displayName) {
        if (dto.acceptArtistTerms !== true) {
          throw new BadRequestException(
            'Tu dois accepter à nouveau les conditions artiste pour changer de nom',
          );
        }
        data.displayName = trimmed;
      }
    }
    if (dto.bio !== undefined) {
      data.bio = dto.bio;
    }
    if (cover) {
      const uploaded = await this.storage.uploadImage(
        cover,
        'cover',
        `artists/${artistId}`,
      );
      data.coverUrl = uploaded.publicUrl ?? `r2://${uploaded.objectKey}`;
    }

    return this.prisma.artist
      .update({
        where: { id: artistId },
        data,
      })
      .then(() => this.findById(artistId, actor.id));
  }

  assertOwnerOrAdmin(
    artist: { userId: string },
    actor: { id: string; role: UserRole },
  ): void {
    if (actor.role === UserRole.ADMIN) {
      return;
    }
    if (artist.userId !== actor.id) {
      throw new ForbiddenException('Artiste non propriétaire');
    }
  }

  /**
   * Choisir le canal KYC (Stripe diaspora vs manuel UEMOA).
   * Impossible si déjà VERIFIED.
   */
  async chooseKycMethod(
    userId: string,
    method: ArtistKycMethod,
  ): Promise<ArtistMeResponse> {
    const artist = await this.requireArtistByUser(userId);
    if (artist.kycStatus === ArtistKycStatus.VERIFIED) {
      throw new BadRequestException('KYC déjà validé');
    }
    await this.prisma.artist.update({
      where: { id: artist.id },
      data: {
        kycMethod: method,
        kycRejectReason: null,
      },
    });
    return (await this.findByUserId(userId))!;
  }

  /**
   * Upload / remplacement d’une pièce KYC manuel → bucket himba-kyc.
   * 1. Vérifier profil + méthode MANUAL
   * 2. Upload R2
   * 3. Upsert ArtistKycDocument (supprime l’ancien objet R2 si remplacé)
   */
  async uploadKycDocument(
    userId: string,
    docType: ArtistKycDocType,
    file: Express.Multer.File,
  ): Promise<{ docType: ArtistKycDocType; uploaded: true }> {
    const artist = await this.requireArtistByUser(userId);
    if (artist.kycStatus === ArtistKycStatus.VERIFIED) {
      throw new BadRequestException('KYC déjà validé');
    }
    if (
      artist.kycMethod &&
      artist.kycMethod !== ArtistKycMethod.MANUAL
    ) {
      throw new BadRequestException(
        'Canal KYC Stripe actif — utilise l’onboarding Stripe',
      );
    }

    if (!artist.kycMethod) {
      await this.prisma.artist.update({
        where: { id: artist.id },
        data: { kycMethod: ArtistKycMethod.MANUAL },
      });
    }

    const existing = await this.prisma.artistKycDocument.findUnique({
      where: {
        artistId_docType: { artistId: artist.id, docType },
      },
    });

    const uploaded = await this.storage.uploadKycDocument(
      file,
      artist.id,
      docType,
    );

    await this.prisma.artistKycDocument.upsert({
      where: {
        artistId_docType: { artistId: artist.id, docType },
      },
      create: {
        artistId: artist.id,
        docType,
        objectKey: uploaded.objectKey,
        mimeType: uploaded.mimeType,
      },
      update: {
        objectKey: uploaded.objectKey,
        mimeType: uploaded.mimeType,
      },
    });

    // Remise en PENDING si resoumission après rejet
    await this.prisma.artist.update({
      where: { id: artist.id },
      data: {
        kycStatus: ArtistKycStatus.PENDING,
        manualKycSubmittedAt: null,
        kycRejectReason: null,
        detailsSubmitted: false,
      },
    });

    if (existing?.objectKey && existing.objectKey !== uploaded.objectKey) {
      await this.storage.deleteKycObject(existing.objectKey).catch(() => undefined);
    }

    return { docType, uploaded: true };
  }

  /**
   * Soumettre le dossier manuel (ID_FRONT + SELFIE minimum).
   */
  async submitManualKyc(userId: string): Promise<ArtistMeResponse> {
    const artist = await this.requireArtistByUser(userId);
    if (artist.kycMethod !== ArtistKycMethod.MANUAL) {
      throw new BadRequestException('Choisis d’abord le KYC manuel');
    }
    if (artist.kycStatus === ArtistKycStatus.VERIFIED) {
      throw new BadRequestException('KYC déjà validé');
    }

    const docs = await this.prisma.artistKycDocument.findMany({
      where: { artistId: artist.id },
    });
    const types = new Set(docs.map((d) => d.docType));
    if (
      !types.has(ArtistKycDocType.ID_FRONT) ||
      !types.has(ArtistKycDocType.SELFIE)
    ) {
      throw new BadRequestException(
        'Documents requis : recto pièce d’identité + selfie',
      );
    }

    await this.prisma.artist.update({
      where: { id: artist.id },
      data: {
        manualKycSubmittedAt: new Date(),
        detailsSubmitted: true,
        kycStatus: ArtistKycStatus.PENDING,
        kycRejectReason: null,
      },
    });

    return (await this.findByUserId(userId))!;
  }

  /** Liste admin des dossiers manuels soumis. */
  async listManualKycForAdmin(status?: ArtistKycStatus) {
    const where = {
      kycMethod: ArtistKycMethod.MANUAL,
      manualKycSubmittedAt: { not: null },
      ...(status ? { kycStatus: status } : {}),
    };
    const rows = await this.prisma.artist.findMany({
      where,
      orderBy: { manualKycSubmittedAt: 'asc' },
      take: 50,
      select: {
        id: true,
        displayName: true,
        kycStatus: true,
        kycRejectReason: true,
        manualKycSubmittedAt: true,
        userId: true,
        user: { select: { email: true, username: true } },
        _count: { select: { kycDocuments: true } },
      },
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        displayName: r.displayName,
        kycStatus: r.kycStatus,
        kycRejectReason: r.kycRejectReason,
        manualKycSubmittedAt: r.manualKycSubmittedAt,
        userId: r.userId,
        email: r.user.email,
        username: r.user.username,
        documentsCount: r._count.kycDocuments,
      })),
    };
  }

  /** Détail admin + URLs signées courtes (pas de log des URLs). */
  async getManualKycForAdmin(artistId: string) {
    const artist = await this.prisma.artist.findUnique({
      where: { id: artistId },
      include: {
        kycDocuments: true,
        user: { select: { email: true, username: true } },
      },
    });
    if (!artist || artist.kycMethod !== ArtistKycMethod.MANUAL) {
      throw new NotFoundException('Dossier KYC manuel introuvable');
    }

    const documents = await Promise.all(
      artist.kycDocuments.map(async (doc) => ({
        docType: doc.docType,
        mimeType: doc.mimeType,
        createdAt: doc.createdAt,
        signedUrl: await this.storage.getKycSignedUrl(doc.objectKey),
      })),
    );

    return {
      id: artist.id,
      displayName: artist.displayName,
      kycStatus: artist.kycStatus,
      kycRejectReason: artist.kycRejectReason,
      manualKycSubmittedAt: artist.manualKycSubmittedAt,
      email: artist.user.email,
      username: artist.user.username,
      documents,
    };
  }

  /**
   * Admin valide le KYC manuel → VERIFIED + rôle ARTIST.
   */
  async approveManualKyc(artistId: string): Promise<void> {
    const artist = await this.prisma.artist.findUnique({
      where: { id: artistId },
    });
    if (!artist || artist.kycMethod !== ArtistKycMethod.MANUAL) {
      throw new NotFoundException('Dossier KYC manuel introuvable');
    }
    if (!artist.manualKycSubmittedAt) {
      throw new BadRequestException('Dossier non soumis');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.artist.update({
        where: { id: artistId },
        data: {
          kycStatus: ArtistKycStatus.VERIFIED,
          chargesEnabled: true,
          payoutsEnabled: true,
          detailsSubmitted: true,
          kycRejectReason: null,
        },
      });
      const user = await tx.user.findUnique({ where: { id: artist.userId } });
      if (user?.role === UserRole.LISTENER) {
        await tx.user.update({
          where: { id: artist.userId },
          data: { role: UserRole.ARTIST },
        });
      }
    });
  }

  /** Admin refuse le KYC manuel → RESTRICTED + motif. */
  async rejectManualKyc(artistId: string, reason: string): Promise<void> {
    const artist = await this.prisma.artist.findUnique({
      where: { id: artistId },
    });
    if (!artist || artist.kycMethod !== ArtistKycMethod.MANUAL) {
      throw new NotFoundException('Dossier KYC manuel introuvable');
    }

    await this.prisma.artist.update({
      where: { id: artistId },
      data: {
        kycStatus: ArtistKycStatus.RESTRICTED,
        kycRejectReason: reason.trim(),
        chargesEnabled: false,
        payoutsEnabled: false,
      },
    });
  }

  private async requireArtistByUser(userId: string): Promise<Artist> {
    const artist = await this.prisma.artist.findUnique({ where: { userId } });
    if (!artist) {
      throw new NotFoundException(
        'Profil artiste introuvable — utilise POST /artists/become d’abord',
      );
    }
    return artist;
  }
}
