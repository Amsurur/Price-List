import {
  addMonths,
  allocateFifo,
  currentStep,
  ladderSteps,
  nextDeadline,
  normalizeSteps,
  suggestedPriceUsdCents,
} from './markup';

describe('markup', () => {
  describe('addMonths', () => {
    it('moves to the same day of a later month', () => {
      expect(addMonths('2026-12-01', 1)).toBe('2027-01-01');
      expect(addMonths('2026-12-14', 3)).toBe('2027-03-14');
    });

    it('clamps to the last day of a shorter month', () => {
      expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
      expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    });
  });

  // The Excel row: DELL 7320 bought 2026-12-01, ladder 50/30/20/10.
  const batch = { receivedAt: '2026-12-01', markupSteps: [50, 30, 20, 10] };

  describe('currentStep', () => {
    it('starts on the first step on arrival day', () => {
      expect(currentStep(batch, '2026-12-01')).toEqual({
        index: 0,
        percent: 50,
      });
    });

    it('stays on a step until the full month is over', () => {
      expect(currentStep(batch, '2026-12-31').index).toBe(0);
      expect(currentStep(batch, '2027-01-01')).toEqual({
        index: 1,
        percent: 30,
      });
    });

    it('rests on the last step', () => {
      expect(currentStep(batch, '2027-03-01')).toEqual({
        index: 3,
        percent: 10,
      });
      expect(currentStep(batch, '2028-06-01')).toEqual({
        index: 3,
        percent: 10,
      });
    });

    it('treats a date before arrival as the first step', () => {
      expect(currentStep(batch, '2026-11-20').index).toBe(0);
    });
  });

  describe('nextDeadline', () => {
    it('is the day the next step starts', () => {
      expect(nextDeadline(batch, '2026-12-10')).toBe('2027-01-01');
      expect(nextDeadline(batch, '2027-02-15')).toBe('2027-03-01');
    });

    it('is null on the last step', () => {
      expect(nextDeadline(batch, '2027-03-01')).toBeNull();
    });
  });

  describe('suggestedPriceUsdCents', () => {
    it('applies the step, then the student discount on top', () => {
      // $200 → +50% = $300 → +10% = $330
      expect(suggestedPriceUsdCents(20000, 50, 10)).toBe(33000);
    });

    it('matches the Excel prices with no student discount', () => {
      expect(suggestedPriceUsdCents(21500, 50, 0)).toBe(32250);
      expect(suggestedPriceUsdCents(18800, 30, 0)).toBe(24440);
    });

    it('rounds to whole cents', () => {
      // 333 × 1.5 × 1.1 = 549.45
      expect(suggestedPriceUsdCents(333, 50, 10)).toBe(549);
    });
  });

  describe('ladderSteps', () => {
    it('lists each step with its start day and suggested price', () => {
      // The Excel row: $215 on 2026-12-01; student discount 0 → Excel prices.
      expect(
        ladderSteps({ ...batch, costUsdCents: 21500 }, 0).map((s) => [
          s.percent,
          s.startsOn,
          s.suggestedUsdCents,
        ]),
      ).toEqual([
        [50, '2026-12-01', 32250],
        [30, '2027-01-01', 27950],
        [20, '2027-02-01', 25800],
        [10, '2027-03-01', 23650],
      ]);
    });
  });

  describe('normalizeSteps', () => {
    it('rounds and keeps 0–500 values, dropping junk', () => {
      expect(normalizeSteps([50.4, 30, -5, 900, NaN])).toEqual([
        50, 30, 0, 500,
      ]);
    });

    it('falls back to the default ladder when empty', () => {
      expect(normalizeSteps([])).toEqual([50, 30, 20, 10]);
    });
  });

  describe('allocateFifo', () => {
    const batches = [
      {
        id: 'new',
        receivedAt: '2026-12-06',
        createdAt: new Date(2),
        qtyLeft: 2,
      },
      {
        id: 'old',
        receivedAt: '2026-12-01',
        createdAt: new Date(1),
        qtyLeft: 1,
      },
      {
        id: 'empty',
        receivedAt: '2026-11-01',
        createdAt: new Date(0),
        qtyLeft: 0,
      },
    ];

    it('takes the oldest batch first and spills into the next', () => {
      expect(allocateFifo(batches, 2)).toEqual([
        { batchId: 'old', qty: 1 },
        { batchId: 'new', qty: 1 },
      ]);
    });

    it('breaks a same-day tie by creation time', () => {
      const sameDay = [
        {
          id: 'b',
          receivedAt: '2026-12-01',
          createdAt: new Date(5),
          qtyLeft: 1,
        },
        {
          id: 'a',
          receivedAt: '2026-12-01',
          createdAt: new Date(4),
          qtyLeft: 1,
        },
      ];
      expect(allocateFifo(sameDay, 1)).toEqual([{ batchId: 'a', qty: 1 }]);
    });

    it('returns null when there is not enough stock', () => {
      expect(allocateFifo(batches, 4)).toBeNull();
    });

    it('returns null for a non-positive quantity', () => {
      expect(allocateFifo(batches, 0)).toBeNull();
    });
  });
});
