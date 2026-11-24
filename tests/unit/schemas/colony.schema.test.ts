import { describe, it, expect } from 'vitest';
import { CreateColonySchema } from '@/shared/schemas/colony.schema';

describe('CreateColonySchema Validation', () => {
  const validBasePayload = {
    colony_code: 'COL-NORTH-01',
    colony_name: 'North Resettlement Colony',
    proj_cd: 'PRJ-001',
    mouza_lgd: 55432,
    total_plots: 100,
    is_urban: true,
  };

  describe('Valid inputs', () => {
    it('accepts a fully specified valid payload with numeric mouza_lgd', () => {
      const result = CreateColonySchema.safeParse(validBasePayload);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.colony_code).toBe('COL-NORTH-01');
        expect(result.data.colony_name).toBe('North Resettlement Colony');
        expect(result.data.proj_cd).toBe('PRJ-001');
        expect(result.data.mouza_lgd).toBe(55432);
        expect(result.data.total_plots).toBe(100);
        expect(result.data.is_urban).toBe(true);
      }
    });

    it('accepts string numeric mouza_lgd and transforms it to integer', () => {
      const result = CreateColonySchema.safeParse({
        ...validBasePayload,
        mouza_lgd: '55432',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.mouza_lgd).toBe(55432);
        expect(typeof result.data.mouza_lgd).toBe('number');
      }
    });

    it('applies default total_plots (50) and is_urban (false) when omitted', () => {
      const { total_plots, is_urban, ...minimalPayload } = validBasePayload;
      const result = CreateColonySchema.safeParse(minimalPayload);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.total_plots).toBe(50);
        expect(result.data.is_urban).toBe(false);
      }
    });

    it('accepts boundary lengths for colony_code (3 chars and 30 chars)', () => {
      const minLen = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_code: 'ABC',
      });
      expect(minLen.success).toBe(true);

      const maxLen = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_code: 'A'.repeat(30),
      });
      expect(maxLen.success).toBe(true);
    });

    it('accepts underscores, dashes, and digits in colony_code', () => {
      const result = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_code: 'COL_SITE-01_A',
      });
      expect(result.success).toBe(true);
    });

    it('accepts boundary lengths for colony_name (3 chars and 100 chars)', () => {
      const minLen = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_name: 'Col',
      });
      expect(minLen.success).toBe(true);

      const maxLen = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_name: 'C'.repeat(100),
      });
      expect(maxLen.success).toBe(true);
    });

    it('accepts boundary limits for total_plots (1 and 2000)', () => {
      const minPlots = CreateColonySchema.safeParse({
        ...validBasePayload,
        total_plots: 1,
      });
      expect(minPlots.success).toBe(true);

      const maxPlots = CreateColonySchema.safeParse({
        ...validBasePayload,
        total_plots: 2000,
      });
      expect(maxPlots.success).toBe(true);
    });
  });

  describe('Invalid colony_code', () => {
    it('rejects missing or empty colony_code', () => {
      const missing = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_code: undefined,
      });
      expect(missing.success).toBe(false);

      const empty = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_code: '',
      });
      expect(empty.success).toBe(false);
    });

    it('rejects colony_code shorter than 3 characters', () => {
      const result = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_code: 'AB',
      });
      expect(result.success).toBe(false);
    });

    it('rejects colony_code longer than 30 characters', () => {
      const result = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_code: 'A'.repeat(31),
      });
      expect(result.success).toBe(false);
    });

    it('rejects lowercase characters in colony_code', () => {
      const result = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_code: 'col-north-01',
      });
      expect(result.success).toBe(false);
    });

    it('rejects special characters or spaces in colony_code', () => {
      const withSpace = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_code: 'COL 01',
      });
      expect(withSpace.success).toBe(false);

      const withSpecial = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_code: 'COL@01#',
      });
      expect(withSpecial.success).toBe(false);
    });
  });

  describe('Invalid colony_name', () => {
    it('rejects missing or empty colony_name', () => {
      const missing = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_name: undefined,
      });
      expect(missing.success).toBe(false);

      const empty = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_name: '',
      });
      expect(empty.success).toBe(false);
    });

    it('rejects colony_name shorter than 3 characters', () => {
      const result = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_name: 'AB',
      });
      expect(result.success).toBe(false);
    });

    it('rejects colony_name longer than 100 characters', () => {
      const result = CreateColonySchema.safeParse({
        ...validBasePayload,
        colony_name: 'A'.repeat(101),
      });
      expect(result.success).toBe(false);
    });
  });

  describe('Invalid proj_cd', () => {
    it('rejects missing or empty proj_cd', () => {
      const missing = CreateColonySchema.safeParse({
        ...validBasePayload,
        proj_cd: undefined,
      });
      expect(missing.success).toBe(false);

      const empty = CreateColonySchema.safeParse({
        ...validBasePayload,
        proj_cd: '',
      });
      expect(empty.success).toBe(false);
    });
  });

  describe('Invalid mouza_lgd', () => {
    it('rejects missing mouza_lgd', () => {
      const result = CreateColonySchema.safeParse({
        ...validBasePayload,
        mouza_lgd: undefined,
      });
      expect(result.success).toBe(false);
    });

    it('rejects zero as number or string', () => {
      const numZero = CreateColonySchema.safeParse({
        ...validBasePayload,
        mouza_lgd: 0,
      });
      expect(numZero.success).toBe(false);

      const strZero = CreateColonySchema.safeParse({
        ...validBasePayload,
        mouza_lgd: '0',
      });
      expect(strZero.success).toBe(false);
    });

    it('rejects negative numbers or negative strings', () => {
      const numNeg = CreateColonySchema.safeParse({
        ...validBasePayload,
        mouza_lgd: -5,
      });
      expect(numNeg.success).toBe(false);

      const strNeg = CreateColonySchema.safeParse({
        ...validBasePayload,
        mouza_lgd: '-5',
      });
      expect(strNeg.success).toBe(false);
    });

    it('rejects non-numeric strings', () => {
      const alpha = CreateColonySchema.safeParse({
        ...validBasePayload,
        mouza_lgd: 'abc',
      });
      expect(alpha.success).toBe(false);

      const emptyStr = CreateColonySchema.safeParse({
        ...validBasePayload,
        mouza_lgd: '',
      });
      expect(emptyStr.success).toBe(false);
    });

    it('rejects floating point numbers or strings', () => {
      const floatNum = CreateColonySchema.safeParse({
        ...validBasePayload,
        mouza_lgd: 12.34,
      });
      expect(floatNum.success).toBe(false);

      const floatStr = CreateColonySchema.safeParse({
        ...validBasePayload,
        mouza_lgd: '12.34',
      });
      expect(floatStr.success).toBe(false);
    });
  });

  describe('Invalid total_plots', () => {
    it('rejects total_plots less than 1', () => {
      const zeroPlots = CreateColonySchema.safeParse({
        ...validBasePayload,
        total_plots: 0,
      });
      expect(zeroPlots.success).toBe(false);

      const negPlots = CreateColonySchema.safeParse({
        ...validBasePayload,
        total_plots: -10,
      });
      expect(negPlots.success).toBe(false);
    });

    it('rejects total_plots greater than 2000', () => {
      const result = CreateColonySchema.safeParse({
        ...validBasePayload,
        total_plots: 2001,
      });
      expect(result.success).toBe(false);
    });

    it('rejects non-integer total_plots', () => {
      const result = CreateColonySchema.safeParse({
        ...validBasePayload,
        total_plots: 50.5,
      });
      expect(result.success).toBe(false);
    });
  });
});
