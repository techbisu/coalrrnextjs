import type { Prisma } from '@/lib/generated/prisma/client';

export interface OutboxEventDTO {
  event_name: string;
  module: string;
  payload: Record<string, any>;
  status?: string;
  max_attempts?: number;
}

export interface OutboxEventRecord {
  id: string;
  event_name: string;
  module: string;
  payload: any;
  status: string;
  attempts: number;
  max_attempts: number;
  locked_by: string | null;
  created_at: Date;
  processed_at: Date | null;
  error_msg: string | null;
  entry_by?: string | null;
  entry_ts?: Date | null;
  updt_by?: string | null;
  updt_ts?: Date | null;
}

export interface IOutboxRepository {
  /**
   * Persists an outbox event atomically. Optionally receives a transaction client.
   */
  createEvent(
    event: OutboxEventDTO,
    tx?: Prisma.TransactionClient
  ): Promise<OutboxEventRecord>;

  /**
   * Claims a batch of PENDING events using SKIP LOCKED concurrency protection.
   */
  claimPendingBatch(
    batchSize: number,
    lockWorkerId: string
  ): Promise<OutboxEventRecord[]>;

  /**
   * Marks an event as processed (DELIVERED, FAILED, or PENDING with incremented attempts).
   */
  markProcessed(
    id: string,
    status: string,
    error?: string,
    attempts?: number
  ): Promise<void>;

  /**
   * Recovers stale locks stranded in PROCESSING status from worker crashes.
   */
  recoverStaleLocks?(staleTimeoutMinutes?: number): Promise<number>;
}
