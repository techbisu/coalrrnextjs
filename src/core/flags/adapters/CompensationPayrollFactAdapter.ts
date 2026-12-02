import Decimal from 'decimal.js'
import { IFactSourceAdapter } from '../interfaces/IFactSourceAdapter'
import { CHECKABLE_ENTITY_TYPES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { proposalConfig } from '@/core/config/proposal.config'
import { db } from '@/lib/db'

/**
 * CompensationPayrollFactAdapter
 *
 * Resolves authoritative domain data, derived facts, and statutory parameters
 * for Compensation Payrolls (compensation_payroll).
 * Primary key `entityId` is the `payroll.compensation.id` UUID string.
 */
export class CompensationPayrollFactAdapter implements IFactSourceAdapter {
  readonly entityType = CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL

  async resolveDomainFacts(entityId: string): Promise<Record<string, any>> {
    const payroll = await db.compensation_payroll.findUnique({
      where: { id: entityId },
      include: {
        compensation_payroll_line: true,
      },
    })

    if (!payroll) {
      return {}
    }

    const payrollAny = payroll as any
    let proposal: any = null
    if (payrollAny.proposal_id) {
      proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: payrollAny.proposal_id },
      })
    }

    let project: any = null
    const projCd = payroll.proj_cd || (payroll as any).project_id
    if (projCd) {
      project = await db.project.findUnique({
        where: { projCd: String(projCd) },
      })
    }

    const lines = payroll.compensation_payroll_line || []
    const lineTotal = lines.reduce(
      (acc, l) => acc.plus(new Decimal(String(l.total_award || 0))),
      new Decimal(0)
    )
    const headerTotal = new Decimal(String(payroll.total_award || 0))
    const isReconciled = lines.length > 0 && lineTotal.equals(headerTotal)

    let metaObj: Record<string, any> = {}
    if (payroll.meta) {
      try {
        metaObj = typeof payroll.meta === 'string' ? JSON.parse(payroll.meta) : (payroll.meta as Record<string, any>)
      } catch {
        metaObj = {}
      }
    }

    const antiDupSignatures = Array.isArray(metaObj.anti_duplication_signatures)
      ? metaObj.anti_duplication_signatures
      : []
    const antiDuplicationSigned = antiDupSignatures.length >= 4

    const acqModeId = Number(payrollAny.acq_mode_id || proposal?.acq_mode_id || ACQ_MODE_ID.RFCTLARR)
    const isRfctlarr = acqModeId === ACQ_MODE_ID.RFCTLARR
    const isCba = acqModeId === ACQ_MODE_ID.CBA
    const isDirectPurchase = acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE

    const budgetCeiling = new Decimal(String((project as any)?.budget_ceiling || (project as any)?.landBudget || 0))
    const budgetExceeded = budgetCeiling.gt(0) ? headerTotal.gt(budgetCeiling) : false
    const isWithinPrLimit = budgetCeiling.gt(0) ? headerTotal.lte(budgetCeiling) : true

    const hasAssetValues = lines.some((l) => l.asset_value != null && new Decimal(String(l.asset_value)).gt(0))
    const assetCertificatesUploaded = hasAssetValues
      ? lines.every((l) => {
          if (l.asset_value != null && new Decimal(String(l.asset_value)).gt(0)) {
            const certs = (l as any).valuation_cert_file_ids
            return Array.isArray(certs) && certs.length > 0
          }
          return true
        })
      : true
    const monetaryInLieu = lines.some((l) => Boolean(l.monetary_in_lieu))
    const formViiAttached = Boolean(metaObj.form_vii_file_id || metaObj.form_vii_attached || (project as any)?.form_vii_file_id)

    return {
      payroll_id: payroll.id,
      payroll_code: payroll.payroll_code,
      proposal_id: payrollAny.proposal_id,
      proj_cd: projCd,
      project_id: projCd,
      acq_mode_id: acqModeId,
      acq_mode: acqModeId,
      status: payroll.state,
      state: payroll.state,
      stage: payroll.state,
      current_state: payroll.state,
      // Legacy show_if compatibility key backed by compensation_payroll.state
      current_stage_cd: payroll.state,
      total_award_amount: headerTotal.toNumber(),
      total_award: headerTotal.toNumber(),
      payee_count: payroll.landowner_count,
      landowner_count: payroll.landowner_count,
      award_no: payrollAny.award_no,
      has_award_no: Boolean(payrollAny.award_no),
      // Canonical published state per CompensationPayrollStateEnum / M34 workflow seeds / PublishAwardUseCase
      is_published: Boolean(payrollAny.award_no && payroll.state === 'AWARD_PUBLISHED'),

      // Statutory Mode Flags
      payroll_type: isRfctlarr ? 'RFCTLARR' : isCba ? 'CBA' : isDirectPurchase ? 'DIRECT_PURCHASE' : 'OTHER',
      is_rfctlarr: isRfctlarr,
      is_cba: isCba,
      is_direct_purchase: isDirectPurchase,
      solatium_percentage: isRfctlarr ? 100 : isCba ? 30 : 0,
      escalation_percentage: isRfctlarr || isCba ? 12 : 0,
      multiplication_factor: Number(payroll.multiplication_factor || 1.0),
      is_s14_agreed: Boolean((payroll as any).is_s14_agreed),

      // Compliance & Statutory Gates
      valuation_reconciled: isReconciled,
      reconciliation_required: true,
      reconciliation_clear: isReconciled,
      anti_duplication_signed: antiDuplicationSigned,
      anti_duplication_clear: antiDuplicationSigned,
      anti_dup_signature_count: antiDupSignatures.length,
      line_count: lines.length,
      has_payees: lines.length > 0,
      monetary_in_lieu: monetaryInLieu,
      asset_certificates_uploaded: assetCertificatesUploaded,
      form_vii_attached: formViiAttached,

      // Financial Limits
      budget_ceiling: budgetCeiling.toNumber(),
      budget_exceeded: budgetExceeded,
      is_within_pr_limit: isWithinPrLimit,
      requires_board_approval: budgetExceeded || headerTotal.gt(proposalConfig.boardApprovalThresholds.areaGmDelegationLimitLakhs * 100000),
    }
  }
}
