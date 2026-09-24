import { processNotificationEvent } from './processNotificationEvent.job'
import { invalidateContextualDocumentsHandler } from './invalidateContextualDocuments.job'
import { onDisbursementCompletedReaction } from './onDisbursementCompleted.reaction'
import { onClaimPaymentEligibleReaction } from './onClaimPaymentEligible.reaction'

export const processDomainEventHandler = async (payload: any): Promise<void> => {
  const eventName = payload?.event_name || payload?.eventName || payload?.data?.event_name
  console.log(`[processDomainEvent.job] Processing domain event: ${eventName}`)
  
  if (!eventName) {
    console.warn(`[processDomainEvent.job] Payload missing valid event_name, skipping:`, payload)
    return
  }

  // 1. Process Notifications (Legacy behavior)
  try {
    await processNotificationEvent(payload)
  } catch (err) {
    console.error(`[processDomainEvent.job] Notification processing failed:`, err)
  }

  // 2. Process specific domain event subscribers
  try {
    if (eventName === 'PROPOSAL_RETURNED') {
      await invalidateContextualDocumentsHandler(payload)
    }
    if (eventName === 'DISBURSEMENT_COMPLETED') {
      await onDisbursementCompletedReaction(payload)
    }
    if (
      eventName === 'CLAIM_PAYMENT_ELIGIBLE' ||
      (eventName === 'CLAIM_STATE_CHANGED' &&
        (payload?.data?.state === 'PaymentEligible' ||
         payload?.data?.new_state === 'PaymentEligible' ||
         payload?.state === 'PaymentEligible'))
    ) {
      await onClaimPaymentEligibleReaction(payload)
    }
    if (eventName === 'ACQUISITION_NOTIFIED') {
      const proposalId = String(payload.entity_id || payload.data?.proposalId || payload.payload?.proposalId || '')
      const actor = String(payload.user_id || payload.data?.actor || 'system')
      if (proposalId) {
        // a) Call SatelliteFreezeService.captureFreezeSnapshot(...)
        const { satelliteFreezeService } = await import('@/modules/land-acquisition/services/SatelliteFreezeService')
        const triggerEvent = payload.data?.trigger_event || 'CBA_SEC_9'
        await satelliteFreezeService.captureFreezeSnapshot(proposalId, triggerEvent, actor)

        // b) Open claim intake: Create a claims.notification_publication record
        const { db } = await import('@/lib/db')
        const existingPub = await db.$queryRaw<any[]>`
          SELECT publication_id FROM claims.notification_publication
          WHERE proposal_id = ${proposalId}::uuid AND publication_type = 'CLAIM_INTAKE'
          LIMIT 1;
        `.catch(() => [] as any[])

        if (!existingPub || existingPub.length === 0) {
          const nowMs = BigInt(Date.now())
          const expiresMs = BigInt(Date.now() + 21 * 24 * 60 * 60 * 1000)
          const gazetteRef = payload.data?.gazette_ref ? String(payload.data.gazette_ref) : null
          await db.$executeRaw`
            INSERT INTO claims.notification_publication (
              publication_type, entity_type, entity_id, proposal_id, window_days, published_ts, window_expires_ts, is_window_clear, gazette_ref
            ) VALUES (
              'CLAIM_INTAKE', 'acq_land_schedule', ${proposalId}::uuid, ${proposalId}::uuid, 21, ${nowMs}, ${expiresMs}, false, ${gazetteRef}
            );
          `.catch((err: any) => {
            console.error('[processDomainEvent] Failed to create notification_publication:', err)
          })
        }

        // c) Spawn PAF census: Create a PAF process_instance and spawn initial tasks
        const { processInstanceService } = await import('@/core/workflow/services/ProcessInstanceService')
        const { taskWorkflowEngine } = await import('@/core/workflow/TaskWorkflowEngine')
        const { CHECKABLE_ENTITY_TYPES, MODULE_CODES } = await import('@/core/config/module-codes.config')

        const pafInstanceResult = await processInstanceService.getOrCreateInstance(
          CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          proposalId,
          MODULE_CODES.PAF_CENSUS,
          'PAF_REGISTRATION',
          actor,
          { proposalId, source: 'ACQUISITION_NOTIFIED' }
        )

        if (pafInstanceResult.isSuccess && pafInstanceResult.value?.id) {
          await taskWorkflowEngine.spawnPhaseTasks(
            MODULE_CODES.PAF_CENSUS,
            pafInstanceResult.value.id,
            'PAF_REGISTRATION',
            []
          )
        }

        console.log(`[processDomainEvent] ACQUISITION_NOTIFIED processed for proposal ${proposalId}: satellite freeze captured, claim intake window opened and PAF census scheduled.`)
      }
    }
  } catch (err) {
    console.error(`[processDomainEvent.job] Domain subscriber failed:`, err)
    throw err // Throw to mark the outbox event as failed for retries
  }
}
