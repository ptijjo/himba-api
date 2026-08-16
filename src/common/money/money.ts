import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';

/** Alias pratique — Decimal Prisma (pas de float JS). */
export type Money = Prisma.Decimal;

export function money(value: string | number | Prisma.Decimal): Prisma.Decimal {
  return new Prisma.Decimal(value);
}

/** Stripe exige des centimes entiers. */
export function toStripeCents(value: string | number | Prisma.Decimal): number {
  return money(value)
    .mul(100)
    .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
    .toNumber();
}

export function assertMoneyInRange(
  value: number | null | undefined,
  min: Prisma.Decimal,
  max: Prisma.Decimal,
): void {
  if (value === null || value === undefined) {
    return;
  }
  const amount = money(value);
  if (!amount.isFinite() || amount.lte(0) || amount.decimalPlaces() > 2) {
    throw new BadRequestException(
      'Prix invalide (max 2 décimales, strictement positif)',
    );
  }
  if (amount.lt(min) || amount.gt(max)) {
    throw new BadRequestException(
      `Prix hors fourchette [${min.toFixed(2)}, ${max.toFixed(2)}] €`,
    );
  }
}

/**
 * Part artiste = montant − commission plateforme − frais PSP.
 * Les frais PSP sont retirés du reste artiste (modèle Himba UEMOA / diaspora).
 */
export function computeArtistShare(
  amount: Prisma.Decimal,
  commissionPercent: number,
  pspFeeAmount: Prisma.Decimal | number | string = 0,
): {
  platformCommissionPercent: number;
  platformCommissionAmount: Prisma.Decimal;
  pspFeeAmount: Prisma.Decimal;
  artistAmount: Prisma.Decimal;
} {
  const platformShare = amount
    .mul(commissionPercent)
    .div(100)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const pspFee = money(pspFeeAmount).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
  const artistAmount = amount.minus(platformShare).minus(pspFee);
  if (artistAmount.lt(0)) {
    throw new BadRequestException(
      'Part artiste négative — commission / frais PSP trop élevés',
    );
  }
  return {
    platformCommissionPercent: commissionPercent,
    platformCommissionAmount: platformShare,
    pspFeeAmount: pspFee,
    artistAmount,
  };
}

/** EUR → XOF entier (arrondi commercial) pour Hub2. */
export function eurosToXof(
  amountEuros: Prisma.Decimal | number | string,
  xofPerEur: number,
): Prisma.Decimal {
  if (!Number.isFinite(xofPerEur) || xofPerEur <= 0) {
    throw new BadRequestException('HUB2_XOF_PER_EUR invalide');
  }
  return money(amountEuros)
    .mul(xofPerEur)
    .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
}
