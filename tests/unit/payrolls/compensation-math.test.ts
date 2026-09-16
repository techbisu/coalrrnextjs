import { describe, it, expect } from 'vitest';
import { CompensationCalculationService } from '@/modules/payrolls/services/CompensationCalculationService';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';

describe('CompensationCalculationService — Golden Math Tests (Migration M34 / Sprint C1)', () => {
  const service = new CompensationCalculationService();

  it('should correctly calculate RFCTLARR 2013 award (100% solatium on land+assets, 12% escalation on land base)', () => {
    // SOP Worked Example:
    // Base: 10,00,000/ac, MF: 1.0, Share: 1.0 ac, Assets: 2,00,000, 1 year elapsed
    const result = service.calculate({
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      base_market_value: 1000000,
      multiplication_factor: 1.0,
      asset_value: 200000,
      share_acres: 1.0,
      years_since_notification: 1,
    });

    expect(result.land_value.toString()).toBe('1000000.00');
    expect(result.asset_value.toString()).toBe('200000.00');
    expect(result.base_compensation.toString()).toBe('1200000.00');
    // Solatium: 100% on (10L land + 2L assets) = 12L
    expect(result.solatium_amount.toString()).toBe('1200000.00');
    // Escalation: 12% p.a. on 10L land only = 1.2L
    expect(result.escalation_amount.toString()).toBe('120000.00');
    // Total: 12L base + 12L solatium + 1.2L escalation = 25.20L
    expect(result.total_award.toString()).toBe('2520000.00');

    // Rate snapshot audit trail verification
    expect(result.rate_snapshot.solatium.rate_value).toBe(100);
    expect(result.rate_snapshot.solatium.applies_to).toBe('LAND_PLUS_ASSETS');
    expect(result.rate_snapshot.escalation.rate_value).toBe(12);
    expect(result.rate_snapshot.escalation.applies_to).toBe('LAND_BASE');
  });

  it('should correctly calculate Direct Purchase award (0% solatium, 0% escalation)', () => {
    // 5L/ac negotiated rate, 2 acres, 0 assets
    const result = service.calculate({
      acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
      base_market_value: 500000,
      share_acres: 2.0,
      asset_value: 0,
    });

    expect(result.land_value.toString()).toBe('1000000.00');
    expect(result.asset_value.toString()).toBe('0.00');
    expect(result.base_compensation.toString()).toBe('1000000.00');
    expect(result.solatium_amount.toString()).toBe('0.00');
    expect(result.escalation_amount.toString()).toBe('0.00');
    expect(result.total_award.toString()).toBe('1000000.00');

    expect(result.rate_snapshot.solatium.rate_value).toBe(0);
    expect(result.rate_snapshot.escalation.rate_value).toBe(0);
  });

  it('should correctly calculate CBA Act award (30% solatium, 12% escalation from S.9 date)', () => {
    // Base: 10,00,000/ac, Share: 1.0 ac, Assets: 2,00,000, 1 year elapsed
    const result = service.calculate({
      acq_mode_id: ACQ_MODE_ID.CBA,
      base_market_value: 1000000,
      asset_value: 200000,
      share_acres: 1.0,
      years_since_notification: 1,
    });

    expect(result.land_value.toString()).toBe('1000000.00');
    expect(result.asset_value.toString()).toBe('200000.00');
    expect(result.base_compensation.toString()).toBe('1200000.00');
    // Solatium: 30% on (10L + 2L) = 3,60,000
    expect(result.solatium_amount.toString()).toBe('360000.00');
    // Escalation: 12% on 10L = 1,20,000
    expect(result.escalation_amount.toString()).toBe('120000.00');
    // Total: 12L + 3.6L + 1.2L = 16,80,000
    expect(result.total_award.toString()).toBe('1680000.00');
  });

  it('should IGNORE multiplication factor for CBA standard (MF is RFCTLARR-only)', () => {
    // MF=1.5 entered on a CBA standard payroll must NOT inflate land value:
    // the statutory multiplier exists only in RFCTLARR 2013 First Schedule.
    const result = service.calculate({
      acq_mode_id: ACQ_MODE_ID.CBA,
      base_market_value: 1000000,
      multiplication_factor: 1.5, // must be ignored
      share_acres: 1.0,
      asset_value: 0,
      years_since_notification: 0,
    });

    // Land ₹10L × 1.0 (MF ignored) — NOT ₹15L
    expect(result.land_value.toString()).toBe('1000000.00');
    expect(result.solatium_amount.toString()).toBe('300000.00');
    expect(result.total_award.toString()).toBe('1300000.00');
    expect(result.rate_snapshot.multiplication_factor).toBe('1.5');
  });

  it('should handle CBA Section 14(1) agreed compensation without multiplication factor', () => {
    const result = service.calculate({
      acq_mode_id: ACQ_MODE_ID.CBA,
      base_market_value: 1500000, // Agreed MoM rate
      multiplication_factor: 2.0,  // Should be IGNORED for S.14(1) agreed compensation
      share_acres: 1.0,
      asset_value: 0,
      is_s14_agreed: true,
      years_since_notification: 0,
    });

    // Land value is strictly base × share, no MF
    expect(result.land_value.toString()).toBe('1500000.00');
    expect(result.base_compensation.toString()).toBe('1500000.00');
    // Solatium: 30% on 15L = 4,50,000
    expect(result.solatium_amount.toString()).toBe('450000.00');
    expect(result.total_award.toString()).toBe('1950000.00');
  });

  it('should use dynamically injected DB rate configurations when provided', () => {
    const customRates = {
      solatium: {
        rate_id: 'db-sol-99',
        rate_code: 'SOLATIUM_PCT',
        acq_mode_id: ACQ_MODE_ID.RFCTLARR,
        statute_ref: 'RFCTLARR Special Amendment',
        rate_type: 'PERCENTAGE',
        rate_value: 125, // Custom 125% rate
        applies_to: 'LAND_PLUS_ASSETS',
        effective_from: new Date('2026-01-01'),
      },
      escalation: {
        rate_id: 'db-esc-99',
        rate_code: 'ESCALATION_PCT',
        acq_mode_id: ACQ_MODE_ID.RFCTLARR,
        statute_ref: 'RFCTLARR Special Amendment',
        rate_type: 'PERCENTAGE',
        rate_value: 15, // Custom 15% escalation
        applies_to: 'LAND_BASE',
        effective_from: new Date('2026-01-01'),
      },
    };

    const result = service.calculate({
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      base_market_value: 1000000,
      multiplication_factor: 1.0,
      asset_value: 200000,
      share_acres: 1.0,
      years_since_notification: 1,
      rates: customRates,
    });

    // Base: 10L land + 2L assets = 12L
    expect(result.base_compensation.toString()).toBe('1200000.00');
    // Solatium: 125% on 12L = 15L
    expect(result.solatium_amount.toString()).toBe('1500000.00');
    // Escalation: 15% on 10L = 1.5L
    expect(result.escalation_amount.toString()).toBe('150000.00');
    // Total: 12L + 15L + 1.5L = 28.5L
    expect(result.total_award.toString()).toBe('2850000.00');

    // Immutable snapshot includes the DB rate_id
    expect(result.rate_snapshot.solatium.rate_id).toBe('db-sol-99');
    expect(result.rate_snapshot.escalation.rate_id).toBe('db-esc-99');
  });

  it('should throw an explicit error if statutory escalation date is missing for CBA mode when years is not specified', () => {
    expect(() =>
      service.calculate({
        acq_mode_id: ACQ_MODE_ID.CBA,
        base_market_value: 1000000,
        share_acres: 1.0,
        asset_value: 0,
      })
    ).toThrow('Statutory Escalation Date Missing: CBA Section 9 notification date');
  });
});
