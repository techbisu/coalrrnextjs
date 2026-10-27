import { describe, it, expect } from 'vitest';
import { CompensationCalculationService } from '@/modules/payrolls/services/CompensationCalculationService';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import Decimal from 'decimal.js';

describe('CompensationCalculationPrecision — Statutory Valuation Engine', () => {
  const service = new CompensationCalculationService();

  describe('Banker\'s Rounding (ROUND_HALF_EVEN) Precision', () => {
    it('applies Banker\'s rounding where .X45 rounds down to .X4 and .X55 rounds up to .X6', () => {
      // 1 acre with base_market_value designed to trigger Banker's rounding
      // For instance: 1234.245 -> 1234.24, 1234.255 -> 1234.26
      const resultEvenDown = service.calculate({
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        base_market_value: '1234.245',
        share_acres: '1.0000',
        asset_value: 0,
      });

      expect(resultEvenDown.land_value.toString()).toBe('1234.24');
      expect(resultEvenDown.total_award.toString()).toBe('1234.24');

      const resultEvenUp = service.calculate({
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        base_market_value: '1234.255',
        share_acres: '1.0000',
        asset_value: 0,
      });

      expect(resultEvenUp.land_value.toString()).toBe('1234.26');
      expect(resultEvenUp.total_award.toString()).toBe('1234.26');
    });

    it('enforces 4 decimal places for share acreage', () => {
      // Share acres given as 0.12345 should round to 0.1234 (Banker's rounding)
      const result = service.calculate({
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        base_market_value: '10000.00',
        share_acres: '0.12345',
        asset_value: 0,
      });

      // 0.12345 with Banker's rounding -> 0.1234
      // 10000 * 0.1234 = 1234.00
      expect(result.land_value.toString()).toBe('1234.00');
    });
  });

  describe('CBA Act Mode 1 Statutory Valuation', () => {
    it('calculates 30% solatium on Land + Assets and 12% p.a. escalation on Land base', () => {
      // Land: 2.5000 acres @ 8,00,000.00 = 20,00,000.00
      // Assets (Structures, Wells, Trees): 3,50,000.00
      // Base Compensation: 23,50,000.00
      // Solatium 30% on (20L + 3.5L = 23.5L): 7,05,000.00
      // Escalation 12% p.a. on 20L Land for 2 years: 4,80,000.00
      // Total Award: 23,50,000 + 7,05,000 + 4,80,000 = 35,35,000.00
      const result = service.calculate({
        acq_mode_id: ACQ_MODE_ID.CBA,
        base_market_value: '800000.00',
        share_acres: '2.5000',
        asset_value: '350000.00',
        years_since_notification: 2,
      });

      expect(result.land_value.toString()).toBe('2000000.00');
      expect(result.asset_value.toString()).toBe('350000.00');
      expect(result.base_compensation.toString()).toBe('2350000.00');
      expect(result.solatium_amount.toString()).toBe('705000.00');
      expect(result.escalation_amount.toString()).toBe('480000.00');
      expect(result.total_award.toString()).toBe('3535000.00');
      expect(result.rate_snapshot.solatium.rate_value).toBe(30);
      expect(result.rate_snapshot.escalation.rate_value).toBe(12);
    });
  });

  describe('RFCTLARR Mode 2 Statutory Valuation', () => {
    it('calculates 100% solatium on Land + Assets, 12% escalation on Land base with Multiplication Factor', () => {
      // Land: 1.5000 acres @ 6,00,000.00 with MF 1.5 = 6,00,000 * 1.5 * 1.5 = 13,50,000.00
      // Assets: 1,50,000.00
      // Base Compensation: 15,00,000.00
      // Solatium 100% on 15L: 15,00,000.00
      // Escalation 12% p.a. on 13.5L for 1.5 years: 13,50,000 * 0.12 * 1.5 = 2,43,000.00
      // Total Award: 15L + 15L + 2.43L = 32,43,000.00
      const result = service.calculate({
        acq_mode_id: ACQ_MODE_ID.RFCTLARR,
        base_market_value: '600000.00',
        multiplication_factor: '1.50',
        share_acres: '1.5000',
        asset_value: '150000.00',
        years_since_notification: 1.5,
      });

      expect(result.land_value.toString()).toBe('1350000.00');
      expect(result.asset_value.toString()).toBe('150000.00');
      expect(result.base_compensation.toString()).toBe('1500000.00');
      expect(result.solatium_amount.toString()).toBe('1500000.00');
      expect(result.escalation_amount.toString()).toBe('243000.00');
      expect(result.total_award.toString()).toBe('3243000.00');
      expect(result.rate_snapshot.solatium.rate_value).toBe(100);
      expect(result.rate_snapshot.escalation.rate_value).toBe(12);
    });
  });

  describe('Direct Purchase Mode 6 Statutory Valuation', () => {
    it('calculates 0% solatium and 0% escalation for Direct Purchase', () => {
      const result = service.calculate({
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        base_market_value: '1200000.00',
        share_acres: '0.7500',
        asset_value: '50000.00',
      });

      // Land: 12,00,000 * 0.75 = 9,00,000.00
      // Assets: 50,000.00
      // Solatium: 0.00
      // Escalation: 0.00
      // Total: 9,50,000.00
      expect(result.land_value.toString()).toBe('900000.00');
      expect(result.asset_value.toString()).toBe('50000.00');
      expect(result.solatium_amount.toString()).toBe('0.00');
      expect(result.escalation_amount.toString()).toBe('0.00');
      expect(result.total_award.toString()).toBe('950000.00');
    });
  });

  describe('Statutory Invariants Enforcement', () => {
    it('guarantees Total compensation >= Base Land Value', () => {
      const result = service.calculate({
        acq_mode_id: ACQ_MODE_ID.CBA,
        base_market_value: '500000.00',
        share_acres: '1.0000',
        asset_value: 0,
        years_since_notification: 0,
      });

      const landVal = new Decimal(result.land_value.toString());
      const totalAward = new Decimal(result.total_award.toString());

      expect(totalAward.gte(landVal)).toBe(true);
    });
  });
});
