import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaPlotRepository } from '@/infrastructure/persistence/repositories/PrismaPlotRepository'
import { PriorPurchaseResolutionService } from '@/application/services/PriorPurchaseResolutionService'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn(),
    land_plot: {
      findFirst: vi.fn(),
    },
    plot_schedule: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    plot_schedule_land_type: {
      findMany: vi.fn(),
      update: vi.fn(),
    },
  },
}))

describe('Plot Prior Purchase Memory & Land Records Query (Vulnerability Fixes)', () => {
  let repo: PrismaPlotRepository

  beforeEach(() => {
    vi.clearAllMocks()
    repo = new PrismaPlotRepository()
  })

  describe('getLandRecordsPurchasedAcres (Fix 1: Joined via master.khatian_plot)', () => {
    it('queries master.khatian_plot and sums active shares and pending mutations for ECL', async () => {
      vi.mocked(db.$queryRaw).mockResolvedValueOnce([
        { active_shares: '1.2500', pending_mutation_acres: '0.2500' },
        { active_shares: '0.5000', pending_mutation_acres: '0.0000' },
      ])

      const result = await repo.getLandRecordsPurchasedAcres({
        plotId: BigInt(101),
        mouzaLgd: BigInt(5001),
        plotNo: '45',
      })

      expect(result).toBe(2.0)
      expect(db.$queryRaw).toHaveBeenCalledTimes(1)
    })

    it('resolves plot_id first from master.land_plot when plotId is not supplied directly', async () => {
      // First query: resolution of plot_id from master.land_plot
      vi.mocked(db.$queryRaw).mockResolvedValueOnce([
        { plot_id: '205' },
      ])
      // Second query: actual share calculation on kp.plot_id = 205
      vi.mocked(db.$queryRaw).mockResolvedValueOnce([
        { active_shares: '3.0000', pending_mutation_acres: '0.5000' },
      ])

      const result = await repo.getLandRecordsPurchasedAcres({
        mouzaLgd: BigInt(5001),
        stateLgd: BigInt(19),
        plotType: 'LR',
        plotNo: '45/1',
      })

      expect(result).toBe(3.5)
      expect(db.$queryRaw).toHaveBeenCalledTimes(2)
    })

    it('returns 0 when no ECL shares are found or table is empty', async () => {
      vi.mocked(db.$queryRaw).mockResolvedValueOnce([])

      const result = await repo.getLandRecordsPurchasedAcres({
        plotId: BigInt(102),
      })

      expect(result).toBe(0)
    })

    it('handles query error gracefully and returns 0', async () => {
      vi.mocked(db.$queryRaw).mockRejectedValueOnce(new Error('Relation does not exist'))

      const result = await repo.getLandRecordsPurchasedAcres({
        plotNo: '45',
        mouzaLgd: BigInt(5001),
      })

      expect(result).toBe(0)
    })
  })

  describe('getAttestedPriorPurchaseFromSchedule (Fix 2: Closed-Proposal Memory & Deduplication)', () => {
    it('returns baseline previously_purchased_area when no proposals are closed', async () => {
      vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
        {
          schedule_id: BigInt(1),
          proposal_id: 'prop-1',
          previously_purchased_area: 1.25,
          annexure_b_exhausted_area: 0,
          to_be_acquired_area: 2.0,
          poss_status: 'PENDING',
          acq_status: 'PROPOSED',
        },
      ] as any)

      const result = await repo.getAttestedPriorPurchaseFromSchedule('45', BigInt(5001))
      expect(result).toBe(1.25)
    })

    it('recognizes closed proposal with poss_status = TAKEN and adds to_be_acquired_area to baseline', async () => {
      // Proposal A had baseline 0, acquired 1.5 acres with poss_status = TAKEN
      vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
        {
          schedule_id: BigInt(1),
          proposal_id: 'prop-a',
          previously_purchased_area: 0,
          annexure_b_exhausted_area: 0,
          to_be_acquired_area: 1.5,
          poss_status: 'TAKEN',
          acq_status: 'PROPOSED',
        },
      ] as any)

      const result = await repo.getAttestedPriorPurchaseFromSchedule('45', BigInt(5001))
      // Total prior purchase = 0 baseline + 1.5 acquired = 1.5
      expect(result).toBe(1.5)
    })

    it('recognizes completed proposal with acq_status = COMPLETED and baseline 0.5', async () => {
      vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
        {
          schedule_id: BigInt(1),
          proposal_id: 'prop-a',
          previously_purchased_area: 0.5,
          annexure_b_exhausted_area: 0,
          to_be_acquired_area: 1.5,
          poss_status: 'PENDING',
          acq_status: 'COMPLETED',
        },
      ] as any)

      const result = await repo.getAttestedPriorPurchaseFromSchedule('45', BigInt(5001))
      // Total prior purchase = 0.5 baseline + 1.5 acquired = 2.0
      expect(result).toBe(2.0)
    })

    it('excludes current proposal being edited to prevent double-counting', async () => {
      // Current proposal is prop-b being edited.
      // prop-a is closed with 1.5 acres acquired.
      vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
        {
          schedule_id: BigInt(1),
          proposal_id: 'prop-a',
          previously_purchased_area: 0,
          annexure_b_exhausted_area: 0,
          to_be_acquired_area: 1.5,
          poss_status: 'TAKEN',
          acq_status: 'CLOSED',
        },
      ] as any)

      const result = await repo.getAttestedPriorPurchaseFromSchedule('45', BigInt(5001), 'prop-b')
      expect(result).toBe(1.5)
      expect(db.plot_schedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            proposal_id: { not: 'prop-b' },
          }),
        })
      )
    })

    it('does not double-count when an open proposal already records previously_purchased_area derived from closed acquisition', async () => {
      // Proposal A: closed, acquired 1.5 acres (baseline 0.5)
      // Proposal B: open, previously_purchased_area stored as 2.0 (= 1.5 + 0.5)
      // When querying without excludeProposalId, it should NOT sum 2.0 + 1.5 = 3.5.
      // It must return exactly 2.0.
      vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
        {
          schedule_id: BigInt(1),
          proposal_id: 'prop-a',
          previously_purchased_area: 0.5,
          annexure_b_exhausted_area: 0,
          to_be_acquired_area: 1.5,
          poss_status: 'TAKEN',
          acq_status: 'CLOSED',
        },
        {
          schedule_id: BigInt(2),
          proposal_id: 'prop-b',
          previously_purchased_area: 2.0,
          annexure_b_exhausted_area: 0,
          to_be_acquired_area: 1.0,
          poss_status: 'PENDING',
          acq_status: 'PROPOSED',
        },
      ] as any)

      const result = await repo.getAttestedPriorPurchaseFromSchedule('45', BigInt(5001))
      expect(result).toBe(2.0)
    })

    it('correctly aggregates multiple completed proposals with baseline', async () => {
      // Proposal A: closed, acquired 1.5 acres (baseline 0.5)
      // Proposal B: closed, acquired 0.8 acres (recorded P was 2.0 = 0.5 + 1.5)
      // Total prior purchased area = 0.5 baseline + 1.5 + 0.8 = 2.8
      vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
        {
          schedule_id: BigInt(1),
          proposal_id: 'prop-a',
          previously_purchased_area: 0.5,
          annexure_b_exhausted_area: 0,
          to_be_acquired_area: 1.5,
          poss_status: 'TAKEN',
          acq_status: 'CLOSED',
        },
        {
          schedule_id: BigInt(2),
          proposal_id: 'prop-b',
          previously_purchased_area: 2.0,
          annexure_b_exhausted_area: 0,
          to_be_acquired_area: 0.8,
          poss_status: 'TAKEN',
          acq_status: 'COMPLETED',
        },
      ] as any)

      const result = await repo.getAttestedPriorPurchaseFromSchedule('45', BigInt(5001))
      expect(result).toBe(2.8)
    })

    it('returns 0 when no schedules exist for plot', async () => {
      vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([])

      const result = await repo.getAttestedPriorPurchaseFromSchedule('999', BigInt(5001))
      expect(result).toBe(0)
    })
  })

  describe('PriorPurchaseResolutionService with excludeProposalId propagation', () => {
    it('forwards excludeProposalId to getAttestedPriorPurchaseFromSchedule in Precedence 3', async () => {
      const mockPlotRepo = {
        getLandRecordsPurchasedAcres: vi.fn().mockResolvedValue(0),
        getAttestedPurchasedAcres: vi.fn().mockResolvedValue(0),
        getAttestedPriorPurchaseFromSchedule: vi.fn().mockResolvedValue(1.75),
        findById: vi.fn(),
        findAllPlots: vi.fn(),
        getPlotsByProposal: vi.fn(),
        getPlotSchedulesByProposal: vi.fn(),
        tagPriorPurchase: vi.fn(),
        updatePlotScheduleArea: vi.fn(),
        getPlotsForAnnexureSummary: vi.fn(),
        getPlotsForReconciliation: vi.fn(),
      }

      const service = new PriorPurchaseResolutionService(mockPlotRepo as any)

      const result = await service.resolvePurchasedAcres({
        plotNo: '45',
        mouzaLgd: 5001,
        excludeProposalId: 'prop-current',
      })

      expect(result).toBe(1.75)
      expect(mockPlotRepo.getAttestedPriorPurchaseFromSchedule).toHaveBeenCalledWith(
        '45',
        BigInt(5001),
        'prop-current',
        undefined,
        undefined
      )
    })

    it('forwards plotId to getAttestedPriorPurchaseFromSchedule in Precedence 3 when supplied', async () => {
      const mockPlotRepo = {
        getLandRecordsPurchasedAcres: vi.fn().mockResolvedValue(0),
        getAttestedPurchasedAcres: vi.fn().mockResolvedValue(0),
        getAttestedPriorPurchaseFromSchedule: vi.fn().mockResolvedValue(2.5),
        findById: vi.fn(),
        findAllPlots: vi.fn(),
        getPlotsByProposal: vi.fn(),
        getPlotSchedulesByProposal: vi.fn(),
        tagPriorPurchase: vi.fn(),
        updatePlotScheduleArea: vi.fn(),
        getPlotsForAnnexureSummary: vi.fn(),
        getPlotsForReconciliation: vi.fn(),
      }

      const service = new PriorPurchaseResolutionService(mockPlotRepo as any)

      const result = await service.resolvePurchasedAcres({
        plotId: 205,
        plotNo: '45/1',
        mouzaLgd: 5001,
        stateLgd: 19,
        excludeProposalId: 'prop-current',
      })

      expect(result).toBe(2.5)
      expect(mockPlotRepo.getAttestedPriorPurchaseFromSchedule).toHaveBeenCalledWith(
        '45/1',
        BigInt(5001),
        'prop-current',
        BigInt(205),
        BigInt(19)
      )
    })
  })
})
