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

const ACTIVE_SHARE_STATUSES = new Set(['UNCLAIMED', 'CLAIMED']);

function isShareEligibleForPayroll(share: any, existingShareIds: Set<unknown>): boolean {
  if (share.share_reg_id && existingShareIds.has(share.share_reg_id)) {
    return false;
  }
  if (share.already_in_payroll) {
    return false;
  }
  if (share.share_status && !ACTIVE_SHARE_STATUSES.has(String(share.share_status).toUpperCase())) {
    return false;
  }
  return true;
}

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

      // Gap 3b: Share-register-locked gate — register (Module 03) must be locked before compensation calculation
      if (typeof this.repo.isShareRegisterLocked === 'function') {
        const locked = await this.repo.isShareRegisterLocked(proposalId);
        if (!locked) {
          return Fail(
            'SHARE_REGISTER_NOT_LOCKED: The share register for this proposal is not locked. Lock the register (Module 03) before calculating compensation.'
          );
        }
      }

      // 2. Fetch existing compensation_payroll & lines (if any) before creating a new batch
      let payroll = this.repo.findPayrollByProposalId
        ? await this.repo.findPayrollByProposalId(proposalId)
        : null;

      const existingLines = payroll ? await this.repo.findPayrollLines(payroll.id) : [];
      const existingShareIds = new Set(existingLines.map((l) => l.share_reg_id).filter(Boolean));

      // 3. Fetch eligible shares for the proposal and apply BR-03 / active-status filters (Gaps 2 & 4)
      let eligibleShares: any[] = [];
      try {
        eligibleShares = await this.repo.findEligibleShares(request.proposal_id);
      } catch (err: any) {
        console.warn('[CalculateProposalCompensation] Error fetching eligible shares:', err?.message);
      }

      const sharesToProcess = eligibleShares.filter((share) => isShareEligibleForPayroll(share, existingShareIds));

      // Gap 5: Fail loud when no eligible shares remain and the payroll has no existing lines
      // (Ownerless plot_schedule fallback is banned — all compensation lines must trace to locked share_register entries)
      if (sharesToProcess.length === 0 && existingLines.length === 0) {
        return Fail(
          'NO_ELIGIBLE_SHARES: No eligible shares found in the locked share register for this proposal. Populate and lock share register entries (Module 03) before calculating compensation.'
        );
      }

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
          state: 'DRAFTING',
          landowner_count: 0,
          total_award: '0.00',
          entry_by: input.created_by || 'system',
        });
      }

      // 4. Fetch rate configuration for this acquisition mode
      let rateConfig: any = null;
      try {
        rateConfig = await this.repo.findRateConfig(acqModeId);
      } catch (err: any) {
        // Fall back to mode defaults inside CompensationCalculationService
      }

      let totalAwardAcc = new Decimal(0);
      let landownerCount = 0;

      // Escalation anchor date
      const escalationFrom = proposal.gazette_s9_dt || proposal.s19_notified_dt || proposal.notification_dt || null;

      // 5. Populate lines from eligible active shares not already in any payroll
      for (const share of sharesToProcess) {
        const baseMarketValue = (share as any).base_market_value || (proposal as any).circle_rate || '500000.00';
        const shareAcres = share.share_acres || 0;
        const assetValue = (share as any).asset_value || '0.00';

        // M4 Fix 14: Absentee Landlord Escrow — route absentee landowner compensation
        // to Tribunal/Escrow payee instead of direct payout. Store escrow metadata
        // in formula_snapshot JSON (no DB column change required).
        const isAbsentee = Boolean(share.absentee_landlord || share.owner_absentee || share.absentee_owner);
        const payeeType = isAbsentee ? 'TRIBUNAL' : (share.payee_type || 'INDIVIDUAL');
        const escrowAccount = isAbsentee ? (share.escrow_account || 'COLLECTOR_TREASURY_ESCROW') : null;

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

        // Inject absentee/escrow metadata into formula snapshot for audit trail
        const formulaSnapshotWithEscrow = isAbsentee
          ? { ...JSON.parse(calc.formula_snapshot), absentee_landlord: true, escrow_account: escrowAccount, payee_routed_to: 'TRIBUNAL_ESCROW' }
          : JSON.parse(calc.formula_snapshot);

        await this.repo.createPayrollLine({
          id: crypto.randomUUID(),
          payroll_id: payroll.id,
          share_reg_id: share.share_reg_id,
          claim_id: share.claim_id,
          owner_id: share.owner_id,
          landowner_name: share.owner_name,
          payee_pan_last4: share.pan_last4,
          payee_type: payeeType,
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
          formula_snapshot: JSON.stringify(formulaSnapshotWithEscrow),
          rate_snapshot: calc.rate_snapshot,
          entry_by: request.created_by || 'system',
        });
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
