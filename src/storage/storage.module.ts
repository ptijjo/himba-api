import { Global, Module, Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { S3_CLIENT, S3_KYC_CLIENT } from './storage.constants';
import { StorageService } from './storage.service';

function r2Credentials(config: ConfigService) {
  return {
    accessKeyId: config.get<string>('CLOUDFLARE_R2_ACCESS_KEY_ID') || 'local',
    secretAccessKey:
      config.get<string>('CLOUDFLARE_R2_SECRET_ACCESS_KEY') || 'local',
  };
}

/** Endpoint EU pour buckets jurisdiction=eu (sinon même endpoint que les médias). */
export function resolveKycR2Endpoint(
  mediaEndpoint: string | undefined,
  kycEndpointExplicit: string | undefined,
): string | undefined {
  if (kycEndpointExplicit?.trim()) {
    return kycEndpointExplicit.replace(/\/$/, '');
  }
  if (!mediaEndpoint) {
    return undefined;
  }
  // https://<account>.r2.cloudflarestorage.com → https://<account>.eu.r2.cloudflarestorage.com
  if (mediaEndpoint.includes('.eu.r2.')) {
    return mediaEndpoint.replace(/\/$/, '');
  }
  return mediaEndpoint
    .replace('.r2.cloudflarestorage.com', '.eu.r2.cloudflarestorage.com')
    .replace(/\/$/, '');
}

const s3ClientProvider: Provider = {
  provide: S3_CLIENT,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => {
    const endpoint = config.get<string>('CLOUDFLARE_R2_ENDPOINT') || undefined;
    return new S3Client({
      region: 'auto',
      endpoint,
      forcePathStyle: true,
      credentials: r2Credentials(config),
    });
  },
};

const s3KycClientProvider: Provider = {
  provide: S3_KYC_CLIENT,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => {
    const mediaEndpoint = config.get<string>('CLOUDFLARE_R2_ENDPOINT') || undefined;
    const kycEndpoint = resolveKycR2Endpoint(
      mediaEndpoint,
      config.get<string>('CLOUDFLARE_R2_KYC_ENDPOINT') || undefined,
    );
    return new S3Client({
      region: 'auto',
      endpoint: kycEndpoint,
      forcePathStyle: true,
      credentials: r2Credentials(config),
    });
  },
};

@Global()
@Module({
  providers: [s3ClientProvider, s3KycClientProvider, StorageService],
  exports: [StorageService],
})
export class StorageModule {}
