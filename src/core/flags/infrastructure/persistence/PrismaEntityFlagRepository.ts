import { db } from '@/lib/db'
import { IEntityFlagRepository } from '../../interfaces/IEntityFlagRepository'
import { EntityFlagRecord, SetEntityFlagOptions, SetEntityFlagParams } from '../../types/entity-flag.types'

export class PrismaEntityFlagRepository implements IEntityFlagRepository {
  private get flagDb() {
    return (db as any).entity_flag
  }

  async get(entityType: string, entityId: string, flagCode: string): Promise<EntityFlagRecord | null> {
    if (!this.flagDb) return null
    const record = await this.flagDb.findUnique({
      where: {
        entity_type_entity_id_flag_code: {
          entity_type: entityType,
          entity_id: entityId,
          flag_code: flagCode,
        },
      },
    })
    return (record as EntityFlagRecord) || null
  }

  async getAll(entityType: string, entityId: string): Promise<EntityFlagRecord[]> {
    if (!this.flagDb) return []
    const records = await this.flagDb.findMany({
      where: {
        entity_type: entityType,
        entity_id: entityId,
      },
      orderBy: {
        entry_ts: 'asc',
      },
    })
    return (records as EntityFlagRecord[]) || []
  }

  async set(
    entityType: string,
    entityId: string,
    flagCode: string,
    flagValue: any,
    options?: SetEntityFlagOptions
  ): Promise<EntityFlagRecord> {
    return this.setDirect({
      entityType,
      entityId,
      flagCode,
      flagValue,
      source: options?.source ?? 'SYSTEM',
      isOverridden: options?.isOverridden ?? false,
      overrideReason: options?.overrideReason ?? null,
      entryBy: options?.entryBy ?? 'system',
    })
  }

  async setDirect(params: SetEntityFlagParams): Promise<EntityFlagRecord> {
    const {
      entityType,
      entityId,
      flagCode,
      flagValue,
      source = 'SYSTEM',
      isOverridden = false,
      overrideReason = null,
      entryBy = 'system',
    } = params

    if (!this.flagDb) return { id: 'temp', entity_type: entityType, entity_id: entityId, flag_code: flagCode, flag_value: flagValue, source, is_overridden: isOverridden, override_reason: overrideReason, entry_by: entryBy, entry_ts: new Date(), updt_by: entryBy, updt_ts: new Date() } as EntityFlagRecord

    const record = await this.flagDb.upsert({
      where: {
        entity_type_entity_id_flag_code: {
          entity_type: entityType,
          entity_id: entityId,
          flag_code: flagCode,
        },
      },
      update: {
        flag_value: flagValue,
        source: source,
        updt_by: entryBy,
        updt_ts: new Date(),
      },
      create: {
        entity_type: entityType,
        entity_id: entityId,
        flag_code: flagCode,
        flag_value: flagValue,
        source: source,
        entry_by: entryBy,
        updt_by: entryBy,
      },
    })

    return record as EntityFlagRecord
  }

  async delete(entityType: string, entityId: string, flagCode: string): Promise<boolean> {
    try {
      if (!this.flagDb) return false
      await this.flagDb.delete({
        where: {
          entity_type_entity_id_flag_code: {
            entity_type: entityType,
            entity_id: entityId,
            flag_code: flagCode,
          },
        },
      })
      return true
    } catch {
      return false
    }
  }

  async exists(entityType: string, entityId: string, flagCode: string): Promise<boolean> {
    if (!this.flagDb) return false
    const count = await this.flagDb.count({
      where: {
        entity_type: entityType,
        entity_id: entityId,
        flag_code: flagCode,
      },
    })
    return count > 0
  }
}
