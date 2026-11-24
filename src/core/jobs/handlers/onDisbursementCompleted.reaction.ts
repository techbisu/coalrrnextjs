import { employmentConfig } from '@/core/config/employment.config'
import type { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'

let _repo: INomineePoolRepository | null = null
export function setNomineePoolRepository(repo: INomineePoolRepository) {
  _repo = repo
}
export async function getNomineePoolRepository(): Promise<INomineePoolRepository> {
  if (!_repo) {
    const { nomineePoolRepository } = await import('@/infrastructure/di/modules/core.di')
    _repo = nomineePoolRepository
  }
  return _repo
}

export async function onDisbursementCompletedReaction(payload: any, repo?: INomineePoolRepository): Promise<void> {
  const repository = repo || (await getNomineePoolRepository())
  const lines = payload?.data?.lines || payload?.lines || []
  
  for (const line of lines) {
    // CRITICAL (Finding E.1 + E.2): Only revoke nominee pool contributions when the claimant
    // explicitly opted for monetary compensation in lieu of employment (Field 15 = true).
    // Revoking for ALL lines with share_reg_id destroyed statutory job rights for claimants
    // who chose employment — they must retain their nomination eligibility.
    if (line.share_reg_id && line.monetary_in_lieu === true) {
      await repository.revokeAllForShare(
        line.share_reg_id,
        'MONETARY_PAYOUT'
      )
    }

    // Finding G.1: For each line with claim_id, update claim state to 'Paid' and publish CLAIM_STATE_CHANGED
    if (line.claim_id) {
      try {
        const { db } = await import('@/lib/db')
        await db.$queryRaw`
          UPDATE claims.form_i_claim
          SET state = 'Paid', updt_ts = now()
          WHERE id = ${line.claim_id};
        `
      } catch {
        try {
          const { db } = await import('@/lib/db')
          await db.form_i_claim.update({
            where: { id: line.claim_id },
            data: { state: 'Paid' },
          })
        } catch (err) {
          console.error('[onDisbursementCompletedReaction] Failed to update claim state to Paid:', err)
        }
      }

      try {
        const { EventBus } = await import('@/core/notifications/EventBus')
        await EventBus.publish({
          event_name: 'CLAIM_STATE_CHANGED',
          module: 'claims',
          user_id: payload?.user_id || 'system',
          entity_id: line.claim_id,
          data: {
            claim_id: line.claim_id,
            previous_state: 'PaymentEligible',
            new_state: 'Paid',
            order_id: payload?.data?.order_id || payload?.entity_id,
            rtgs_urn: payload?.data?.rtgs_urn,
          },
        })
      } catch {
        // ignore if event bus fails in worker
      }
    }
  }
  
  console.log('[XorRevocationReaction] Processed DISBURSEMENT_COMPLETED for order:', payload?.data?.order_id || payload?.entity_id)
}

