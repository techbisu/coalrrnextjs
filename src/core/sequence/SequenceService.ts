import { db } from '@/lib/db'
import { nowEpoch } from '@/shared/utils/epoch'

export class SequenceService {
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
    } catch (err) {
      // FAIL CLOSED: if the DB sequence query fails, do not fall back to an
      // in-memory sequence map — that would generate duplicate sequence numbers
      // across service instances. Throw instead.
      throw new Error(`Failed to allocate sequence for ${entityType}:${scopeId}: ${(err as Error).message}`)
    }
    // FAIL CLOSED: if the DB query did not return a sequence value, throw rather
    // than returning undefined.
    throw new Error(`Failed to allocate sequence for ${entityType}:${scopeId}: no sequence value returned`)
  }

}

export const sequenceService = new SequenceService()
