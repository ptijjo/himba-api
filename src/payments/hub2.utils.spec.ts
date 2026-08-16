import {
  buildHub2PurchaseReference,
  parseHub2PurchaseReference,
  sumHub2Fees,
} from './hub2.utils';

describe('hub2.utils', () => {
  it('build / parse purchaseReference', () => {
    const ref = buildHub2PurchaseReference({
      kind: 'track',
      entityId: 'trk1',
      userId: 'usr1',
    });
    expect(ref).toBe('t.trk1.usr1');
    expect(parseHub2PurchaseReference(ref)).toEqual({
      kind: 'track',
      entityId: 'trk1',
      userId: 'usr1',
    });
  });

  it('sumHub2Fees additionne les montants', () => {
    expect(sumHub2Fees([{ amount: 10 }, { amount: 5 }])).toBe(15);
    expect(sumHub2Fees(undefined)).toBe(0);
  });
});
