import { db } from '@/lib/db';
import type { Prisma } from '@/lib/generated/prisma/client';
import {
  IOutboxRepository,
  OutboxEventDTO,
  OutboxEventRecord,
} from '@/core/notifications/repositories/IOutboxRepository';
import { NOTIFICATION_STATUSES } from '@/core/config/notification-channels.config';

export class PrismaOutboxRepository implements IOutboxRepository {
  async createEvent(
    event: OutboxEventDTO,
    tx?: Prisma.TransactionClient
  ): Promise<OutboxEventRecord> {
    const client: any = (tx as any) ?? db;
    const record = await client.outbox_events.create({
      data: {
        event_name: event.event_name,
        module: event.module,
        payload: event.payload as any,
        status: event.status ?? NOTIFICATION_STATUSES.PENDING,
        max_attempts: event.max_attempts ?? 5,
        tenant_context: (event.payload as any)?.tenant_context ?? null,
      },
    });

    return record as OutboxEventRecord;
  }

  async recoverStaleLocks(staleTimeoutMinutes = 5): Promise<number> {
    const timeout = Math.max(1, Math.floor(staleTimeoutMinutes || 5));
    const recovered = await db.$executeRaw`
      UPDATE public.outbox_events
      SET status = ${NOTIFICATION_STATUSES.PENDING}, locked_by = NULL
      WHERE status = ${NOTIFICATION_STATUSES.PROCESSING}
        AND (
          (updt_ts IS NOT NULL AND updt_ts < now() - (${timeout} * interval '1 minute'))
          OR (updt_ts IS NULL AND created_at < now() - (${timeout} * interval '1 minute'))
        )
    `;
    return Number(recovered);
  }

  async claimPendingBatch(
    batchSize: number,
    lockWorkerId: string
  ): Promise<OutboxEventRecord[]> {
    // 1. Recover stale locks left in PROCESSING by previous crashed workers
    await this.recoverStaleLocks();

    // 2. Atomically claim batch and return rows via UPDATE ... RETURNING *
    return db.$queryRaw<OutboxEventRecord[]>`
      UPDATE public.outbox_events
      SET status = ${NOTIFICATION_STATUSES.PROCESSING},
          locked_by = ${lockWorkerId}::uuid,
          updt_ts = now()
      WHERE id IN (
        SELECT id FROM public.outbox_events
        WHERE status = ${NOTIFICATION_STATUSES.PENDING} AND attempts < max_attempts
        ORDER BY created_at ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING *
    `;
  }

  async markProcessed(
    id: string,
    status: string,
    error?: string,
    attempts?: number
  ): Promise<void> {
    if (status === NOTIFICATION_STATUSES.DELIVERED) {
      await db.$executeRaw`
        UPDATE public.outbox_events
        SET status = ${status}, processed_at = now(), locked_by = NULL
        WHERE id = ${id}::uuid
      `;
    } else {
      await db.$executeRaw`
        UPDATE public.outbox_events
        SET status = ${status},
            attempts = COALESCE(${attempts}, attempts + 1),
            locked_by = NULL,
            error_msg = ${error ?? null}
        WHERE id = ${id}::uuid
      `;
    }
  }
}
