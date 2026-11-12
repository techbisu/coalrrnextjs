/**
 * OutboxPoller — reads PENDING rows from outbox_events and delivers them
 * via an injected dispatch function (breaks circular dependency with
 * JobDispatcherService).
 *
 * The dispatch function is injected at call time — OutboxPoller has zero
 * knowledge of JobDispatcherService or BullMQ.
 *
 * Delivery strategy (Option C + B per AGENTS.md):
 *   Dev / no-Redis  → JobDispatcherService runs handler in-process immediately.
 *   Prod + Redis    → JobDispatcherService enqueues to BullMQ automatically.
 *
 * Locking uses SELECT ... FOR UPDATE SKIP LOCKED to safely fan out across
 * multiple pod replicas without double-delivery.
 */
import { v4 as uuidv4 } from 'uuid'
import { jobConfig } from '@/core/config/job.config'
import { NOTIFICATION_STATUSES } from '@/core/config/notification-channels.config'
import type { IOutboxRepository } from '@/core/notifications/repositories/IOutboxRepository'
import type { TenantTransactionContext } from '@/core/database/ITransactionManager'

export type DispatchFn = (
  jobName: string,
  payload: any,
  options?: { priority?: number; tenantContext?: TenantTransactionContext; executionScope?: 'tenant' | 'system' }
) => Promise<void>

export class OutboxPoller {
  constructor(private readonly outboxRepo?: IOutboxRepository) {}

  private async getRepository(): Promise<IOutboxRepository> {
    if (this.outboxRepo) return this.outboxRepo
    const { outboxRepository } = await import('@/infrastructure/di/Container')
    return outboxRepository as IOutboxRepository
  }

  async poll(
    dispatch: DispatchFn,
    batchSize = jobConfig.outboxBatchSize
  ): Promise<number> {
    const lockId = uuidv4()
    const repo = await this.getRepository()

    // ── 1. Claim a batch atomically (SKIP LOCKED → safe for concurrent pollers)
    const events = await repo.claimPendingBatch(batchSize, lockId)

    if (events.length === 0) return 0

    let delivered = 0

    for (const event of events) {
          try {
            // ── 2. Dispatch via the injected fn (dev=immediate, prod=BullMQ)
            const isOtp = (event.payload as any)?.data?.type === 'OTP'
            const rawPayload = event.payload as Record<string, unknown>
            // Read tenant_context from dedicated column (fallback to payload for backward compat)
            const tenantContext = (event as any).tenant_context as TenantTransactionContext | undefined
              ?? rawPayload?.__tenant_context as TenantTransactionContext | undefined
            const { __tenant_context: _storedContext, ...handlerPayload } = rawPayload ?? {}
            const dispatchOptions = {
              priority: isOtp ? 1 : 3,
              executionScope: tenantContext ? 'tenant' as const : 'system' as const,
              ...(tenantContext ? { tenantContext } : {}),
            }
            await dispatch('processDomainEvent', handlerPayload, dispatchOptions)

            // ── 3. Mark delivered via repository
            await repo.markProcessed(event.id, NOTIFICATION_STATUSES.DELIVERED)
            delivered++
      } catch (err: any) {
        const newAttempts = (event.attempts ?? 0) + 1
        const newStatus =
          newAttempts >= (event.max_attempts ?? jobConfig.outboxMaxAttempts)
            ? NOTIFICATION_STATUSES.FAILED
            : NOTIFICATION_STATUSES.PENDING

        await repo.markProcessed(
          event.id,
          newStatus,
          err.message ?? 'unknown error',
          newAttempts
        )
        console.error(
          `[OutboxPoller] Event ${event.id} failed (attempt ${newAttempts}):`,
          err.message
        )
      }
    }

    return delivered
  }
}

