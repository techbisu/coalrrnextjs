import { IUseCase } from '../../../core/interfaces/UseCase.interface';
import { Ok, Fail, Result } from '../../../core/result/Result';
import { IRnrPayrollRepository, RnrPayrollLineData } from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import { AddRnrLineSchema, AddRnrLineInput } from '@/shared/schemas/rnr-payroll.schema';
import { rnrConfig } from '@/core/config/rnr.config';
import Decimal from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type AddRnrPayrollLineDto = AddRnrLineInput;

export class AddRnrPayrollLineUseCase implements IUseCase<AddRnrPayrollLineDto, RnrPayrollLineData> {
  constructor(private rnrPayrollRepo: IRnrPayrollRepository) {}

  async execute(request: AddRnrPayrollLineDto): Promise<Result<RnrPayrollLineData>> {
    const parsed = AddRnrLineSchema.safeParse(request);
    if (!parsed.success) {
      return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
    }
    const input = parsed.data;

    const payroll = await this.rnrPayrollRepo.findById(input.payroll_id);
    if (!payroll) {
      return Fail('R&R payroll not found');
    }

    if (payroll.state !== rnrConfig.payrollStates.DRAFTING) {
      return Fail(`Cannot add line to payroll in state: ${payroll.state}`);
    }

    // Design Invariant: Vulnerability lines are exclusively system-generated from PAF census flags.
    if (input.line_kind === 'VULNERABLE') {
      return Fail('Policy Violation: VULNERABLE lines are strictly system-generated from census flags and cannot be manually created.');
    }

    // Invariant check: one asset, one payment, ever
    if (input.paf_asset_id) {
      const existingLine = await this.rnrPayrollRepo.findLineByAssetId(input.paf_asset_id);
      if (existingLine) {
        return Fail(`Anti-Double-Award Violation: Asset ${input.paf_asset_id} is already awarded in payroll line ${existingLine.id}`);
      }
    }

    // Non-GRANT monetary lines (SUBSISTENCE, SHIFTING, RESETTLEMENT_ALLOWANCE,
    // CATTLE_SHED, HOUSE_CASH_IN_LIEU, etc.) must not be duplicated within a payroll.
    // Dedup by (payroll_id, paf_id, line_kind) where supersedes_id IS NULL.

    // Resolve effective PAF id first (needed for dedup and gates below)
    const effectivePafId = input.paf_id && input.paf_id !== 'PAF_UNLINKED'
      ? input.paf_id
      : (input.paf_asset_id && this.rnrPayrollRepo.findPafIdByAssetId ? await this.rnrPayrollRepo.findPafIdByAssetId(input.paf_asset_id) : null)

    if (input.line_kind && (input.line_kind as string) !== 'GRANT' && effectivePafId && effectivePafId !== 'PAF_UNLINKED') {
      const existingLine = await this.rnrPayrollRepo.findLineByPayrollPafKind?.(
        input.payroll_id,
        effectivePafId,
        input.line_kind as string
      );
      if (existingLine) {
        return Fail(`Anti-Double-Award Violation: Line kind '${input.line_kind}' for PAF ${effectivePafId} already exists in payroll ${input.payroll_id} (line ${existingLine.id})`);
      }
    }

    // R-4 Gate: PAF Census Lock & PAN Verification (Contract C7 M6 -> M7)
    if (effectivePafId && effectivePafId !== 'PAF_UNLINKED') {
      const family = this.rnrPayrollRepo.findPafFamilyById ? await this.rnrPayrollRepo.findPafFamilyById(effectivePafId) : null;

      if (!family) {
        return Fail(`PAF family '${effectivePafId}' not found`);
      }
      if (family.superseded_by) {
        return Fail(`PAF family '${effectivePafId}' has been superseded`);
      }
      if (family.census_state !== 'LOCKED') {
        return Fail('RNR-PAF-CENSUS-NOT-LOCKED: PAF family census must be in LOCKED state before adding R&R payroll line');
      }
      if (!family.pan_verified) {
        return Fail('RNR-PAF-PAN-NOT-VERIFIED: PAF family PAN must be verified before adding R&R payroll line');
      }
    }

    const payeeName = input.payee_name || input.beneficiary_name || 'N/A';
    const pafId = effectivePafId || 'PAF_UNLINKED';

    // SOR rate resolution gate (M7-6): master.sor_rate is the authoritative rate
    // catalog. A sor_rate_code that could not be resolved to a rate must NEVER
    // silently bill the line at 0.00 — fail closed until the catalog is seeded
    // (see docs/rnr-payrolls.md "SOR Rate Catalog" backlog).
    if (input.sor_rate_code != null && input.rate_per_unit == null) {
      return Fail(
        `SOR rate '${input.sor_rate_code}' could not be resolved from master.sor_rate. Seed the rate catalog or supply an expert certificate / explicit valuation amount.`
      );
    }

    // Statutory calculation using Decimal.js (never native JS floating point)
    let amount: string;
    let rateSnapshot: any = null;

    if (input.expert_amount != null) {
      const expertDec = new Decimal(String(input.expert_amount));
      amount = expertDec.toFixed(2);
      rateSnapshot = {
        valuation_type: 'EXPERT_CERTIFICATE',
        cert_amount: amount,
        note: 'Amount from expert certificate — not rate book',
      };
    } else if (input.rate_per_unit != null) {
      const qtyDec = new Decimal(String(input.quantity ?? 1));
      const rateDec = new Decimal(String(input.rate_per_unit));
      const amountDec = qtyDec.times(rateDec);
      amount = amountDec.toFixed(2);
      rateSnapshot = {
        valuation_type: 'SOR_RATE_BOOK',
        rate_code: input.sor_rate_code ?? null,
        rate_per_unit: rateDec.toFixed(2),
        quantity: qtyDec.toFixed(2),
        resolved_at: new Date().toISOString(),
      };
    } else if (input.valuation_amount != null) {
      amount = new Decimal(String(input.valuation_amount)).toFixed(2);
      rateSnapshot = {
        valuation_type: 'VALUATION_AMOUNT',
        amount,
      };
    } else {
      // M7-6 fail-closed: no valuation basis at all. Silent 0.00 entitlements
      // are prohibited — every line must trace to a rate, certificate, or valuation.
      return Fail(
        'Valuation basis required: provide rate_per_unit (SOR rate book), expert_amount (certificate), or valuation_amount.'
      );
    }

    const entitlementType = input.entitlement_type || input.sor_rate_code || input.line_kind || 'ASSET';

    const line = await this.rnrPayrollRepo.addLine({
      payroll_id: input.payroll_id,
      line_kind: input.line_kind || 'ASSET',
      paf_id: pafId,
      paf_asset_id: input.paf_asset_id ?? null,
      payee_name: payeeName,
      beneficiary_name: payeeName,
      payee_pan_hash: input.payee_pan_hash ?? null,
      payee_pan_last4: input.payee_pan_last4 ?? null,
      payee_type: 'INDIVIDUAL',
      asset_description: entitlementType,
      entitlement_type: entitlementType,
      quantity: input.quantity != null ? String(input.quantity) : '1',
      unit: input.unit ?? 'unit',
      sor_rate_code: input.sor_rate_code ?? null,
      rate_per_unit: input.rate_per_unit != null ? String(input.rate_per_unit) : null,
      amount,
      valuation_amount: amount,
      pwd_rate_reference: input.pwd_rate_reference ?? input.sor_rate_code ?? null,
      formula_snapshot: JSON.stringify(rateSnapshot ?? {}),
      rate_snapshot: rateSnapshot,
      valuation_cert_file_ids: input.valuation_cert_file_ids ?? [],
      vulnerability_flag: input.vulnerability_flag ?? null,
    });

    await this.rnrPayrollRepo.recomputeTotal(input.payroll_id);

    return Ok(line);
  }
}
