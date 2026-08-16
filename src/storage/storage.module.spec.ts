import { resolveKycR2Endpoint } from './storage.module';

describe('resolveKycR2Endpoint', () => {
  it('utilise l’endpoint KYC explicite', () => {
    expect(
      resolveKycR2Endpoint(
        'https://acc.r2.cloudflarestorage.com',
        'https://acc.eu.r2.cloudflarestorage.com/',
      ),
    ).toBe('https://acc.eu.r2.cloudflarestorage.com');
  });

  it('dérive .eu depuis l’endpoint médias', () => {
    expect(
      resolveKycR2Endpoint(
        'https://acc.r2.cloudflarestorage.com',
        undefined,
      ),
    ).toBe('https://acc.eu.r2.cloudflarestorage.com');
  });

  it('ne double pas .eu', () => {
    expect(
      resolveKycR2Endpoint(
        'https://acc.eu.r2.cloudflarestorage.com',
        undefined,
      ),
    ).toBe('https://acc.eu.r2.cloudflarestorage.com');
  });
});
