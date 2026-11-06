/**
 * Compensation Calculation Service (M4 & M7)
 * Implements mode-aware statutory math for Land Compensation Payroll (COALRR spec §2.1, Migration M34).
 * Adheres to Arbitrary Precision Rules (apply-math-precision skill using Decimal.js and MoneyValue).
 */
import Decimal from 'decimal.js';
import { MoneyValue } from '@/lib/engines/math/value-objects';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { CompRateConfigMap } from '@/modules/payrolls/interfaces/IPayrollsRepository';

// Configure Decimal.js precision for financial compliance
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_EVEN });

export interface CalculateCompensationInput {
  acq_mode_id: number;
  base_market_value: string | number; // Guideline circle rate per acre
  multiplication_factor?: string | number; // 1.0 to 2.0 (RFCTLARR only)
  asset_value?: string | number; // Structures, trees, standing crops (from certificates)
  share_acres: string | number; // Land area in acres
  escalation_from?: string | Date | null; // Gazette S-9 (CBA) or S-19 (RFCTLARR) date
  award_date?: string | Date | null;
  years_since_notification?: number;
  is_s14_agreed?: boolean;
  rates?: CompRateConfigMap; // Resolved statutory rates from master.comp_rate_config
}

export interface CompensationCalculationOutput {
  land_value: MoneyValue;
  asset_value: MoneyValue;
  base_compensation: MoneyValue;
  solatium_amount: MoneyValue;
  escalation_amount: MoneyValue;
  total_award: MoneyValue;
  years_elapsed: string;
  rate_snapshot: {
    solatium: {
      rate_id?: string;
      rate_code: string;
      acq_mode_id: number;
      rate_value: number;
      applies_to: string;
      statute_ref: string;
      resolved_at: string;
    };
    escalation: {
      rate_id?: string;
      rate_code: string;
      acq_mode_id: number;
      rate_value: number;
      applies_to: string;
      statute_ref: string;
      resolved_at: string;
    };
    multiplication_factor: string;
    is_s14_agreed: boolean;
    escalation_from: string | null;
    award_date: string;
    years_elapsed: string;
  };
  formula_snapshot: string;
}

