/**
 * EventBus — atomic outbox write + trigger-based polling.
 *
 * Flow:
 *  1. Write event row to `outbox_events` in the SAME DB transaction as the
 *     business operation (pass `tx` from `db.$transaction`).
 *  2. Dispatch a `pollOutbox` job via JobDispatcherService:
 *       - Dev:  OutboxPoller runs immediately in-process (Option C).
 *       - Prod: Enqueued to BullMQ/Redis worker (Option B).
 *     A separate 60-second BullMQ repeatable safety-net catches any orphaned
 *     rows that are missed (e.g. if the dispatcher call itself fails).
 *
 * No Vercel Cron, no external scheduler — self-contained.
 */
import type { Prisma } from '@/lib/generated/prisma/client'
import { NOTIFICATION_STATUSES } from '@/core/config/notification-channels.config'
import type { IOutboxRepository } from '@/core/notifications/repositories/IOutboxRepository'
import { getTenantTransactionContext } from '@/core/context/RequestContext'

export interface EventPayload {
  event_name: string
  module: string
  entity_id?: string | number | null
  user_id?: string
  data?: Record<string, unknown>
}

// Lazy import to avoid circular dependency (EventBus ← Container ← EventBus)
async function getDependencies() {
  const { jobDispatcher, outboxRepository } = await import('@/infrastructure/di/Container')
  return { jobDispatcher, outboxRepository: outboxRepository as IOutboxRepository }
}

export class EventBus {
  static async publish(
    payload: EventPayload,
    tx?: Prisma.TransactionClient
  ): Promise<void> {
    const { jobDispatcher, outboxRepository } = await getDependencies()
    const tenantContext = getTenantTransactionContext()

    // 1. Write atomically via IOutboxRepository
    // Include tenant_context as a separate field (not in payload)
    const { event_name, module, entity_id, user_id, data, ...rest } = payload as any
    const mergedPayload = {
      ...(data || {}),
      ...rest,
      event_name,  // Keep event_name in payload so processDomainEvent can read it from outbox_events.payload
      ...(entity_id !== undefined ? { entity_id } : {}),
      ...(user_id !== undefined ? { user_id } : {}),
    }

    const outboxEvent: any = {
      event_name,
      module,
      payload: mergedPayload,
      status: NOTIFICATION_STATUSES.PENDING,
    }
    if (tenantContext) {
      outboxEvent.tenant_context = tenantContext
    }

    await outboxRepository.createEvent(outboxEvent, tx)

    // 2. Trigger immediate poll — dev: in-process; prod: BullMQ
    //    Fire-and-forget: failure here is safe, the safety-net repeatable job
    //    will pick up the row within 60 seconds.
    jobDispatcher
      .dispatch('pollOutbox', {})
      .catch(err => console.error('[EventBus] pollOutbox dispatch failed (safety-net will retry):', err))
  }
}

