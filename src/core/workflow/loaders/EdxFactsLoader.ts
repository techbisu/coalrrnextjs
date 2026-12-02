import { db } from '@/lib/db'

export interface EdxFact {
  status: string
  outcomeCode?: string | null
  outcomePayload?: any
}

export class EdxFactsLoader {
  /**
   * Loads the latest statutory exchanges for an entity.
   * Orders by recorded_ts desc, dispatched_ts desc so the newest status takes precedence.
   */
  async loadFacts(
    entityType: string,
    entityId: string,
    tx?: any
  ): Promise<Record<string, EdxFact>> {
    const client = (tx ?? db) as any
    if (!client?.exchange?.findMany) {
      return {}
    }
    const exchanges = await client.exchange.findMany({
      where: {
        entity_type: entityType,
        entity_id: entityId,
        status: { in: ['DISPATCHED', 'RECORDED'] },
      },
      orderBy: [
        { recorded_ts: 'desc' },
        { dispatched_ts: 'desc' },
      ],
    })

    const facts: Record<string, EdxFact> = {}
    for (const ex of exchanges) {
      if (!facts[ex.exchange_type]) {
        facts[ex.exchange_type] = {
          status: ex.status,
          outcomeCode: ex.outcome_code,
          outcomePayload: ex.outcome_payload,
        }
      }
    }

    return facts
  }
}

export const edxFactsLoader = new EdxFactsLoader()
