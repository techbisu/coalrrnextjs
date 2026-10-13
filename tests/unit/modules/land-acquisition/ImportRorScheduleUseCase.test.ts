import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ImportRorScheduleUseCase } from '@/application/use-cases/land-acquisition/ImportRorScheduleUseCase'

describe('ImportRorScheduleUseCase', () => {
  const mockTx = {
    land_plot: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    land_owner: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    khatian_share: {
      findFirst: vi.fn(),
    },
  }

  const mockTxManager = {
    runInTransaction: vi.fn(async (cb) => cb(mockTx)),
  } as any

  const mockKhatianRepo = {
    getOrCreate: vi.fn(),
  } as any

  const mockKhatianPlotRepo = {
    getOrCreate: vi.fn(),
  } as any

  const mockKhatianShareRepo = {
    create: vi.fn(),
  } as any

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fails loud when plot share sum does not match total_ror_area (BR-21 violation)', async () => {
    const useCase = new ImportRorScheduleUseCase(
      mockTxManager,
      mockKhatianRepo,
      mockKhatianPlotRepo,
      mockKhatianShareRepo
    )

    const result = await useCase.execute({
      mouza_lgd: 551001,
      actor: 'surveyor-1',
      plots: [
        {
          plot_no: '215',
          total_ror_area: 2.0000,
          khatians: [
            {
              khatian_no: '101',
              plot_share_acres: 0.5000,
              owners: [
                { full_name: 'Ramesh Mahato', share_acres: 0.5000 },
              ],
            },
            {
              khatian_no: '102',
              plot_share_acres: 0.3000,
              owners: [
                { full_name: 'Sita Mahato', share_acres: 0.3000 },
              ],
            },
            // Sum = 0.5 + 0.3 = 0.8 ac != 2.0 ac!
          ],
        },
      ],
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('RoR Closure Error: Plot 215 sum of shares (0.8000 ac) does not match gross total_ror_area (2.0000 ac)')
    expect(mockTxManager.runInTransaction).not.toHaveBeenCalled()
  })

  it('fails loud when owner shares under khatian do not match khatian plot extent', async () => {
    const useCase = new ImportRorScheduleUseCase(
      mockTxManager,
      mockKhatianRepo,
      mockKhatianPlotRepo,
      mockKhatianShareRepo
    )

    const result = await useCase.execute({
      mouza_lgd: 551001,
      actor: 'surveyor-1',
      plots: [
        {
          plot_no: '215',
          total_ror_area: 1.0000,
          khatians: [
            {
              khatian_no: '101',
              plot_share_acres: 1.0000, // declared 1.0
              owners: [
                { full_name: 'Ramesh Mahato', share_acres: 0.4000 }, // sum = 0.4 != 1.0
              ],
            },
          ],
        },
      ],
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('RoR Closure Error: Khatian 101 on Plot 215 sum of owner shares (0.4000 ac) does not match khatian plot extent (1.0000 ac)')
  })

  it('successfully ingests valid RoR data with perfect closure', async () => {
    mockTx.land_plot.findFirst.mockResolvedValue(null)
    mockTx.land_plot.create.mockResolvedValue({ plot_id: BigInt(215) })
    mockKhatianRepo.getOrCreate.mockResolvedValue({ khatian_id: 'khat-101' })
    mockKhatianPlotRepo.getOrCreate.mockResolvedValue({ khatian_plot_id: 'kp-1' })
    mockTx.land_owner.findFirst.mockResolvedValue(null)
    mockTx.land_owner.create.mockResolvedValue({ owner_id: 'ramesh-uuid' })
    mockTx.khatian_share.findFirst.mockResolvedValue(null)
    mockKhatianShareRepo.create.mockResolvedValue({ share_id: 'share-01' })

    const useCase = new ImportRorScheduleUseCase(
      mockTxManager,
      mockKhatianRepo,
      mockKhatianPlotRepo,
      mockKhatianShareRepo
    )

    const result = await useCase.execute({
      mouza_lgd: 551001,
      actor: 'surveyor-1',
      plots: [
        {
          plot_no: '215',
          total_ror_area: 0.5000,
          khatians: [
            {
              khatian_no: '101',
              plot_share_acres: 0.5000,
              owners: [
                { full_name: 'Ramesh Mahato', share_acres: 0.5000 },
              ],
            },
          ],
        },
      ],
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.plots_count).toBe(1)
    expect(result.value!.shares_count).toBe(1)
    expect(mockTxManager.runInTransaction).toHaveBeenCalled()
    expect(mockKhatianShareRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        khatianId: 'khat-101',
        khatianPlotId: 'kp-1',
        ownerId: 'ramesh-uuid',
        shareAcres: 0.5000,
      }),
      mockTx
    )
  })
})
