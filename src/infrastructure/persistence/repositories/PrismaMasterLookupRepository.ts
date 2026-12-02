import { db } from '@/lib/db'
import {
  IMasterLookupRepository,
  MasterLookupQueryParams,
} from '@/domain/repositories/IMasterLookupRepository'

export class PrismaMasterLookupRepository implements IMasterLookupRepository {
  async findLookupRecords(params: MasterLookupQueryParams): Promise<any[]> {
    const { modelName, whereWithBigInt, whereWithNumber, orderBy, take = 2000 } = params

    try {
      return await (db as any)[modelName].findMany({
        where: whereWithBigInt ?? whereWithNumber,
        take,
        orderBy,
      })
    } catch {
      if (whereWithNumber !== undefined) {
        return await (db as any)[modelName].findMany({
          where: whereWithNumber,
          take,
          orderBy,
        })
      }
      return []
    }
  }

  async getLatestMasterVersion(): Promise<string> {
    const results = await Promise.allSettled([
      db.$queryRaw<[{ max: bigint | null }]>`SELECT MAX(updt_ts) as max FROM master.state`,
      db.$queryRaw<[{ max: bigint | null }]>`SELECT MAX(updt_ts) as max FROM master.district`,
      db.$queryRaw<[{ max: bigint | null }]>`SELECT MAX(updt_ts) as max FROM master.block`,
      db.$queryRaw<[{ max: bigint | null }]>`SELECT MAX(updt_ts) as max FROM master.mouza`,
      db.$queryRaw<[{ max: bigint | null }]>`SELECT MAX(updt_ts) as max FROM master.village`,
      db.$queryRaw<[{ max: bigint | null }]>`SELECT MAX(updt_ts) as max FROM master.ps`,
      db.$queryRaw<[{ max: bigint | null }]>`SELECT MAX(updt_ts) as max FROM master.mine`,
      db.$queryRaw<[{ max: bigint | null }]>`SELECT MAX(updt_ts) as max FROM master.area`,
    ])

    const maxTs = results
      .filter((r): r is PromiseFulfilledResult<[{ max: bigint | null }]> => r.status === 'fulfilled')
      .map((r) => r.value[0]?.max ?? BigInt(0))
      .reduce((a, b) => (a > b ? a : b), BigInt(0))

    return String(maxTs)
  }

  async getAreas(activeOnly = true): Promise<Array<{ area_cd: string; area_en: string }>> {
    return db.area.findMany({
      where: activeOnly ? { is_active: true } : undefined,
      select: { area_cd: true, area_en: true },
      orderBy: { area_en: 'asc' },
    })
  }

  async getMines(
    activeOnly = true
  ): Promise<Array<{ mine_cd: string; mine_en: string; area_cd: string | null }>> {
    return db.mine.findMany({
      where: activeOnly ? { is_active: true } : undefined,
      select: { mine_cd: true, mine_en: true, area_cd: true },
      orderBy: { mine_en: 'asc' },
    })
  }

  async getApprovedMouzaLgdsByProject(projCd: string): Promise<bigint[]> {
    const locations = await db.projAprvLocation.findMany({
      where: {
        delTs: null,
        mouzaLgd: { gt: BigInt(0) },
        approval: {
          projCd,
          isActive: true,
          delTs: null,
        },
      },
      select: {
        mouzaLgd: true,
      },
      distinct: ['mouzaLgd'],
    })

    return locations.map((loc) => loc.mouzaLgd)
  }
}
