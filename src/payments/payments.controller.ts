import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import {
  Hub2AttemptPaymentDto,
  Hub2AuthenticateDto,
} from './dto/hub2-payment.dto';
import { PaymentsService } from './payments.service';

type RawBodyRequest = Request & { rawBody?: Buffer };

@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  /** Historique d’achats (titres + albums) pour l’utilisateur connecté. */
  @Get('payments/purchases')
  listPurchases(@CurrentUser() user: AuthenticatedUser) {
    return this.paymentsService.listPurchasesForUser(user.id);
  }

  @Post('payments/tracks/:trackId/intent')
  @Throttle({ global: { limit: 20, ttl: 60_000 } })
  createIntent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('trackId') trackId: string,
  ) {
    return this.paymentsService.createTrackPaymentIntent(user.id, trackId);
  }

  @Post('payments/albums/:albumId/intent')
  @Throttle({ global: { limit: 20, ttl: 60_000 } })
  createAlbumIntent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
  ) {
    return this.paymentsService.createAlbumPaymentIntent(user.id, albumId);
  }

  /** Intent Mobile Money Hub2 (UEMOA / XOF). */
  @Post('payments/tracks/:trackId/hub2/intent')
  @Throttle({ global: { limit: 20, ttl: 60_000 } })
  createHub2TrackIntent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('trackId') trackId: string,
  ) {
    return this.paymentsService.createTrackHub2Intent(user.id, trackId);
  }

  @Post('payments/albums/:albumId/hub2/intent')
  @Throttle({ global: { limit: 20, ttl: 60_000 } })
  createHub2AlbumIntent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('albumId') albumId: string,
  ) {
    return this.paymentsService.createAlbumHub2Intent(user.id, albumId);
  }

  @Post('payments/hub2/intents/:intentId/pay')
  @Throttle({ global: { limit: 30, ttl: 60_000 } })
  attemptHub2Pay(
    @Param('intentId') intentId: string,
    @Body() dto: Hub2AttemptPaymentDto,
  ) {
    return this.paymentsService.attemptHub2Payment(intentId, dto);
  }

  @Post('payments/hub2/intents/:intentId/authenticate')
  @Throttle({ global: { limit: 30, ttl: 60_000 } })
  authenticateHub2(
    @Param('intentId') intentId: string,
    @Body() dto: Hub2AuthenticateDto,
  ) {
    return this.paymentsService.authenticateHub2Payment(intentId, dto);
  }

  @Public()
  @Post('webhooks/stripe')
  async stripeWebhook(
    @Req() req: RawBodyRequest,
    @Headers('stripe-signature') signature: string | undefined,
  ): Promise<{ received: true }> {
    if (!signature) {
      throw new BadRequestException('Header stripe-signature manquant');
    }
    const rawBody = req.rawBody;
    if (!rawBody) {
      throw new BadRequestException('Raw body Stripe manquant');
    }
    await this.paymentsService.handleWebhook(rawBody, signature);
    return { received: true };
  }

  @Public()
  @Post('webhooks/hub2')
  async hub2Webhook(
    @Req() req: RawBodyRequest,
    @Headers('hub2-signature') signature: string | undefined,
  ): Promise<{ received: true }> {
    if (!signature) {
      throw new BadRequestException('Header HUB2-Signature manquant');
    }
    const rawBody = req.rawBody;
    if (!rawBody) {
      throw new BadRequestException('Raw body Hub2 manquant');
    }
    await this.paymentsService.handleHub2Webhook(rawBody, signature);
    return { received: true };
  }
}