export class CompensationCalculationService {
  /**
   * Calculates the statutory compensation breakdown and rate snapshot for a claimant line.
   */
  public calculate(input: CalculateCompensationInput): CompensationCalculationOutput {
    const mode = input.acq_mode_id;
    const baseRate = new Decimal(input.base_market_value || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    const mf = new Decimal(input.multiplication_factor || 1.0);
    const shareAcres = new Decimal(input.share_acres || 0).toDecimalPlaces(4, Decimal.ROUND_HALF_EVEN);
    const assetVal = new Decimal(input.asset_value || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    const isS14Agreed = Boolean(input.is_s14_agreed);

    // 1. Calculate Land Value — Multiplication Factor is a statutory coefficient of
    // RFCTLARR 2013 First Schedule ONLY (Sec 26(2): 1.0–2.0). CBA Act 1957 and Direct
    // Purchase have no statutory multiplier; entering one there must never inflate land value.
    const shouldApplyMF = mode === ACQ_MODE_ID.RFCTLARR;
    let landVal: Decimal;
    if (!shouldApplyMF || isS14Agreed) {
      // RFCTLARR MF=1.0 / CBA (incl. S.14(1) agreed price) / Direct Purchase: base × acres
      landVal = baseRate.mul(shareAcres).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    } else {
      // RFCTLARR standard: Base Rate × Multiplication Factor × Share Acres
      landVal = baseRate.mul(mf).mul(shareAcres).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    }

    // 2. Base Compensation (Land + Assets)
    const baseCompensation = landVal.add(assetVal).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);

    // 3. Resolve Statutory Rates per Mode (from master.comp_rate_config if provided, else mode defaults)
    let solatiumPct = 0;
    let solatiumApplies = 'NONE';
    let solatiumRef = 'N/A';
    let solatiumId: string | undefined = undefined;
    let escalationPct = 0;
    let escalationApplies = 'NONE';
    let escalationRef = 'N/A';
    let escalationId: string | undefined = undefined;

    if (input.rates) {
      solatiumPct = Number(input.rates.solatium.rate_value);
      solatiumApplies = input.rates.solatium.applies_to;
      solatiumRef = input.rates.solatium.statute_ref;
      solatiumId = input.rates.solatium.rate_id;

      escalationPct = Number(input.rates.escalation.rate_value);
      escalationApplies = input.rates.escalation.applies_to;
      escalationRef = input.rates.escalation.statute_ref;
      escalationId = input.rates.escalation.rate_id;
    } else if (mode === ACQ_MODE_ID.RFCTLARR) {
      // RFCTLARR 2013 S.30: 100% solatium on (Land + Assets)
      solatiumPct = 100;
      solatiumApplies = 'LAND_PLUS_ASSETS';
      solatiumRef = 'RFCTLARR 2013 S.30';

      // RFCTLARR 2013 S.26: 12% p.a. escalation on Land Base only
      escalationPct = 12;
      escalationApplies = 'LAND_BASE';
      escalationRef = 'RFCTLARR 2013 S.26';
    } else if (mode === ACQ_MODE_ID.CBA) {
      // CBA (A&D) Act: 30% solatium on (Land + Assets)
      solatiumPct = 30;
      solatiumApplies = 'LAND_PLUS_ASSETS';
      solatiumRef = 'CBA (A&D) Act — S.13/S.14';

      // CBA 12% p.a. escalation on Land Base from S.9 gazette date
      escalationPct = 12;
      escalationApplies = 'LAND_BASE';
      escalationRef = 'CBA (A&D) Act — Gazette S.9';
    } else if (mode === ACQ_MODE_ID.DIRECT_PURCHASE) {
      // Direct purchase: negotiated, zero solatium & zero escalation
      solatiumPct = 0;
      solatiumApplies = 'NONE';
      solatiumRef = 'Direct Purchase Agreement';
      escalationPct = 0;
      escalationApplies = 'NONE';
      escalationRef = 'Direct Purchase — N/A';
    }

    // 4. Calculate Solatium Amount
    let solatiumAmt = new Decimal(0);
    if (solatiumApplies === 'LAND_PLUS_ASSETS') {
      solatiumAmt = baseCompensation.mul(new Decimal(solatiumPct).div(100)).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    } else if (solatiumApplies === 'LAND_BASE') {
      solatiumAmt = landVal.mul(new Decimal(solatiumPct).div(100)).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    }

    // 5. Calculate Escalation Amount (with strict date validation)
    let yearsElapsed = new Decimal(0);
    if (input.years_since_notification != null && input.years_since_notification >= 0) {
      yearsElapsed = new Decimal(input.years_since_notification);
    } else if (input.escalation_from) {
      const fromDate = new Date(input.escalation_from);
      if (isNaN(fromDate.getTime())) {
        throw new Error(`Invalid statutory escalation date: ${input.escalation_from}`);
      }
      const toDate = input.award_date ? new Date(input.award_date) : new Date();
      const diffMs = toDate.getTime() - fromDate.getTime();
      if (diffMs > 0) {
        yearsElapsed = new Decimal(diffMs).div(1000 * 86400 * 365.25);
      }
    } else if (escalationApplies !== 'NONE' && (mode === ACQ_MODE_ID.CBA || mode === ACQ_MODE_ID.RFCTLARR)) {
      throw new Error(
        `Statutory Escalation Date Missing: ${
          mode === ACQ_MODE_ID.CBA
            ? 'CBA Section 9 notification date (gazette_s9_dt)'
            : 'RFCTLARR Section 19 notification date (s19_notified_dt)'
        } is mandatory for statutory escalation calculation under Section 26 / Gazette S.9.`
      );
    }

    let escalationAmt = new Decimal(0);
    if (escalationApplies === 'LAND_BASE' && yearsElapsed.gt(0)) {
      escalationAmt = landVal.mul(new Decimal(escalationPct).div(100)).mul(yearsElapsed).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    }

    // 6. Total Award
    const totalAward = baseCompensation.add(solatiumAmt).add(escalationAmt).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);

    // Statutory Invariant: Total compensation >= Base Land Value
    if (totalAward.lt(landVal)) {
      throw new Error(
        `Statutory Invariant Violation: Total compensation (${totalAward.toFixed(2)}) cannot be less than Base Land Value (${landVal.toFixed(2)})`
      );
    }

    // 7. Rate Snapshot (Immutable Audit Trail)
    const nowIso = new Date().toISOString();
    const rateSnapshot = {
      solatium: {
        rate_id: solatiumId,
        rate_code: 'SOLATIUM_PCT',
        acq_mode_id: mode,
        rate_value: solatiumPct,
        applies_to: solatiumApplies,
        statute_ref: solatiumRef,
        resolved_at: nowIso,
      },
      escalation: {
        rate_id: escalationId,
        rate_code: 'ESCALATION_PCT',
        acq_mode_id: mode,
        rate_value: escalationPct,
        applies_to: escalationApplies,
        statute_ref: escalationRef,
        resolved_at: nowIso,
      },
      multiplication_factor: mf.toString(),
      is_s14_agreed: isS14Agreed,
      escalation_from: input.escalation_from ? new Date(input.escalation_from).toISOString() : null,
      award_date: input.award_date ? new Date(input.award_date).toISOString() : nowIso,
      years_elapsed: yearsElapsed.toFixed(4),
    };

    const formulaSnapshot = JSON.stringify({
      engine: 'CompensationCalculationService',
      version: '2.0',
      mode,
      breakdown: {
        land_value: landVal.toFixed(2),
        asset_value: assetVal.toFixed(2),
        base_compensation: baseCompensation.toFixed(2),
        solatium_amount: solatiumAmt.toFixed(2),
        escalation_amount: escalationAmt.toFixed(2),
        total_award: totalAward.toFixed(2),
      },
      rates: rateSnapshot,
    });

    return {
      land_value: MoneyValue.from(landVal.toFixed(2)),
      asset_value: MoneyValue.from(assetVal.toFixed(2)),
      base_compensation: MoneyValue.from(baseCompensation.toFixed(2)),
      solatium_amount: MoneyValue.from(solatiumAmt.toFixed(2)),
      escalation_amount: MoneyValue.from(escalationAmt.toFixed(2)),
      total_award: MoneyValue.from(totalAward.toFixed(2)),
      years_elapsed: yearsElapsed.toFixed(4),
      rate_snapshot: rateSnapshot,
      formula_snapshot: formulaSnapshot,
    };
  }
}
