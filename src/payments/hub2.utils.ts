import { BadRequestException } from '@nestjs/common';

/**
 * Référence d’achat Hub2 (caractères autorisés : A-Za-z0-9-_. ).
 * Encode kind + ids pour reconstruire au webhook.
 */
export function buildHub2PurchaseReference(input: {
  kind: 'track' | 'album';
  entityId: string;
  userId: string;
}): string {
  const prefix = input.kind === 'track' ? 't' : 'a';
  return `${prefix}.${input.entityId}.${input.userId}`;
}

export function parseHub2PurchaseReference(ref: string): {
  kind: 'track' | 'album';
  entityId: string;
  userId: string;
} {
  const parts = ref.split('.');
  if (parts.length !== 3) {
    throw new BadRequestException('purchaseReference Hub2 invalide');
  }
  const [prefix, entityId, userId] = parts;
  if (!entityId || !userId) {
    throw new BadRequestException('purchaseReference Hub2 invalide');
  }
  if (prefix === 't') {
    return { kind: 'track', entityId, userId };
  }
  if (prefix === 'a') {
    return { kind: 'album', entityId, userId };
  }
  throw new BadRequestException('purchaseReference Hub2 invalide');
}

/** Somme des frais Hub2 sur un payment intent / payment. */
export function sumHub2Fees(
  fees: Array<{ amount?: number }> | undefined,
): number {
  if (!fees?.length) {
    return 0;
  }
  return fees.reduce((acc, f) => acc + (Number(f.amount) || 0), 0);
}
