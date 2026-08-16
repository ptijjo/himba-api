import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PutObjectCommand,
  DeleteObjectCommand,
  S3Client,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import {
  ALLOWED_AUDIO_MIME,
  ALLOWED_IMAGE_MIME,
  ALLOWED_KYC_DOC_MIME,
  AUDIO_CONTENT_TYPE_AAC,
  AUDIO_CONTENT_TYPE_M4A,
  AUDIO_CONTENT_TYPE_MP3,
  KYC_SIGNED_URL_TTL_SECONDS,
  MAX_AUDIO_BYTES,
  MAX_IMAGE_BYTES,
  MAX_KYC_DOC_BYTES,
  S3_CLIENT,
  S3_KYC_CLIENT,
} from './storage.constants';

export type UploadImageKind = 'cover' | 'avatar';

type AudioKind = 'm4a' | 'aac' | 'mp3';

@Injectable()
export class StorageService {
  private readonly bucket: string;
  private readonly kycBucket: string;
  private readonly publicBaseUrl: string;
  private readonly signedUrlTtlSeconds: number;

  constructor(
    @Inject(S3_CLIENT) private readonly s3: S3Client,
    @Inject(S3_KYC_CLIENT) private readonly s3Kyc: S3Client,
    private readonly configService: ConfigService,
  ) {
    this.bucket = this.configService.getOrThrow<string>(
      'CLOUDFLARE_R2_BUCKET_NAME',
    );
    // Bucket privé KYC (EU) — fallback = bucket médias seulement en test local
    this.kycBucket =
      this.configService.get<string>('CLOUDFLARE_R2_KYC_BUCKET_NAME') ??
      this.bucket;
    this.publicBaseUrl = (
      this.configService.get<string>('CLOUDFLARE_R2_PUBLIC_BASE_URL') ?? ''
    ).replace(/\/$/, '');
    this.signedUrlTtlSeconds = Number(
      this.configService.get<string | number>('SIGNED_URL_TTL_SECONDS', 300),
    );
  }

  async uploadImage(
    file: Express.Multer.File,
    kind: UploadImageKind,
    folder: string,
  ): Promise<{ objectKey: string; publicUrl: string | null }> {
    this.assertImage(file);

    // 1. Resize + WebP (covers 1280, avatars 512)
    const maxWidth = kind === 'avatar' ? 512 : 1280;
    const webp = await sharp(file.buffer)
      .rotate()
      .resize({ width: maxWidth, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();

    const objectKey = `${folder}/${randomUUID()}.webp`;
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
        Body: webp,
        ContentType: 'image/webp',
      }),
    );

    const publicUrl = this.publicBaseUrl
      ? `${this.publicBaseUrl}/${objectKey}`
      : null;

