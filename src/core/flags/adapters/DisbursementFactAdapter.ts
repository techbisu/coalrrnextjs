import { IFactSourceAdapter } from '../interfaces/IFactSourceAdapter'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { disbursementRepository } from '@/infrastructure/di/modules/disbursement.di'

/**
 * DisbursementFactAdapter (Module 8 - J.1).
 *
 * Resolves authoritative domain data, workflow states, and statutory parameters
 * for Disbursement Orders (disbursement_order).
 * Primary key `entityId` is the `order_id` UUID string.
 */
export class DisbursementFactAdapter implements IFactSourceAdapter {
  readonly entityType = CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER

  async resolveDomainFacts(entityId: string): Promise<Record<string, any>> {
    try {
      const order = await disbursementRepository.findOrderById(entityId)
      if (!order) {
        return {}
      }

      const lines = order.lines || []
      const totalAmount = Number(order.total_amount || 0)
      const amountLand = Number(order.amount_land || 0)
      const amountRnr = Number(order.amount_rnr || 0)

      const monetaryInLieuCount = lines.filter((l) => Boolean(l.monetary_in_lieu)).length

      return {
        order_id: order.order_id,
        order_no: order.order_no,
        proposal_id: order.proposal_id,
        order_type: order.order_type,
        payee_type: order.payee_type,
        payee_citizen: order.payee_citizen,
        payee_pan_hash: order.payee_pan_hash,
        payee_pan_last4: order.payee_pan_last4,
        court_id: order.court_id,
        status: order.status,
        state: order.status,
        total_amount: totalAmount,
        amount_land: amountLand,
        amount_rnr: amountRnr,
        rtgs_urn: order.rtgs_urn,
        rtgs_status: order.rtgs_status,

        // Status flags
        is_draft: order.status === disbursementConfig.orderStatuses.DRAFT,
        is_convergence_verified: order.status === disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED,
        is_finance_approved: order.status === disbursementConfig.orderStatuses.FINANCE_APPROVED,
        is_executed: order.status === disbursementConfig.orderStatuses.EXECUTED,
        is_reconciled: order.status === disbursementConfig.orderStatuses.RECONCILED,
        is_failed_execution: order.status === disbursementConfig.orderStatuses.FAILED_EXECUTION,

        // Type flags
        is_tribunal: order.order_type === disbursementConfig.orderTypes.TRIBUNAL,
        is_annuity: order.order_type === disbursementConfig.orderTypes.ANNUITY,
        is_combined: order.order_type === disbursementConfig.orderTypes.COMBINED,
        is_land_only: order.order_type === disbursementConfig.orderTypes.LAND,
        is_rnr_only: order.order_type === disbursementConfig.orderTypes.RNR,

        // Line counts & flags
        line_count: lines.length,
        has_lines: lines.length > 0,
        monetary_in_lieu_count: monetaryInLieuCount,
        has_monetary_in_lieu: monetaryInLieuCount > 0,
        all_lines_land: lines.length > 0 && lines.every((l) => l.covers_land),
      }
    } catch {
      return {}
    }
  }
}
