import { db } from '@/lib/db'
import crypto from 'crypto'
import {
  IEdxExchangeRepository,
  UpsertExchangeOutcomeParams,
} from '@/domain/interfaces/IEdxExchangeRepository'

export class PrismaEdxExchangeRepository implements IEdxExchangeRepository {
  async upsertExchangeOutcome(params: UpsertExchangeOutcomeParams): Promise<any> {
    const { entityType, entityId, exchangeType, status, outcomeCode, outcomePayload, recordedBy, remarks } = params

    // 1. Ensure external_exchange_type exists in master schema
    const existingType = await db.external_exchange_type.findUnique({
      where: { exchange_type: exchangeType },
    })

    if (!existingType) {
      await db.external_exchange_type.create({
        data: {
          exchange_type: exchangeType,
          description: `Simulated exchange type for ${exchangeType}`,
          expected_days: 30,
          is_blocking: true,
          outcome_schema: { outcome: { enum: [outcomeCode] } },
        },
      })
    }

    const nowTs = BigInt(Math.floor(Date.now() / 1000))
    const dispatchedTs = nowTs - BigInt(86400) // 1 day ago
    const dueTs = nowTs + BigInt(86400 * 30)   // 30 days due

    // 2. Check if an active exchange already exists for this entity + exchange_type
    const existingExchange = await db.exchange.findFirst({
      where: {
        entity_type: entityType,
        entity_id: entityId,
        exchange_type: exchangeType,
      },
    })

    if (existingExchange) {
      return db.exchange.update({
        where: { exchange_id: existingExchange.exchange_id },
        data: {
          status,
          recorded_by: recordedBy,
          recorded_ts: nowTs,
          returned_ts: nowTs,
          outcome_code: outcomeCode,
          outcome_payload: outcomePayload,
          remarks,
        },
      })
    }

    return db.exchange.create({
      data: {
        exchange_id: crypto.randomUUID(),
        entity_type: entityType,
        entity_id: entityId,
        exchange_type: exchangeType,
        status,
        dispatched_by: recordedBy,
        dispatched_ts: dispatchedTs,
        due_ts: dueTs,
        returned_ts: nowTs,
        recorded_by: recordedBy,
        recorded_ts: nowTs,
        outcome_code: outcomeCode,
        outcome_payload: outcomePayload,
        remarks,
      },
    })
  }
}
