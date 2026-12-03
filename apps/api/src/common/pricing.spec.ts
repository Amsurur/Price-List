import {
  clampDiscount,
  effectiveDiscount,
  memberPrice,
  optionsPrice,
  saving,
  variantPrices,
  stockLabel,
} from './pricing';

describe('pricing', () => {
  describe('clampDiscount', () => {
    it('keeps values within 0–90 and rounds', () => {
      expect(clampDiscount(15)).toBe(15);
      expect(clampDiscount(-5)).toBe(0);
      expect(clampDiscount(120)).toBe(90);
      expect(clampDiscount(14.6)).toBe(15);
      expect(clampDiscount(NaN)).toBe(0);
    });
  });

  describe('effectiveDiscount', () => {
    const product = { price: 1000, salePercent: 5 };

    it('uses the sale for everyone when there is no code', () => {
      expect(effectiveDiscount(product, null)).toBe(5);
    });

    it('gives a student the student discount instead, not added', () => {
      // sale 5% + student 10% → 10%, never 15%
      expect(effectiveDiscount(product, { studentDiscount: 10 })).toBe(10);
    });

    it('keeps the sale when it beats the student discount', () => {
      expect(
        effectiveDiscount(
          { price: 1000, salePercent: 20 },
          { studentDiscount: 10 },
        ),
      ).toBe(20);
    });

    it('is 0 without a sale or a code', () => {
      expect(effectiveDiscount({ price: 1000 }, null)).toBe(0);
    });

    it('clamps at 90', () => {
      expect(effectiveDiscount(product, { studentDiscount: 200 })).toBe(90);
    });
  });

  describe('memberPrice', () => {
    it('rounds to a whole unit', () => {
      // 799 * 0.85 = 679.15 → 679
      expect(memberPrice({ price: 799, salePercent: 15 }, null)).toBe(679);
    });

    it('equals the regular price with a 0% discount', () => {
      expect(memberPrice({ price: 500, salePercent: 0 }, null)).toBe(500);
    });

    it('never goes below the 90% clamp', () => {
      expect(memberPrice({ price: 1000, salePercent: 99 }, null)).toBe(100);
    });
  });

  describe('saving', () => {
    it('is regular minus member price', () => {
      expect(saving({ price: 799, salePercent: 15 }, null)).toBe(120);
    });

    it('is 0 when there is no discount', () => {
      expect(saving({ price: 500, salePercent: 0 }, null)).toBe(0);
    });
  });

  describe('stockLabel', () => {
    it('flags out of stock at 0 or below', () => {
      expect(stockLabel(0)).toBe('Нет в наличии');
      expect(stockLabel(-2)).toBe('Нет в наличии');
    });

    it('warns on low stock (1–3)', () => {
      expect(stockLabel(1)).toBe('Осталось 1');
      expect(stockLabel(3)).toBe('Осталось 3');
    });

    it('shows no badge when there is plenty', () => {
      expect(stockLabel(4)).toBeNull();
      expect(stockLabel(50)).toBeNull();
    });
  });

  describe('options', () => {
    const product = {
      price: 1000,
      salePercent: 10,
      colors: [
        { name: 'Серый', extraPrice: 0 },
        { name: 'Серебристый', extraPrice: 100 },
      ],
      configs: [
        { label: '16/512', extraPrice: 0 },
        { label: '24/1TB', extraPrice: 500 },
      ],
    };

    it('adds the chosen extras to the base price', () => {
      expect(optionsPrice(product, 'Серебристый', '24/1TB')).toBe(1600);
      expect(optionsPrice(product, null, null)).toBe(1000);
      expect(optionsPrice(product, 'Нет такого', null)).toBe(1000);
    });

    it('prices every combination with the discount on the total', () => {
      const rows = variantPrices(product, { studentDiscount: 15 });
      expect(rows).toHaveLength(4);
      const top = rows.find(
        (r) => r.color === 'Серебристый' && r.config === '24/1TB',
      );
      expect(top).toEqual({
        color: 'Серебристый',
        config: '24/1TB',
        price: 1600,
        memberPrice: 1360,
        saving: 240,
      });
    });

    it('returns one row for a product without options', () => {
      const rows = variantPrices({ ...product, colors: [], configs: [] }, null);
      expect(rows).toEqual([
        {
          color: null,
          config: null,
          price: 1000,
          memberPrice: 900,
          saving: 100,
        },
      ]);
    });
  });
});
