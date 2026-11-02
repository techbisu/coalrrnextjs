import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPayrollsRepository, PayrollLine } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { CompensationCalculationService } from '@/modules/payrolls/services/CompensationCalculationService';
import { AddPayrollLineSchema, AddPayrollLineInput } from '@/shared/schemas/compensation-payroll.schema';
import { Audit } from '@/core/audit/services/AuditService';
import Decimal from 'decimal.js';
import crypto from 'crypto';

// Precision must match CompensationCalculationService (financial compliance)
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export class AddPayrollLineUseCase implements IUseCase<AddPayrollLineInput, PayrollLine> {
  private calcService = new CompensationCalculationService();

  constructor(private repo: IPayrollsRepository) {}

  async execute(request: AddPayrollLineInput): Promise<Result<PayrollLine>> {
    try {
      const parsed = AddPayrollLineSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;
      const payroll = await this.repo.findPayrollById(input.payroll_id);
      if (!payroll) return Fail('Payroll not found');
      if (payroll.state !== 'Drafting') {
        return Fail(`Cannot modify payroll in state ${payroll.state}`);
      }

      // Anti-double-award check: verify this share is not already in an AwardPublished
      // payroll. Only applies to register-linked lines — standalone batches have no
      // share_reg_id (there is no register), and check_double_award(NULL) would
      // fan out over every unlinked line.
      if (input.share_reg_id) {
        const duplicateCheck = await this.repo.checkDoubleAward(input.share_reg_id);
        if (duplicateCheck && duplicateCheck.is_duplicated) {
          return Fail(
            `PAY-ALREADY-AWARDED: Anti-Double-Award Violation: Share ${input.share_reg_id} is already awarded in payroll ${duplicateCheck.prior_payroll_id} (${duplicateCheck.prior_award_no ?? duplicateCheck.prior_payroll_state})`
          );
        }
      }

      // R-5 Gate: Claim State Verification (Contract C4 M3 -> M4)
      // If the compensation line is derived from a Form-I claim, the claim must be in 'PaymentEligible' state.
      // This check is mandatory and fail-closed — the repository MUST implement findClaimStateForCompensation.
      if (input.claim_id || input.share_reg_id) {
        if (!this.repo.findClaimStateForCompensation) {
          return Fail(
            'Compensation payroll repository does not implement claim state verification (findClaimStateForCompensation). Contract C4 (M3 -> M4) cannot be enforced.'
          );
        }
        const claim = await this.repo.findClaimStateForCompensation({
          claimId: input.claim_id,
          shareRegId: input.share_reg_id,
        });

        if (input.claim_id && !claim) {
          return Fail(`Claim '${input.claim_id}' not found`);
        }

        if (claim && claim.state !== 'PaymentEligible') {
          return Fail(
            `PAY-CLAIM-NOT-ELIGIBLE: Cannot add claim '${claim.claim_code || claim.id}' to compensation payroll — claim state is '${claim.state}', expected 'PaymentEligible'`
          );
        }
      }

      // M4 Guard: PAY-ALREADY-PURCHASED — Refuse compensation for plots already purchased/vested by ECL (Annexure B)
      if (input.plot_no && this.repo.findPlotSchedule) {
        const plotSchedule = await this.repo.findPlotSchedule(input.plot_no, payroll.proposal_id ?? undefined);

        if (plotSchedule) {
          const P = Number(plotSchedule.previously_purchased_area || 0);
          const T = Number(plotSchedule.total_ror_area || 0);
          const isFullyPurchased = plotSchedule.annexure_state === 'B' ||
            plotSchedule.acq_status === 'DROPPED' ||
            (T > 0 && P >= T);

          if (isFullyPurchased) {
            return Fail(
              `PAY-ALREADY-PURCHASED: Cannot compensate plot ${input.plot_no} — plot is fully purchased/vested by ECL (Annexure B)`
            );
          }

          // Partial plot Annexure C check: available_area arithmetic
          if (plotSchedule.available_area !== undefined && plotSchedule.available_area !== null) {
            const avail = Number(plotSchedule.available_area);
            if (Number(input.own_share_acres) > avail) {
              return Fail(
                `PAY-EXCEEDS-AVAILABLE-AREA: Cannot compensate ${input.own_share_acres} acres on plot ${input.plot_no} — available unpurchased area is ${avail} acres`
              );
            }
          }
        }
      }

      // Fail-closed acquisition mode: the statutory coefficients (solatium %,
      // escalation %, MF applicability) are all derived from the batch's mode.
      // Silently defaulting to RFCTLARR (100% solatium) would OVERPAY whenever the
      // header mode is missing — refuse the write instead (M4 review fix C5).
      if (payroll.acq_mode_id == null) {
        return Fail('Payroll batch has no acquisition mode configured; cannot compute statutory compensation');
      }

      // Resolve statutory rates from master.comp_rate_config
      let rateConfig;
      try {
        rateConfig = await this.repo.findRateConfig(Number(payroll.acq_mode_id));
      } catch (err: any) {
        console.warn(`[AddPayrollLine] CompRateConfig lookup failed for mode ${payroll.acq_mode_id}:`, err?.message);
      }

      // Statutory Calculation — years are whole statutory years (escalation math
      // and schema both integer; float inputs are clamped before computing).
      const yearsSince = Math.max(0, Math.floor(Number(input.years_since_notification ?? 0)));
      const calcResult = this.calcService.calculate({
        acq_mode_id: Number(payroll.acq_mode_id),
        base_market_value: input.base_market_value,
        multiplication_factor: payroll.multiplication_factor,
        asset_value: input.asset_value,
        share_acres: input.own_share_acres,
        escalation_from: input.escalation_from,
        years_since_notification: yearsSince,
        is_s14_agreed: payroll.is_s14_agreed,
        rates: rateConfig,
      });

      // Project baseline ceiling check (Decimal — no IEEE-754 drift)
      const lineTotal = calcResult.total_award.toDecimal();
      const existingTotal = new Decimal(String(payroll.total_award ?? '0'));
      const newTotal = existingTotal.plus(lineTotal);
      let ceiling: Decimal | null = null;
      if (payroll.mst_project?.total_budget_ceiling) {
        ceiling = new Decimal(String(payroll.mst_project.total_budget_ceiling));
      } else if (payroll.project_id) {
        const proj = await this.repo.findProjectById(payroll.project_id);
        const projCeiling = proj?.total_budget_ceiling ?? proj?.budget_ceiling ?? proj?.landBudget;
        if (projCeiling) {
          ceiling = new Decimal(String(projCeiling));
        }
      }
      if (ceiling && newTotal.gt(ceiling)) {
        return Fail(
          `Baseline breach: payroll total ₹${newTotal.toFixed(2)} would exceed project ceiling ₹${ceiling.toFixed(2)}. Escalate to Board.`
        );
      }

      const lineId = crypto.randomUUID();
      const line = await this.repo.createPayrollLine({
        id: lineId,
        payroll_id: input.payroll_id,
        share_reg_id: input.share_reg_id,
        claim_id: input.claim_id,
        form_i_claim_plot_id: input.form_i_claim_plot_id,
        owner_id: input.owner_id,
        landowner_name: input.landowner_name,
        payee_pan_hash: input.payee_pan_hash,
        payee_pan_last4: input.payee_pan_last4,
        payee_type: input.payee_type,
        monetary_in_lieu: input.monetary_in_lieu,
        plot_no: input.plot_no,
        plot_reference: input.plot_no,
        khatian_no: input.khatian_no,
        mouza_lgd: input.mouza_lgd,
        own_share_acres: input.own_share_acres,
        base_market_value: input.base_market_value,
        land_value: calcResult.land_value.toString(),
        asset_value: calcResult.asset_value.toString(),
        solatium_amount: calcResult.solatium_amount.toString(),
        escalation_amount: calcResult.escalation_amount.toString(),
        total_award: calcResult.total_award.toString(),
        years_since_notification: yearsSince,
        rate_snapshot: calcResult.rate_snapshot,
        formula_snapshot: calcResult.formula_snapshot,
        valuation_cert_file_ids: input.valuation_cert_file_ids,
      });

      // Recalculate batch totals with arbitrary precision (₹0.00 reconciliation depends on this)
      const allLines = await this.repo.findPayrollLines(input.payroll_id);
      const batchTotal = allLines.reduce(
        (acc, l) => acc.plus(new Decimal(String(l.total_award ?? '0'))),
        new Decimal(0)
      );
      await this.repo.updatePayrollTotals(input.payroll_id, allLines.length, batchTotal.toFixed(2));

      await Audit.logCustomAction({
        activity: `PAYROLL_LINE_ADDED: payroll ${payroll.payroll_code} line ${lineId} (share ${input.share_reg_id}, award ₹${calcResult.total_award.toString()})`,
      });

      return Ok(line);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
