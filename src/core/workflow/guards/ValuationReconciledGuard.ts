import { Result, Ok, Fail } from '@/core';
import Decimal from 'decimal.js';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import { edxFactsLoader, EdxFactsLoader } from '../loaders/EdxFactsLoader';

/**
 * ValuationReconciledGuard (M4 — Checklist CL-1.1(4))
 * Enforces ₹0.00-tolerance valuation reconciliation:
 * Total asset values across all payroll lines must reconcile to recorded
 * EDX valuation certificates (VALUATION_FOREST + VALUATION_PWD).
 */
export class ValuationReconciledGuard {
  constructor(private readonly loader: EdxFactsLoader = edxFactsLoader) {}

  async checkValuationReconciled(payrollId: string): Promise<Result<boolean>> {
    // 1. Calculate sum of asset_value across all payroll lines
    const lines = await db.compensation_payroll_line.findMany({
      where: { payroll_id: payrollId },
      select: { asset_value: true },
    });

    let totalLineAssetValue = new Decimal(0);
    for (const line of lines) {
      if (line.asset_value != null) {
        totalLineAssetValue = totalLineAssetValue.plus(new Decimal(String(line.asset_value)));
      }
    }

    // If no asset value exists on any lines, valuation certificate reconciliation is satisfied.
    if (totalLineAssetValue.isZero()) {
      return Ok(true);
    }

    // 2. Fetch recorded EDX valuation facts for this compensation payroll
    const facts = await this.loader.loadFacts(
      CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
      payrollId
    );

    const forestFact = facts['VALUATION_FOREST'];
    const pwdFact = facts['VALUATION_PWD'];

    let totalCertValuation = new Decimal(0);
    let certificateFound = false;

    if (forestFact && forestFact.status === 'RECORDED') {
      certificateFound = true;
      const amount =
        forestFact.outcomePayload?.total_valuation ??
        forestFact.outcomePayload?.valuation_amount ??
        forestFact.outcomePayload?.amount ??
        0;
      totalCertValuation = totalCertValuation.plus(new Decimal(String(amount)));
    }

    if (pwdFact && pwdFact.status === 'RECORDED') {
      certificateFound = true;
      const amount =
        pwdFact.outcomePayload?.total_valuation ??
        pwdFact.outcomePayload?.valuation_amount ??
        pwdFact.outcomePayload?.amount ??
        0;
      totalCertValuation = totalCertValuation.plus(new Decimal(String(amount)));
    }

    if (!certificateFound) {
      return Fail(
        `Asset valuation reconciliation failed (CL-1.1(4)): Total line asset value is ₹${totalLineAssetValue.toFixed(
          2
        )}, but no recorded EDX valuation certificates (VALUATION_FOREST / VALUATION_PWD) were found.`
      );
    }

    // Check ₹0.00 tolerance (exact match)
    if (!totalLineAssetValue.equals(totalCertValuation)) {
      const variance = totalLineAssetValue.minus(totalCertValuation).abs();
      return Fail(
        `Asset valuation reconciliation failed (CL-1.1(4)): Total line asset value (₹${totalLineAssetValue.toFixed(
          2
        )}) does not match recorded EDX valuation certificates (₹${totalCertValuation.toFixed(
          2
        )}). Variance: ₹${variance.toFixed(2)}.`
      );
    }

    return Ok(true);
  }
}

export const valuationReconciledGuard = new ValuationReconciledGuard();
