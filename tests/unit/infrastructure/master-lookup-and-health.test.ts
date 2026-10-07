import { describe, it, expect, vi } from 'vitest'
import { HealthService } from '@/core/health/services/HealthService'
import { IHealthCheckRepository } from '@/domain/repositories/IHealthCheckRepository'
import { PrismaMasterLookupRepository } from '@/infrastructure/persistence/repositories/PrismaMasterLookupRepository'
import { db } from '@/lib/db'

describe('HealthService Unit Tests', () => {
  it('returns database health status from health repository', async () => {
    const mockRepo: IHealthCheckRepository = {
      checkDatabase: vi.fn().mockResolvedValue({ status: 'up', responseTime: 12 }),
    }
    const service = new HealthService(mockRepo)
    const result = await service.checkDatabase()

    expect(result.status).toBe('up')
    expect(result.responseTime).toBe(12)
    expect(mockRepo.checkDatabase).toHaveBeenCalledTimes(1)
  })

  it('handles down status from repository', async () => {
    const mockRepo: IHealthCheckRepository = {
      checkDatabase: vi.fn().mockResolvedValue({ status: 'down', error: 'Connection refused' }),
    }
    const service = new HealthService(mockRepo)
    const result = await service.checkDatabase()

    expect(result.status).toBe('down')
    expect(result.error).toBe('Connection refused')
  })
})

describe('PrismaMasterLookupRepository Unit Tests', () => {
  it('finds lookup records with fallback on catch', async () => {
    const repo = new PrismaMasterLookupRepository()
    const findManySpy = vi.spyOn((db as any).project, 'findMany')
      .mockRejectedValueOnce(new Error('BigInt serialization failed'))
      .mockResolvedValueOnce([{ proj_cd: 'PROJ_01', proj_name_en: 'Project 1' }])

    const records = await repo.findLookupRecords({
      modelName: 'project',
      whereWithBigInt: { id: BigInt(1) },
      whereWithNumber: { id: 1 },
      orderBy: { proj_name_en: 'asc' },
    })

    expect(findManySpy).toHaveBeenCalledTimes(2)
    expect(records).toEqual([{ proj_cd: 'PROJ_01', proj_name_en: 'Project 1' }])
    findManySpy.mockRestore()
  })

  it('retrieves areas and mines', async () => {
    const repo = new PrismaMasterLookupRepository()
    const areaSpy = vi.spyOn(db.area, 'findMany').mockResolvedValueOnce([
      { area_cd: 'A01', area_en: 'Area 1' } as any,
    ])
    const mineSpy = vi.spyOn(db.mine, 'findMany').mockResolvedValueOnce([
      { mine_cd: 'M01', mine_en: 'Mine 1', area_cd: 'A01' } as any,
    ])

    const areas = await repo.getAreas(true)
    const mines = await repo.getMines(true)

    expect(areas).toEqual([{ area_cd: 'A01', area_en: 'Area 1' }])
    expect(mines).toEqual([{ mine_cd: 'M01', mine_en: 'Mine 1', area_cd: 'A01' }])

    areaSpy.mockRestore()
    mineSpy.mockRestore()
  })
})
