import { createHmac } from 'crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { mockConfigServiceProvider } from '../test/mocks/config.mock';
import { Hub2Client } from './hub2.client';

describe('Hub2Client', () => {
  let client: Hub2Client;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        Hub2Client,
        mockConfigServiceProvider({
          HUB2_API_KEY: 'key',
          HUB2_MERCHANT_ID: 'm1',
          HUB2_ENVIRONMENT: 'sandbox',
          HUB2_WEBHOOK_SECRET: 'secret',
        }),
      ],
    }).compile();
    client = module.get(Hub2Client);
  });

  it('verifyWebhookSignature accepte s1 valide', () => {
    const body = '{"type":"payment_intent.succeeded"}';
    const sig = createHmac('sha256', 'secret').update(body).digest('hex');
    expect(() =>
      client.verifyWebhookSignature(body, `s1=${sig}`),
    ).not.toThrow();
  });

  it('verifyWebhookSignature refuse signature invalide', () => {
    expect(() =>
      client.verifyWebhookSignature('{}', 's1=deadbeef'),
    ).toThrow(BadRequestException);
  });

  it('isConfigured true avec clés', () => {
    expect(client.isConfigured()).toBe(true);
  });
});