    return { objectKey, publicUrl };
  }

  /**
   * Cover neutre (modération) — remplace une couverture album retirée.
   * Album.coverUrl est obligatoire : on ne peut pas laisser null.
   */
  async createPlaceholderCover(
    folder: string,
  ): Promise<{ objectKey: string; publicUrl: string | null }> {
    const webp = await sharp({
      create: {
        width: 800,
        height: 800,
        channels: 3,
        background: { r: 36, g: 36, b: 40 },
      },
    })
      .webp({ quality: 70 })
      .toBuffer();

    const objectKey = `${folder}/${randomUUID()}.webp`;
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
        Body: webp,
        ContentType: 'image/webp',
      }),
    );

    const publicUrl = this.publicBaseUrl
      ? `${this.publicBaseUrl}/${objectKey}`
      : null;

    return { objectKey, publicUrl };
  }

  /**
   * Upload audio — sniffe le conteneur (M4A / ADTS / MP3), normalise Content-Type.
   * Recommandé : M4A + AAC-LC ; MP3 accepté tel quel (pas de transcodage).
   */
  async uploadAudio(
    file: Express.Multer.File,
    folder: string,
  ): Promise<{ objectKey: string }> {
    this.assertAudio(file);
    const kind = this.detectAudioKind(file.buffer);
    if (!kind) {
      throw new BadRequestException(
        'Fichier audio invalide. Exportez en M4A (AAC-LC) ou MP3.',
      );
    }

    const objectKey = `${folder}/${randomUUID()}.${kind}`;
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
        Body: file.buffer,
        ContentType: this.contentTypeForKind(kind),
        // Aide les lecteurs / CDN à servir du range seek
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );

    return { objectKey };
  }

  /**
   * URL signée GET — impose ResponseContentType selon l’extension stockée
   * (évite application/octet-stream côté client mobile).
   */
  async getSignedUrl(objectKey: string, ttlSeconds?: number): Promise<string> {
    const contentType = this.contentTypeForObjectKey(objectKey);
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
      ...(contentType
        ? { ResponseContentType: contentType }
        : {}),
    });
    return getSignedUrl(this.s3, command, {
      expiresIn: ttlSeconds ?? this.signedUrlTtlSeconds,
    });
  }

  /**
   * Upload pièce d’identité KYC — bucket privé, jamais d’URL publique.
   * 1. Valider MIME + taille
   * 2. PutObject dans CLOUDFLARE_R2_KYC_BUCKET_NAME
   * 3. Retourner objectKey uniquement
   */
  async uploadKycDocument(
    file: Express.Multer.File,
    artistId: string,
    docType: string,
  ): Promise<{ objectKey: string; mimeType: string }> {
    this.assertKycDoc(file);
    const ext = this.kycExtension(file.mimetype);
    const objectKey = `kyc/${artistId}/${docType}/${randomUUID()}.${ext}`;
    await this.s3Kyc.send(
      new PutObjectCommand({
        Bucket: this.kycBucket,
        Key: objectKey,
        Body: file.buffer,
        ContentType: file.mimetype,
        CacheControl: 'private, no-store',
      }),
    );
    return { objectKey, mimeType: file.mimetype };
  }

  /** URL signée courte pour revue admin (TTL 120 s par défaut). */
  async getKycSignedUrl(
    objectKey: string,
    ttlSeconds: number = KYC_SIGNED_URL_TTL_SECONDS,
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.kycBucket,
      Key: objectKey,
    });
    return getSignedUrl(this.s3Kyc, command, { expiresIn: ttlSeconds });
  }

  async deleteKycObject(objectKey: string): Promise<void> {
    await this.s3Kyc.send(
      new DeleteObjectCommand({
        Bucket: this.kycBucket,
        Key: objectKey,
      }),
    );
  }

  private assertKycDoc(file: Express.Multer.File): void {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Document d’identité requis');
    }
    if (file.size > MAX_KYC_DOC_BYTES) {
      throw new BadRequestException('Document trop volumineux (max 10 Mo)');
    }
    if (
      !ALLOWED_KYC_DOC_MIME.includes(
        file.mimetype as (typeof ALLOWED_KYC_DOC_MIME)[number],
      )
    ) {
      throw new BadRequestException(
        'Format non supporté (jpeg, png ou pdf)',
      );
    }
  }

  private kycExtension(mimeType: string): string {
    switch (mimeType) {
      case 'image/jpeg':
        return 'jpg';
      case 'image/png':
        return 'png';
      case 'application/pdf':
        return 'pdf';
      default:
        return 'bin';
    }
  }

  /**
   * Convertit une clé stockée (`https://…` ou `r2://objectKey`) en URL publique chargeable.
   * Les `r2://` ne sont pas affichables par expo-image.
   */
  resolvePublicUrl(stored: string | null | undefined): string | null {
    if (!stored) {
      return null;
    }
    const trimmed = stored.trim();
    if (
      trimmed.startsWith('https://') ||
      trimmed.startsWith('http://')
    ) {
      return trimmed;
    }
    if (!this.publicBaseUrl) {
      return null;
    }
    if (trimmed.startsWith('r2://')) {
      return `${this.publicBaseUrl}/${trimmed.slice(5)}`;
    }
    return `${this.publicBaseUrl}/${trimmed.replace(/^\//, '')}`;
  }

  private assertImage(file: Express.Multer.File): void {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Fichier image requis');
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Image trop volumineuse (max 5 Mo)');
    }
    if (
      !ALLOWED_IMAGE_MIME.includes(
        file.mimetype as (typeof ALLOWED_IMAGE_MIME)[number],
      )
    ) {
      throw new BadRequestException(
        'Format image non supporté (jpeg, png, webp)',
      );
    }
  }

  private assertAudio(file: Express.Multer.File): void {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Fichier audio requis');
    }
    if (file.size > MAX_AUDIO_BYTES) {
      throw new BadRequestException('Audio trop volumineux (max 50 Mo)');
    }
    const mime = (file.mimetype ?? '').toLowerCase();
    const mimeOk = ALLOWED_AUDIO_MIME.includes(
      mime as (typeof ALLOWED_AUDIO_MIME)[number],
    );
    const name = (file.originalname ?? '').toLowerCase();
    const extOk =
      name.endsWith('.aac') ||
      name.endsWith('.m4a') ||
      name.endsWith('.mp4') ||
      name.endsWith('.mp3');
    if (!mimeOk && !extOk) {
      throw new BadRequestException(
        'Exportez le titre en M4A / AAC-LC ou MP3 (transcodage serveur non disponible)',
      );
    }
  }

  /**
   * Détection conteneur — source de vérité (pas le MIME client).
   * - M4A/MP4 : box `ftyp` à l’offset 4
   * - MP3 : tag ID3, ou frame MPEG Layer I/II/III
   * - AAC ADTS : sync 0xFFF + layer bits 00 (≠ MP3)
   */
  detectAudioKind(buffer: Buffer): AudioKind | null {
    if (buffer.length < 8) {
      return null;
    }
    // ISO BMFF — ....ftyp....
    if (
      buffer[4] === 0x66 &&
      buffer[5] === 0x74 &&
      buffer[6] === 0x79 &&
      buffer[7] === 0x70
    ) {
      return 'm4a';
    }
    // ID3v2 — quasi toujours un MP3
    if (
      buffer[0] === 0x49 &&
      buffer[1] === 0x44 &&
      buffer[2] === 0x33
    ) {
      return 'mp3';
    }
    // Frame MPEG / ADTS — sync 0xFFE… ; layer bits 00 = ADTS AAC, sinon MP3
    if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
      const layerBits = (buffer[1] >> 1) & 0x03;
      if (layerBits === 0) {
        return 'aac';
      }
      return 'mp3';
    }
    return null;
  }

  private contentTypeForKind(kind: AudioKind): string {
    switch (kind) {
      case 'm4a':
        return AUDIO_CONTENT_TYPE_M4A;
      case 'aac':
        return AUDIO_CONTENT_TYPE_AAC;
      case 'mp3':
        return AUDIO_CONTENT_TYPE_MP3;
      default: {
        const _exhaustive: never = kind;
        return _exhaustive;
      }
    }
  }

  private contentTypeForObjectKey(objectKey: string): string | undefined {
    const lower = objectKey.toLowerCase();
    if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) {
      return AUDIO_CONTENT_TYPE_M4A;
    }
    if (lower.endsWith('.aac')) {
      return AUDIO_CONTENT_TYPE_AAC;
    }
    if (lower.endsWith('.mp3')) {
      return AUDIO_CONTENT_TYPE_MP3;
    }
    return undefined;
  }
}
