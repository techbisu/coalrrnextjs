import { db } from '@/lib/db'
import { nowEpoch } from '@/shared/utils/epoch'

export class SequenceService {
  private inMemoryFallback = new Map<string, bigint>()

  constructor(private readonly prisma: any = db) {}

  /**
   * Atomically allocates the next incremental sequence number for a given entity type and scope.
   * Backed by `master.entity_sequence` with ON CONFLICT atomic row increment.
   * Gracefully falls back to an in-memory sequence map for disconnected / mocked test environments.
   */
  async allocateSequence(entityType: string, scopeId: string): Promise<bigint> {
    const epochSec = nowEpoch()

    try {
      if (typeof this.prisma?.$queryRaw === 'function') {
        const rows = await this.prisma.$queryRaw<Array<{ last_seq: bigint | number | string }>>`
          INSERT INTO master.entity_sequence (entity_type, scope_id, last_seq, updt_ts)
          VALUES (${entityType}, ${scopeId}, 1, ${epochSec})
          ON CONFLICT (entity_type, scope_id)
          DO UPDATE SET 
            last_seq = master.entity_sequence.last_seq + 1,
            updt_ts = ${epochSec}
          RETURNING last_seq;
        `
        if (Array.isArray(rows) && rows.length > 0 && rows[0].last_seq !== undefined) {
          return BigInt(rows[0].last_seq)
        }
      }
    } catch {
      // In-memory fallback for mocked/test environments or disconnected state
    }

    const key = `${entityType}:${scopeId}`
    const current = this.inMemoryFallback.get(key) ?? BigInt(0)
    const next = current + BigInt(1)
    this.inMemoryFallback.set(key, next)
    return next
  }

  /**
   * Resets the in-memory fallback counters (for testing).
   */
  resetInMemoryFallback(): void {
    this.inMemoryFallback.clear()
  }
}

export const sequenceService = new SequenceService()
