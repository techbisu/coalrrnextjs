import { employmentConfig } from '@/core/config/employment.config'
import type { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'
import { CHECKABLE_ENTITY_TYPES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { CLAIM_STATES } from '@/core/config/claims.config'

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

export async function onDisbursementCompletedReaction(
  payload: any,
  repo?: INomineePoolRepository,
  dbClient?: any
): Promise<void> {
  const repository = repo || (await getNomineePoolRepository())
  const lines = payload?.data?.lines || payload?.lines || []
  const actor = String(payload?.user_id || 'system')
  const orderId = payload?.data?.order_id || payload?.data?.batch_id || payload?.entity_id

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

    // Finding G.1: For each line with claim_id, update claim state to 'PAID' and publish CLAIM_STATE_CHANGED
    if (line.claim_id) {
      try {
        const { db } = dbClient ? { db: dbClient } : await import('@/lib/db')
        await db.$queryRaw`
          UPDATE claims.form_i_claim
          SET state = ${CLAIM_STATES.PAID}, updt_ts = now()
          WHERE id = ${line.claim_id};
        `
      } catch {
        try {
          const { db } = dbClient ? { db: dbClient } : await import('@/lib/db')
          await db.form_i_claim?.update?.({
            where: { id: line.claim_id },
            data: { state: CLAIM_STATES.PAID },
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
          user_id: actor,
          entity_id: line.claim_id,
          data: {
            claim_id: line.claim_id,
            previous_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
            new_state: CLAIM_STATES.PAID,
            remark: 'Conflict: claim state before settlement was PAYMENT_ELIGIBLE, not DRAFTING.',
            order_id: orderId,
            previous_previous_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
            rtgs_urn: payload?.data?.rtgs_urn,
          },
        })
      } catch {
        // ignore if event bus fails in worker
      }
    }
  }

  // Vulnerability 4: Automated sync of settled compensation to master.plot_purchase_status & plot_schedule
  if (orderId) {
    try {
      const { disbursementRepository } = await import('@/infrastructure/di/modules/disbursement.di')
      if (typeof disbursementRepository?.syncSettledBatchToPurchaseStatus === 'function') {
        await disbursementRepository.syncSettledBatchToPurchaseStatus(orderId, actor, dbClient).catch(() => {})
      }
    } catch {}
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Phase 3 Automated Reactions: Mode-specific Post-Disbursement Routing
  // ══════════════════════════════════════════════════════════════════════════
  let proposalId = payload?.data?.proposal_id || payload?.proposal_id || payload?.data?.order?.proposal_id
  let acqModeId = payload?.data?.acq_mode_id != null ? Number(payload.data.acq_mode_id) : null

  try {
    const { db } = dbClient ? { db: dbClient } : await import('@/lib/db')

    // If proposalId is not directly in payload, lookup via order record
    if (!proposalId && orderId) {
      try {
        if (typeof db.order?.findUnique === 'function') {
          const ord = await db.order.findUnique({
            where: { order_id: orderId },
            select: { proposal_id: true },
          })
          if (ord?.proposal_id) proposalId = ord.proposal_id
        } else if (typeof db.$queryRaw === 'function') {
          const ordRows = await db.$queryRaw<Array<{ proposal_id: string }>>`
            SELECT proposal_id FROM disbursement.order WHERE order_id = ${orderId}::uuid LIMIT 1;
          `
          if (ordRows?.[0]?.proposal_id) proposalId = ordRows[0].proposal_id
        }
      } catch { }
    }

    // Resolve acq_mode_id from acq_proposal if not yet resolved
    if (proposalId && acqModeId == null) {
      try {
        if (typeof db.acq_proposal?.findUnique === 'function') {
          const prop = await db.acq_proposal.findUnique({
            where: { proposal_id: proposalId },
            select: { acq_mode_id: true },
          })
          if (prop?.acq_mode_id != null) acqModeId = Number(prop.acq_mode_id)
        } else if (typeof db.$queryRaw === 'function') {
          const propRows = await db.$queryRaw<Array<{ acq_mode_id: number | bigint }>>`
            SELECT acq_mode_id FROM acquisition.acq_proposal WHERE proposal_id = ${proposalId}::uuid LIMIT 1;
          `
          if (propRows?.[0]?.acq_mode_id != null) acqModeId = Number(propRows[0].acq_mode_id)
        }
      } catch { }
    }

    if (proposalId && acqModeId != null) {
      const { EventBus } = await import('@/core/notifications/EventBus')
      const epochNow = Math.floor(Date.now() / 1000)

      // Mode 1 (CBA Act 1957): Mark ready for Central Govt Section 11 Statutory Vesting
      if (acqModeId === ACQ_MODE_ID.CBA) {
        try {
          if (typeof db.manual_milestone?.create === 'function') {
            await db.manual_milestone.create({
              data: {
                entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
                entity_id: proposalId,
                milestone_type: 'SECTION_11_NOTIFICATION',
                outcome: 'READY',
                remarks: 'Central Govt Section 11 Statutory Vesting ready post-disbursement settlement (s11_vesting_ready)',
                entry_by: actor,
                entry_ts: new Date(),
              },
            })
          }
        } catch { }

        try {
          if (typeof db.plot_schedule?.updateMany === 'function') {
            await db.plot_schedule.updateMany({
              where: { proposal_id: proposalId },
              data: {
                poss_remarks: 's11_vesting_ready',
                updt_by: actor,
                updt_ts: epochNow,
              },
            })
          }
        } catch { }

        try {
          await EventBus.publish({
            event_name: 'S11_VESTING_READY',
            module: 'acquisition',
            user_id: actor,
            entity_id: proposalId,
            data: {
              proposal_id: proposalId,
              acq_mode_id: ACQ_MODE_ID.CBA,
              flag: 's11_vesting_ready',
              order_id: orderId,
            },
          })
        } catch { }
      }

      // Mode 2 (RFCTLARR Act 2013): Mark ready for State Revenue Land Mutation & Section 38 satisfied
      if (acqModeId === ACQ_MODE_ID.RFCTLARR) {
        try {
          if (typeof db.manual_milestone?.create === 'function') {
            await db.manual_milestone.create({
              data: {
                entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
                entity_id: proposalId,
                milestone_type: 'MUTATION_READY',
                outcome: 'READY',
                remarks: 'State Revenue Land Mutation ready post-disbursement settlement (mutation_ready)',
                entry_by: actor,
                entry_ts: new Date(),
              },
            })
            await db.manual_milestone.create({
              data: {
                entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
                entity_id: proposalId,
                milestone_type: 'SECTION_38_DEPOSIT',
                outcome: 'SATISFIED',
                remarks: 'Section 38 statutory deposit condition satisfied; unblocks physical possession in Module 9',
                entry_by: actor,
                entry_ts: new Date(),
              },
            })
          }
        } catch { }

        try {
          if (typeof db.plot_schedule?.updateMany === 'function') {
            await db.plot_schedule.updateMany({
              where: { proposal_id: proposalId },
              data: {
                poss_remarks: 'mutation_ready; section_38_satisfied',
                updt_by: actor,
                updt_ts: epochNow,
              },
            })
          }
        } catch { }

        try {
          await EventBus.publish({
            event_name: 'MUTATION_READY',
            module: 'acquisition',
            user_id: actor,
            entity_id: proposalId,
            data: {
              proposal_id: proposalId,
              acq_mode_id: ACQ_MODE_ID.RFCTLARR,
              flag: 'mutation_ready',
              order_id: orderId,
            },
          })
          await EventBus.publish({
            event_name: 'SECTION_38_DEPOSIT_SATISFIED',
            module: 'possession',
            user_id: actor,
            entity_id: proposalId,
            data: {
              proposal_id: proposalId,
              acq_mode_id: ACQ_MODE_ID.RFCTLARR,
              unblocks_possession: true,
              order_id: orderId,
            },
          })
        } catch { }
      }

      // Mode 6 (Direct Purchase): Mark sale deed consideration as settled
      if (acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
        try {
          if (typeof db.manual_milestone?.create === 'function') {
            await db.manual_milestone.create({
              data: {
                entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
                entity_id: proposalId,
                milestone_type: 'DEED_CONSIDERATION_SETTLED',
                outcome: 'SETTLED',
                remarks: 'Sale deed consideration settled post-disbursement (deed_consideration_settled)',
                entry_by: actor,
                entry_ts: new Date(),
              },
            })
          }
        } catch { }

        try {
          if (typeof db.plot_schedule?.updateMany === 'function') {
            await db.plot_schedule.updateMany({
              where: { proposal_id: proposalId },
              data: {
                poss_remarks: 'deed_consideration_settled',
                updt_by: actor,
                updt_ts: epochNow,
              },
            })
          }
        } catch { }

        try {
          await EventBus.publish({
            event_name: 'DEED_CONSIDERATION_SETTLED',
            module: 'acquisition',
            user_id: actor,
            entity_id: proposalId,
            data: {
              proposal_id: proposalId,
              acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
              flag: 'deed_consideration_settled',
              order_id: orderId,
            },
          })
        } catch { }
      }
    }
  } catch (err: any) {
    console.warn('[onDisbursementCompletedReaction] Mode reaction warning:', err?.message)
  }

  console.log('[XorRevocationReaction] Processed DISBURSEMENT_COMPLETED for order:', orderId)
}
