import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ArtistsService } from '../artists/artists.service';
import { mockConfigServiceProvider } from '../test/mocks/config.mock';
import {
  createMockPrismaService,
  mockPrismaServiceProvider,
  MockPrismaService,
} from '../test/mocks/prisma.mock';
import { PaymentsService } from './payments.service';
import { Hub2Client } from './hub2.client';

describe('PaymentsService', () => {
  let service: PaymentsService;
  let prisma: MockPrismaService;
  let paymentIntentsCreate: jest.Mock;
  let constructEvent: jest.Mock;
  let hub2: {
    createPaymentIntent: jest.Mock;
    attemptMobileMoneyPayment: jest.Mock;
    authenticatePayment: jest.Mock;
    verifyWebhookSignature: jest.Mock;
    isConfigured: jest.Mock;
  };
  let artistsService: {
    syncStripeAccount: jest.Mock;
    syncStripeAccountById: jest.Mock;
    handleConnectDeauthorized: jest.Mock;
  };

  beforeEach(async () => {
    prisma = createMockPrismaService();
    paymentIntentsCreate = jest.fn();
    constructEvent = jest.fn();
    hub2 = {
      createPaymentIntent: jest.fn(),
      attemptMobileMoneyPayment: jest.fn(),
      authenticatePayment: jest.fn(),
      verifyWebhookSignature: jest.fn(),
      isConfigured: jest.fn().mockReturnValue(true),
    };
    artistsService = {
      syncStripeAccount: jest.fn(),
      syncStripeAccountById: jest.fn(),
      handleConnectDeauthorized: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        mockPrismaServiceProvider(prisma),
        mockConfigServiceProvider({
          PLATFORM_COMMISSION_PERCENT: 10,
          STRIPE_SECRET_KEY: 'sk_test_x',
          STRIPE_WEBHOOK_SECRET: 'whsec_x',
          HUB2_XOF_PER_EUR: 656,
          HUB2_FEE_PERCENT: 2,
        }),
        { provide: ArtistsService, useValue: artistsService },
        { provide: Hub2Client, useValue: hub2 },
      ],
    }).compile();

    service = module.get(PaymentsService);
    const stripe = service.getStripe();
    stripe.paymentIntents.create = paymentIntentsCreate;
    stripe.webhooks.constructEvent = constructEvent as never;
  });

  it('refuse intent sur titre gratuit', async () => {
    prisma.track.findUnique.mockResolvedValue({
      id: 't1',
      price: null,
    });
    await expect(
      service.createTrackPaymentIntent('u1', 't1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuse intent si déjà acheté', async () => {
    prisma.track.findUnique.mockResolvedValue({
      id: 't1',
      price: 5,
    });
    prisma.purchase.findUnique.mockResolvedValue({ id: 'p1' });
    await expect(
      service.createTrackPaymentIntent('u1', 't1'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('crée un PaymentIntent', async () => {
    prisma.track.findUnique.mockResolvedValue({
      id: 't1',
      price: 5,
    });
    prisma.purchase.findUnique.mockResolvedValue(null);
    paymentIntentsCreate.mockResolvedValue({
      id: 'pi_1',
      client_secret: 'sec',
    });

    await expect(
      service.createTrackPaymentIntent('u1', 't1'),
    ).resolves.toMatchObject({
      clientSecret: 'sec',
      amount: '5.00',
    });
    expect(paymentIntentsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 500,
        payment_method_types: ['card'],
      }),
    );
  });

  it('webhook crée Purchase avec commission snapshot', async () => {
    constructEvent.mockReturnValue({
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_1',
          amount: 1000,
          metadata: {
            userId: 'u1',
            trackId: 't1',
            amount: '10.00',
          },
        },
      },
    });
    prisma.purchase.findUnique.mockResolvedValue(null);
    prisma.purchase.create.mockResolvedValue({ id: 'p1' });

    await service.handleWebhook(Buffer.from('{}'), 'sig');

    expect(prisma.purchase.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'u1',
        trackId: 't1',
        platformCommissionPercent: 10,
        stripePaymentId: 'pi_1',
      }),
    });
  });

  it('webhook idempotent si stripePaymentId déjà présent', async () => {
    constructEvent.mockReturnValue({
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_1',
          metadata: { userId: 'u1', trackId: 't1', amount: '1.00' },
        },
      },
    });
    prisma.purchase.findUnique.mockResolvedValueOnce({ id: 'existing' });

    await service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(prisma.purchase.create).not.toHaveBeenCalled();
  });

  it('computeArtistAmount applique la commission', () => {
    expect(service.computeArtistAmount(10)).toEqual({
      platformCommissionPercent: 10,
      artistAmount: '9.00',
    });
  });

  it('intent titre introuvable', async () => {
    prisma.track.findUnique.mockResolvedValue(null);
    await expect(
      service.createTrackPaymentIntent('u1', 'missing'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('webhook ignore autres events + metadata incomplète + déjà owned', async () => {
    constructEvent.mockReturnValueOnce({ type: 'charge.succeeded', data: {} });
    await service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(prisma.purchase.create).not.toHaveBeenCalled();

    constructEvent.mockReturnValueOnce({
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_2', amount: 100, metadata: {} } },
    });
    await expect(
      service.handleWebhook(Buffer.from('{}'), 'sig'),
    ).rejects.toBeInstanceOf(BadRequestException);

    constructEvent.mockReturnValueOnce({
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_3',
          amount: 100,
          metadata: { userId: 'u1', trackId: 't1', amount: '1.00' },
        },
      },
    });
    prisma.purchase.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'owned' });
    await service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(prisma.purchase.create).not.toHaveBeenCalled();
  });

  it('webhook signature invalide', async () => {
    constructEvent.mockImplementation(() => {
      throw new Error('bad sig');
    });
    await expect(
      service.handleWebhook(Buffer.from('{}'), 'sig'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('webhook refuse sans secret configuré', async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        mockPrismaServiceProvider(prisma),
        mockConfigServiceProvider({
          PLATFORM_COMMISSION_PERCENT: 0,
          STRIPE_SECRET_KEY: 'sk_test_x',
          STRIPE_WEBHOOK_SECRET: '',
        }),
        { provide: ArtistsService, useValue: artistsService },
        { provide: Hub2Client, useValue: hub2 },
      ],
    }).compile();
    const bare = module.get(PaymentsService);
    await expect(
      bare.handleWebhook(Buffer.from('{}'), 'sig'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('webhook account.updated délègue au sync KYC artiste', async () => {
    const account = {
      id: 'acct_1',
      details_submitted: true,
      charges_enabled: true,
    };
    constructEvent.mockReturnValue({
      type: 'account.updated',
      data: { object: account },
    });

    await service.handleWebhook(Buffer.from('{}'), 'sig');

    expect(artistsService.syncStripeAccount).toHaveBeenCalledWith(account);
    expect(prisma.purchase.create).not.toHaveBeenCalled();
  });

  it('webhook v2 requirements.updated délègue syncById', async () => {
    constructEvent.mockReturnValue({
      type: 'v2.core.account[requirements].updated',
      related_object: { id: 'acct_v2', type: 'v2.core.account' },
      data: { object: { id: 'acct_v2' } },
    });

    await service.handleWebhook(Buffer.from('{}'), 'sig');

    expect(artistsService.syncStripeAccountById).toHaveBeenCalledWith(
      'acct_v2',
    );
  });

  it('webhook account.application.deauthorized délègue', async () => {
    constructEvent.mockReturnValue({
      type: 'account.application.deauthorized',
      account: 'acct_1',
      data: { object: { id: 'acct_1' } },
    });

    await service.handleWebhook(Buffer.from('{}'), 'sig');

    expect(artistsService.handleConnectDeauthorized).toHaveBeenCalledWith(
      'acct_1',
    );
  });

  it('crée un PaymentIntent album', async () => {
    prisma.album.findUnique.mockResolvedValue({
      id: 'alb-1',
      price: 19.99,
    });
    prisma.albumPurchase.findUnique.mockResolvedValue(null);
    paymentIntentsCreate.mockResolvedValue({
      id: 'pi_alb',
      client_secret: 'sec_alb',
    });

    await expect(
      service.createAlbumPaymentIntent('u1', 'alb-1'),
    ).resolves.toMatchObject({
      clientSecret: 'sec_alb',
      amount: '19.99',
      kind: 'album',
    });
  });

  it('refuse intent album non vendu / déjà acheté', async () => {
    prisma.album.findUnique.mockResolvedValue({
      id: 'alb-1',
      price: null,
    });
    await expect(
      service.createAlbumPaymentIntent('u1', 'alb-1'),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.album.findUnique.mockResolvedValue({
      id: 'alb-1',
      price: 5,
    });
    prisma.albumPurchase.findUnique.mockResolvedValue({ id: 'ap1' });
    await expect(
      service.createAlbumPaymentIntent('u1', 'alb-1'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('webhook crée AlbumPurchase avec commission', async () => {
    constructEvent.mockReturnValue({
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_alb',
          amount: 2000,
          metadata: {
            kind: 'album',
            userId: 'u1',
            albumId: 'alb-1',
            amount: '20.00',
          },
        },
      },
    });
    prisma.albumPurchase.findUnique.mockResolvedValue(null);
    prisma.albumPurchase.create.mockResolvedValue({ id: 'ap1' });

    await service.handleWebhook(Buffer.from('{}'), 'sig');

    expect(prisma.albumPurchase.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'u1',
        albumId: 'alb-1',
        platformCommissionPercent: 10,
        stripePaymentId: 'pi_alb',
      }),
    });
  });

  it('webhook album idempotent + album introuvable + metadata albumId manquant', async () => {
    prisma.album.findUnique.mockResolvedValue(null);
    await expect(
      service.createAlbumPaymentIntent('u1', 'missing'),
    ).rejects.toBeInstanceOf(NotFoundException);

    constructEvent.mockReturnValueOnce({
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_x',
          metadata: { kind: 'album', userId: 'u1', amount: '1.00' },
        },
      },
    });
    await expect(
      service.handleWebhook(Buffer.from('{}'), 'sig'),
    ).rejects.toBeInstanceOf(BadRequestException);

    constructEvent.mockReturnValueOnce({
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_y',
          metadata: {
            kind: 'album',
            userId: 'u1',
            albumId: 'alb-1',
            amount: '1.00',
          },
        },
      },
    });
    prisma.albumPurchase.findUnique.mockResolvedValueOnce({ id: 'existing' });
    await service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(prisma.albumPurchase.create).not.toHaveBeenCalled();

    constructEvent.mockReturnValueOnce({
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_z',
          metadata: {
            kind: 'album',
            userId: 'u1',
            albumId: 'alb-1',
            amount: '1.00',
          },
        },
      },
    });
    prisma.albumPurchase.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'owned' });
    await service.handleWebhook(Buffer.from('{}'), 'sig');
    expect(prisma.albumPurchase.create).not.toHaveBeenCalled();
  });

  it('listPurchasesForUser fusionne titres + albums triés par date', async () => {
    prisma.purchase.findMany.mockResolvedValue([
      {
        id: 'p-track',
        amount: 1.99,
        createdAt: new Date('2026-01-01T10:00:00.000Z'),
        track: {
          id: 't1',
          title: 'Sunrise',
          coverUrl: null,
          album: { coverUrl: 'https://cdn/album.webp' },
          artist: { id: 'a1', displayName: 'Nia' },
        },
      },
    ]);
    prisma.albumPurchase.findMany.mockResolvedValue([
      {
        id: 'p-album',
        amount: 4.99,
        createdAt: new Date('2026-02-01T10:00:00.000Z'),
        album: {
          id: 'alb1',
          title: 'EP One',
          coverUrl: 'https://cdn/ep.webp',
          artist: { id: 'a1', displayName: 'Nia' },
        },
      },
    ]);

    await expect(service.listPurchasesForUser('u1')).resolves.toEqual({
      items: [
        {
          kind: 'album',
          id: 'p-album',
          amount: 4.99,
          createdAt: '2026-02-01T10:00:00.000Z',
          album: {
            id: 'alb1',
            title: 'EP One',
            coverUrl: 'https://cdn/ep.webp',
            artist: { id: 'a1', displayName: 'Nia' },
          },
        },
        {
          kind: 'track',
          id: 'p-track',
          amount: 1.99,
          createdAt: '2026-01-01T10:00:00.000Z',
          track: {
            id: 't1',
            title: 'Sunrise',
            coverUrl: 'https://cdn/album.webp',
            artist: { id: 'a1', displayName: 'Nia' },
          },
        },
      ],
    });
  });

  it('crée un intent Hub2 en XOF', async () => {
    prisma.track.findUnique.mockResolvedValue({ id: 't1', price: 1.5 });
    prisma.purchase.findUnique.mockResolvedValue(null);
    hub2.createPaymentIntent.mockResolvedValue({
      id: 'pi_hub',
      token: 'jwt.token.here',
      amount: 984,
      currency: 'XOF',
      status: 'payment_required',
      purchaseReference: 't.t1.u1',
      customerReference: 'u1',
    });

    await expect(service.createTrackHub2Intent('u1', 't1')).resolves.toEqual({
      provider: 'hub2',
      intentId: 'pi_hub',
      token: 'jwt.token.here',
      amount: '984',
      amountEur: '1.50',
      currency: 'XOF',
      estimatedPspFee: '20',
      kind: 'track',
    });
  });

  it('webhook Hub2 crée Purchase XOF avec frais PSP', async () => {
    const payload = JSON.stringify({
      type: 'payment_intent.succeeded',
      data: {
        id: 'pi_hub',
        amount: 1000,
        purchaseReference: 't.trk1.usr1',
        customerReference: 'usr1',
        payments: [{ fees: [{ amount: 20 }] }],
      },
    });
    prisma.purchase.findUnique.mockResolvedValue(null);
    prisma.purchase.create.mockResolvedValue({ id: 'p1' });

    await service.handleHub2Webhook(Buffer.from(payload), 's1=abc');

    expect(hub2.verifyWebhookSignature).toHaveBeenCalled();
    expect(prisma.purchase.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'usr1',
        trackId: 'trk1',
        hub2PaymentIntentId: 'pi_hub',
        paymentProvider: 'HUB2',
        currency: 'XOF',
        platformCommissionPercent: 10,
      }),
    });
  });
});
