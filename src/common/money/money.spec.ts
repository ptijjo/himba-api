import {
  money,
  toStripeCents,
  computeArtistShare,
  assertMoneyInRange,
  eurosToXof,
} from './money';

describe('money', () => {
  it('toStripeCents arrondit en centimes', () => {
    expect(toStripeCents('1.99')).toBe(199);
    expect(toStripeCents(9.999)).toBe(1000);
  });

  it('computeArtistShare applique la commission', () => {
    expect(computeArtistShare(money(10), 10)).toEqual({
      platformCommissionPercent: 10,
      platformCommissionAmount: money(1),
      pspFeeAmount: money(0),
      artistAmount: money(9),
    });
  });

  it('computeArtistShare retire les frais PSP de la part artiste', () => {
    // 1000 XOF, com 2 % = 20, PSP 20 → artiste 960
    expect(computeArtistShare(money(1000), 2, 20)).toEqual({
      platformCommissionPercent: 2,
      platformCommissionAmount: money(20),
      pspFeeAmount: money(20),
      artistAmount: money(960),
    });
  });

  it('eurosToXof convertit et arrondit', () => {
    expect(eurosToXof('1.50', 656).toNumber()).toBe(984);
  });

  it('assertMoneyInRange refuse hors bornes', () => {
    const min = money('0.99');
    const max = money('99.99');
    expect(() => assertMoneyInRange(0.5, min, max)).toThrow();
    expect(() => assertMoneyInRange(1.999, min, max)).toThrow();
    expect(() => assertMoneyInRange(1.99, min, max)).not.toThrow();
  });
});
