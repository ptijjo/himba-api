-- CreateEnum
CREATE TYPE "ArtistKycMethod" AS ENUM ('STRIPE', 'MANUAL');

-- CreateEnum
CREATE TYPE "ArtistKycDocType" AS ENUM ('ID_FRONT', 'ID_BACK', 'SELFIE');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('STRIPE', 'HUB2');

-- CreateEnum
CREATE TYPE "PaymentCurrency" AS ENUM ('EUR', 'XOF');

-- AlterTable artists
ALTER TABLE "artists" ADD COLUMN "kycMethod" "ArtistKycMethod",
ADD COLUMN "kycRejectReason" TEXT,
ADD COLUMN "manualKycSubmittedAt" TIMESTAMP(3);

CREATE INDEX "artists_kycMethod_kycStatus_idx" ON "artists"("kycMethod", "kycStatus");

-- CreateTable artist_kyc_documents
CREATE TABLE "artist_kyc_documents" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "docType" "ArtistKycDocType" NOT NULL,
    "objectKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "artist_kyc_documents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "artist_kyc_documents_artistId_docType_key" ON "artist_kyc_documents"("artistId", "docType");
CREATE INDEX "artist_kyc_documents_artistId_idx" ON "artist_kyc_documents"("artistId");

ALTER TABLE "artist_kyc_documents" ADD CONSTRAINT "artist_kyc_documents_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "artists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable purchases
ALTER TABLE "purchases" ADD COLUMN "currency" "PaymentCurrency" NOT NULL DEFAULT 'EUR',
ADD COLUMN "paymentProvider" "PaymentProvider" NOT NULL DEFAULT 'STRIPE',
ADD COLUMN "pspFeeAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "hub2PaymentIntentId" TEXT;

CREATE UNIQUE INDEX "purchases_hub2PaymentIntentId_key" ON "purchases"("hub2PaymentIntentId");

-- AlterTable album_purchases
ALTER TABLE "album_purchases" ADD COLUMN "currency" "PaymentCurrency" NOT NULL DEFAULT 'EUR',
ADD COLUMN "paymentProvider" "PaymentProvider" NOT NULL DEFAULT 'STRIPE',
ADD COLUMN "pspFeeAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "hub2PaymentIntentId" TEXT;

CREATE UNIQUE INDEX "album_purchases_hub2PaymentIntentId_key" ON "album_purchases"("hub2PaymentIntentId");
