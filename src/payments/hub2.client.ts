import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';

export type Hub2PaymentIntent = {
  id: string;
  token: string;
  amount: number;
  currency: string;
  status: string;
  purchaseReference: string;
  customerReference: string;
};

export type Hub2AttemptPaymentInput = {
  intentId: string;
  token: string;
  country: string;
  provider: string;
  msisdn: string;
  otp?: string;
};

@Injectable()
export class Hub2Client {
  private readonly apiKey: string;
  private readonly merchantId: string;
  private readonly environment: string;
  private readonly baseUrl: string;
  private readonly webhookSecret: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('HUB2_API_KEY') ?? '';
    this.merchantId =
      this.configService.get<string>('HUB2_MERCHANT_ID') ?? '';
    this.environment =
      this.configService.get<string>('HUB2_ENVIRONMENT') ?? 'sandbox';
    this.baseUrl = (
      this.configService.get<string>('HUB2_API_BASE_URL') ??
      'https://api.hub2.io'
    ).replace(/\/$/, '');
    this.webhookSecret =
      this.configService.get<string>('HUB2_WEBHOOK_SECRET') ?? '';
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.merchantId);
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Hub2 non configuré (HUB2_API_KEY / HUB2_MERCHANT_ID)',
      );
    }
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      ApiKey: this.apiKey,
      MerchantId: this.merchantId,
      Environment: this.environment,
    };
  }

  /**
   * 1. Créer un PaymentIntent Hub2 (montant XOF entier).
   */
  async createPaymentIntent(input: {
    amountXof: number;
    customerReference: string;
    purchaseReference: string;
  }): Promise<Hub2PaymentIntent> {
    this.assertConfigured();
    const res = await fetch(`${this.baseUrl}/payment-intents`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        amount: input.amountXof,
        currency: 'XOF',
        customerReference: input.customerReference,
        purchaseReference: input.purchaseReference,
      }),
    });
    if (!res.ok) {
      throw new BadRequestException(
        `Hub2 create intent échoué (${res.status})`,
      );
    }
    const body = (await res.json()) as Hub2PaymentIntent;
    return body;
  }

  /**
   * 2. Tentative Mobile Money (peut être faite côté client avec le token).
   * Proxifiée ici pour garder le token serveur si besoin.
   */
  async attemptMobileMoneyPayment(
    input: Hub2AttemptPaymentInput,
  ): Promise<unknown> {
    this.assertConfigured();
    const mobileMoney: { msisdn: string; otp?: string } = {
      msisdn: input.msisdn,
    };
    if (input.otp) {
      mobileMoney.otp = input.otp;
    }
    const res = await fetch(
      `${this.baseUrl}/payment-intents/${input.intentId}/payments`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: input.token,
          paymentMethod: 'mobile_money',
          country: input.country,
          provider: input.provider,
          mobileMoney,
        }),
      },
    );
    if (!res.ok) {
      throw new BadRequestException(
        `Hub2 payment attempt échoué (${res.status})`,
      );
    }
    return res.json();
  }

  async authenticatePayment(input: {
    intentId: string;
    token: string;
    confirmationCode: string;
  }): Promise<unknown> {
    this.assertConfigured();
    const res = await fetch(
      `${this.baseUrl}/payment-intents/${input.intentId}/authentication`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: input.token,
          confirmationCode: input.confirmationCode,
        }),
      },
    );
    if (!res.ok) {
      throw new BadRequestException(
        `Hub2 authentication échouée (${res.status})`,
      );
    }
    return res.json();
  }

  /**
   * Vérifie HUB2-Signature: s1=…,s0=… (HMAC-SHA256 du body JSON).
   */
  verifyWebhookSignature(rawBody: string, signatureHeader: string): void {
    if (!this.webhookSecret) {
      throw new BadRequestException('HUB2_WEBHOOK_SECRET manquant');
    }
    const expected = createHmac('sha256', this.webhookSecret)
      .update(rawBody)
      .digest('hex');

    const parts = signatureHeader.split(',').map((p) => p.trim());
    const candidates = parts
      .map((p) => {
        const [k, v] = p.split('=');
        return k === 's1' || k === 's0' ? v : null;
      })
      .filter((v): v is string => Boolean(v));

    const ok = candidates.some((cand) => {
      try {
        const a = Buffer.from(cand, 'hex');
        const b = Buffer.from(expected, 'hex');
        return a.length === b.length && timingSafeEqual(a, b);
      } catch {
        return false;
      }
    });
    if (!ok) {
      throw new BadRequestException('Signature Hub2 invalide');
    }
  }
}
