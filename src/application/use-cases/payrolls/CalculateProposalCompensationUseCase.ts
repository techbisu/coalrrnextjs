/**
 * Calculate Proposal Compensation Use Case (M4 — Wave 1)
 * Calculates and materializes compensation payroll lines for a proposal.
 * Uses CompensationCalculationService for statutory arbitrary-precision math.
 */
import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPayrollsRepository, PayrollHeader, PayrollLine } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { CompensationCalculationService } from '@/modules/payrolls/services/CompensationCalculationService';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import Decimal from 'decimal.js';
import crypto from 'crypto';

import {
  CalculateProposalCompensationSchema,
  CalculateProposalCompensationInput,
} from '@/shared/schemas/compensation-payroll.schema';

export class CalculateProposalCompensationUseCase implements IUseCase<CalculateProposalCompensationInput, PayrollHeader> {
  private calcService = new CompensationCalculationService();

  constructor(private repo: IPayrollsRepository) {}

  async execute(request: CalculateProposalCompensationInput): Promise<Result<PayrollHeader>> {
    try {
      const parsed = CalculateProposalCompensationSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }
      const input = parsed.data;
      const proposalId = input.proposal_id;

      // 1. Fetch proposal and associated project / schedules
      const proposal = this.repo.findProposalWithSchedules
        ? await this.repo.findProposalWithSchedules(proposalId)
        : null;
      if (!proposal) {
        return Fail(`Proposal not found for ID: ${proposalId}`);
      }

      const acqModeId = Number(proposal.acq_mode_id || ACQ_MODE_ID.CBA);
      const isS14Agreed = Boolean(input.is_s14_agreed);
      const mf = input.multiplication_factor != null ? String(input.multiplication_factor) : '1.0000';

      // 2. Fetch or create compensation_payroll for this proposal
      let payroll = this.repo.findPayrollByProposalId
        ? await this.repo.findPayrollByProposalId(proposalId)
        : null;
      if (!payroll) {
        const payrollId = crypto.randomUUID();
        const payrollCode = `PAYROLL-${proposal.proj_cd}-${Date.now().toString().slice(-6)}`;

        payroll = await this.repo.createPayroll({
          id: payrollId,
          payroll_code: payrollCode,
          proposal_id: proposal.proposal_id,
          project_id: proposal.proj_cd,
          acq_mode_id: acqModeId,
          multiplication_factor: mf,
          is_s14_agreed: isS14Agreed,
          state: 'Drafting',
          landowner_count: 0,
          total_award: '0.00',
          entry_by: input.created_by || 'system',
        });
      }

      // 3. Fetch rate configuration for this acquisition mode
      let rateConfig: any = null;
      try {
        rateConfig = await this.repo.findRateConfig(acqModeId);
      } catch (err: any) {
        // Fall back to mode defaults inside CompensationCalculationService
      }

      // 4. Fetch eligible shares for the proposal
      let eligibleShares: any[] = [];
      try {
        eligibleShares = await this.repo.findEligibleShares(request.proposal_id);
      } catch (err: any) {
        console.warn('[CalculateProposalCompensation] Error fetching eligible shares:', err?.message);
      }

      // 5. Existing lines in this payroll
      const existingLines = await this.repo.findPayrollLines(payroll.id);
      const existingShareIds = new Set(existingLines.map((l) => l.share_reg_id).filter(Boolean));

      let totalAwardAcc = new Decimal(0);
      let landownerCount = 0;

      // Escalation anchor date
      const escalationFrom = proposal.gazette_s9_dt || proposal.s19_notified_dt || proposal.notification_dt || null;

      if (eligibleShares.length > 0) {
        // Populate lines from eligible shares
        for (const share of eligibleShares) {
          if (share.share_reg_id && existingShareIds.has(share.share_reg_id)) {
            continue;
          }

          const baseMarketValue = (share as any).base_market_value || (proposal as any).circle_rate || '500000.00';
          const shareAcres = share.share_acres || 0;
          const assetValue = (share as any).asset_value || '0.00';

          const calc = this.calcService.calculate({
            acq_mode_id: acqModeId,
            base_market_value: baseMarketValue,
            multiplication_factor: mf,
            share_acres: shareAcres,
            asset_value: assetValue,
            is_s14_agreed: isS14Agreed,
            escalation_from: (share as any).escalation_from || escalationFrom,
            rates: rateConfig || undefined,
            years_since_notification: (share as any).years_since_notification ?? (escalationFrom ? undefined : 0),
          });

          await this.repo.createPayrollLine({
            id: crypto.randomUUID(),
            payroll_id: payroll.id,
            share_reg_id: share.share_reg_id,
            claim_id: share.claim_id,
            owner_id: share.owner_id,
            landowner_name: share.owner_name,
            payee_pan_last4: share.pan_last4,
            payee_type: share.payee_type || 'INDIVIDUAL',
            monetary_in_lieu: Boolean(share.monetary_in_lieu),
            plot_no: share.plot_no,
            khatian_no: share.khatian_no || '1',
            mouza_lgd: share.mouza_lgd,
            own_share_acres: share.share_acres,
            base_market_value: String(baseMarketValue),
            land_value: calc.land_value.toString(),
            asset_value: calc.asset_value.toString(),
            solatium_amount: calc.solatium_amount.toString(),
            escalation_amount: calc.escalation_amount.toString(),
            total_award: calc.total_award.toString(),
            years_since_notification: Number(calc.years_elapsed || 0),
            formula_snapshot: calc.formula_snapshot,
            rate_snapshot: calc.rate_snapshot,
            entry_by: request.created_by || 'system',
          });
        }
      } else if (existingLines.length === 0 && proposal.plot_schedule && proposal.plot_schedule.length > 0) {
        // Fallback: Generate compensation lines directly from plot schedules
        for (const ps of proposal.plot_schedule) {
          const area = ps.available_area != null ? Number(ps.available_area) : Number(ps.total_ror_area || 0);
          if (area <= 0) continue;

          const baseMarketValue = (ps as any).circle_rate || (proposal as any).circle_rate || '500000.00';
          const calc = this.calcService.calculate({
            acq_mode_id: acqModeId,
            base_market_value: baseMarketValue,
            multiplication_factor: mf,
            share_acres: area,
            asset_value: (ps as any).asset_value || '0.00',
            is_s14_agreed: isS14Agreed,
            escalation_from: escalationFrom,
            rates: rateConfig || undefined,
            years_since_notification: escalationFrom ? undefined : 0,
          });

          await this.repo.createPayrollLine({
            id: crypto.randomUUID(),
            payroll_id: payroll.id,
            landowner_name: `Landowner of Plot ${ps.plot_no}`,
            plot_no: ps.plot_no,
            khatian_no: (ps as any).khatian_no || '1',
            mouza_lgd: ps.mouza_lgd ? Number(ps.mouza_lgd) : undefined,
            own_share_acres: area,
            base_market_value: String(baseMarketValue),
            land_value: calc.land_value.toString(),
            asset_value: calc.asset_value.toString(),
            solatium_amount: calc.solatium_amount.toString(),
            escalation_amount: calc.escalation_amount.toString(),
            total_award: calc.total_award.toString(),
            years_since_notification: Number(calc.years_elapsed || 0),
            formula_snapshot: calc.formula_snapshot,
            rate_snapshot: calc.rate_snapshot,
            entry_by: request.created_by || 'system',
          });
        }
      }

      // 6. Recompute payroll totals
      const allLines = await this.repo.findPayrollLines(payroll.id);
      landownerCount = allLines.length;
      for (const line of allLines) {
        totalAwardAcc = totalAwardAcc.add(new Decimal(line.total_award || 0));
      }

      await this.repo.updatePayrollTotals(payroll.id, landownerCount, totalAwardAcc.toFixed(2));

      const updated = await this.repo.findPayrollByIdWithDetails(payroll.id);
      return Ok(updated || payroll);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
