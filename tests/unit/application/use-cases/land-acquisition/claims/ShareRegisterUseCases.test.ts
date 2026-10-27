import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PopulateShareRegisterUseCase } from '@/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase'
import { LockShareRegisterUseCase } from '@/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase'

describe('Share Register Use Cases', () => {
  const mockTx = {
    acq_proposal: {
      findUnique: vi.fn(),
    },
    plot_schedule: {
      findMany: vi.fn(),
    },
    land_plot: {
      findFirst: vi.fn(),
    },
    khatian_plot: {
      findMany: vi.fn(),
    },
    share_register: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
  }

  const mockTxManager = {
    runInTransaction: vi.fn(async (cb) => cb(mockTx)),
  } as any

  const mockShareRegisterRepo = {
    create: vi.fn(),
    lockRegister: vi.fn(),
  } as any

  const mockKhatianPlotRepo = {} as any

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('PopulateShareRegisterUseCase', () => {
    it('populates share register rows from khatian_share slices', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'prop-1',
        acq_mode_id: BigInt(1),
      })

      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(10),
          plot_id: BigInt(215),
          proposal_id: 'prop-1',
          mouza_lgd: BigInt(551001),
          plot_no: '215',
        },
      ])

      mockTx.khatian_plot.findMany.mockResolvedValue([
        {
          khatian_id: 'khat-101',
          khatian_share: [
            {
              share_id: 'share-01',
              owner_id: 'ramesh-id',
              share_acres: 0.5000,
              status: 'ACTIVE',
            },
          ],
        },
      ])

      mockTx.share_register.findFirst.mockResolvedValue(null)
      mockTx.share_register.count.mockResolvedValue(1)

      const useCase = new PopulateShareRegisterUseCase(
        mockTxManager,
        mockShareRegisterRepo,
        mockKhatianPlotRepo
      )

      const result = await useCase.execute({ proposal_id: 'prop-1', actor: 'officer-1' })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.created_count).toBe(1)
      expect(mockShareRegisterRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          proposalId: 'prop-1',
          scheduleId: BigInt(10),
          khatianId: 'khat-101',
          khatianShareId: 'share-01',
          ownerId: 'ramesh-id',
          shareStatus: 'UNCLAIMED',
        }),
        mockTx
      )
    })
  })

  describe('LockShareRegisterUseCase', () => {
    it('fails to lock if registered slice acreage exceeds available area', async () => {
      mockTx.share_register.count.mockResolvedValue(1)
      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(10),
          available_area: 0.5000,
          plot_no: '215',
        },
      ])
      mockTx.share_register.findMany.mockResolvedValue([
        {
          khatian_share: { share_acres: 0.8000 }, // 0.8 > 0.5 !
        },
      ])

      const useCase = new LockShareRegisterUseCase(
        mockTxManager,
        mockShareRegisterRepo
      )

      const result = await useCase.execute({ proposal_id: 'prop-1', actor: 'officer-1' })

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('Lock Rejected: Plot 215 registered slice total (0.8000 ac) exceeds available schedule area (0.5000 ac)')
      expect(mockShareRegisterRepo.lockRegister).not.toHaveBeenCalled()
    })

    it('successfully locks share register when within available area', async () => {
      mockTx.share_register.count.mockResolvedValue(1)
      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(10),
          available_area: 0.5000,
          plot_no: '215',
        },
      ])
      mockTx.share_register.findMany.mockResolvedValue([
        {
          khatian_share: { share_acres: 0.5000 },
        },
      ])
      mockShareRegisterRepo.lockRegister.mockResolvedValue(1)

      const useCase = new LockShareRegisterUseCase(
        mockTxManager,
        mockShareRegisterRepo
      )

      const result = await useCase.execute({ proposal_id: 'prop-1', actor: 'officer-1' })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.locked_count).toBe(1)
      expect(mockShareRegisterRepo.lockRegister).toHaveBeenCalled()
    })
  })
})
