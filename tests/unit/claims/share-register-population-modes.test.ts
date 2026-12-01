import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PopulateShareRegisterUseCase } from '@/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase'
import { LockShareRegisterUseCase } from '@/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase'
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config'
import { CLAIM_STATES } from '@/core/config/claims.config'
import { EventBus } from '@/core/notifications/EventBus'

describe('Multi-Regime Share Register Population & Auto-Claim Lifecycle', () => {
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
    khatian_share: {
      findUnique: vi.fn(),
    },
    share_register: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
    form_i_claim: {
      create: vi.fn(),
      update: vi.fn(),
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
    vi.spyOn(EventBus, 'publish').mockResolvedValue(undefined as any)
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. Regime Archetype 1: Mode 1 (CBA Act 1957) & Mode 2 (RFCTLARR 2013)
  // Register-First: RoR khatians transcribed born UNCLAIMED, Annexure B excluded,
  // closure checked (sum <= available_area), register locked.
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Mode 1 (CBA Act) & Mode 2 (RFCTLARR) — Register-First Lifecycle', () => {
    it('creates UNCLAIMED slices from khatian_share and enforces Annexure B exclusion', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'prop-cba-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
      })

      // Two plots: Plot 101 is eligible (Annexure A), Plot 102 is Annexure B (previously purchased)
      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(101),
          plot_id: BigInt(1928101),
          proposal_id: 'prop-cba-1',
          plot_no: '101',
          mouza_lgd: BigInt(2819052),
          total_ror_area: 1.5000,
          previously_purchased_area: 0.0000,
          available_area: 1.5000,
          annexure_state: 'A',
          acq_status: 'PUBLISHED',
        },
        {
          schedule_id: BigInt(102),
          plot_id: BigInt(1928102),
          proposal_id: 'prop-cba-1',
          plot_no: '102',
          mouza_lgd: BigInt(2819052),
          total_ror_area: 2.0000,
          previously_purchased_area: 2.0000,
          available_area: 0.0000,
          annexure_state: 'B',
          acq_status: 'PUBLISHED',
        },
      ])

      // Khatian shares for Plot 101: 2 citizen shares totaling 1.5000 acres
      mockTx.khatian_plot.findMany.mockResolvedValue([
        {
          khatian_id: 'KHAT-101-1',
          khatian_share: [
            {
              share_id: 'SHARE-001',
              owner_id: 'OWNER-001',
              share_acres: 0.7500,
              status: 'ACTIVE',
              land_owner: { owner_type: 'INDIVIDUAL', full_name: 'Subhasish Ghosh' },
            },
            {
              share_id: 'SHARE-002',
              owner_id: 'OWNER-002',
              share_acres: 0.7500,
              status: 'ACTIVE',
              land_owner: { owner_type: 'INDIVIDUAL', full_name: 'Anupam Roy' },
            },
          ],
        },
      ])

      mockTx.share_register.findFirst.mockResolvedValue(null)
      mockTx.share_register.count.mockResolvedValue(2)

      const populateUseCase = new PopulateShareRegisterUseCase(
        mockTxManager,
        mockShareRegisterRepo,
        mockKhatianPlotRepo
      )

      const popResult = await populateUseCase.execute({
        proposal_id: 'prop-cba-1',
        actor: 'surveyor-cba',
      })

      expect(popResult.isSuccess).toBe(true)
      expect(popResult.value!.created_count).toBe(2)

      // Verified: Annexure B plot was excluded; repo.create only called for Plot 101
      expect(mockShareRegisterRepo.create).toHaveBeenCalledTimes(2)
      expect(mockShareRegisterRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          proposalId: 'prop-cba-1',
          scheduleId: BigInt(101),
          khatianShareId: 'SHARE-001',
          shareStatus: 'UNCLAIMED',
          ownerType: 'CITIZEN',
        }),
        mockTx
      )
      expect(mockShareRegisterRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          proposalId: 'prop-cba-1',
          scheduleId: BigInt(101),
          khatianShareId: 'SHARE-002',
          shareStatus: 'UNCLAIMED',
          ownerType: 'CITIZEN',
        }),
        mockTx
      )
    })

    it('rejects LockShareRegisterUseCase when total slice acres exceed available_area (BR-30 violation)', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'prop-cba-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
      })
      mockTx.share_register.count.mockResolvedValue(2)

      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(101),
          plot_no: '101',
          available_area: 1.0000,
          total_ror_area: 1.0000,
          previously_purchased_area: 0.0000,
        },
      ])

      // Slices sum to 1.5000 ac > available 1.0000 ac
      mockTx.share_register.findMany.mockResolvedValue([
        { khatian_share: { share_acres: 0.7500 } },
        { khatian_share: { share_acres: 0.7500 } },
      ])

      const lockUseCase = new LockShareRegisterUseCase(mockTxManager, mockShareRegisterRepo)
      const lockResult = await lockUseCase.execute({
        proposal_id: 'prop-cba-1',
        actor: 'land-officer',
      })

      expect(lockResult.isFailure).toBe(true)
      expect(lockResult.error).toContain('Lock Rejected: Plot 101 registered slice total (1.5000 ac) exceeds available schedule area (1.0000 ac)')
      expect(mockShareRegisterRepo.lockRegister).not.toHaveBeenCalled()
    })

    it('fails LockShareRegisterUseCase if CBA register is empty', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'prop-cba-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
      })
      mockTx.share_register.count.mockResolvedValue(0) // Empty!

      const lockUseCase = new LockShareRegisterUseCase(mockTxManager, mockShareRegisterRepo)
      const lockResult = await lockUseCase.execute({
        proposal_id: 'prop-cba-1',
        actor: 'land-officer',
      })

      expect(lockResult.isFailure).toBe(true)
      expect(lockResult.error).toContain('Cannot lock empty share register. Populate entries first.')
    })

    it('successfully locks valid slices and stamps register_locked_ts', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'prop-cba-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
      })
      mockTx.share_register.count.mockResolvedValue(2)

      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(101),
          plot_no: '101',
          available_area: 1.5000,
          total_ror_area: 1.5000,
          previously_purchased_area: 0.0000,
        },
      ])

      mockTx.share_register.findMany.mockResolvedValue([
        { khatian_share: { share_acres: 0.7500 } },
        { khatian_share: { share_acres: 0.7500 } },
      ])
      mockShareRegisterRepo.lockRegister.mockResolvedValue(2)

      const lockUseCase = new LockShareRegisterUseCase(mockTxManager, mockShareRegisterRepo)
      const lockResult = await lockUseCase.execute({
        proposal_id: 'prop-cba-1',
        actor: 'land-officer',
      })

      expect(lockResult.isSuccess).toBe(true)
      expect(lockResult.value!.locked_count).toBe(2)
      expect(lockResult.value!.locked_ts).toBeDefined()
      expect(mockShareRegisterRepo.lockRegister).toHaveBeenCalledWith(
        'prop-cba-1',
        expect.any(BigInt),
        'land-officer',
        mockTx
      )
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. Regime Archetype 2: Mode 6 (Direct Purchase)
  // Claim-First: Register starts empty (created_count = 0), lock permitted
  // when empty, slices materialize upon citizen deed submission.
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Mode 6 (Direct Purchase) — Claim-First Lifecycle', () => {
    it('leaves share register empty on populate (created_count = 0) and creates zero synthetic shares', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'prop-dp-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
      })
      mockTx.share_register.count.mockResolvedValue(0)

      const populateUseCase = new PopulateShareRegisterUseCase(
        mockTxManager,
        mockShareRegisterRepo,
        mockKhatianPlotRepo
      )

      const result = await populateUseCase.execute({
        proposal_id: 'prop-dp-1',
        actor: 'officer-dp',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.created_count).toBe(0)
      expect(result.value!.total_entries).toBe(0)

      // Verified: No database schedule queries or khatian share creations occurred
      expect(mockTx.plot_schedule.findMany).not.toHaveBeenCalled()
      expect(mockShareRegisterRepo.create).not.toHaveBeenCalled()
    })

    it('allows LockShareRegisterUseCase even when empty for Direct Purchase', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'prop-dp-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
      })
      mockTx.share_register.count.mockResolvedValue(0)
      mockTx.plot_schedule.findMany.mockResolvedValue([])
      mockShareRegisterRepo.lockRegister.mockResolvedValue(0)

      const lockUseCase = new LockShareRegisterUseCase(mockTxManager, mockShareRegisterRepo)
      const lockResult = await lockUseCase.execute({
        proposal_id: 'prop-dp-1',
        actor: 'officer-dp',
      })

      expect(lockResult.isSuccess).toBe(true)
      expect(lockResult.value!.locked_count).toBe(0)
      expect(lockResult.value!.locked_ts).toBeDefined()
      expect(mockShareRegisterRepo.lockRegister).toHaveBeenCalled()
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. Regime Archetype 3: Modes 3, 4, 5 (Govt Transfer, Lease, Forest)
  // Auto-Claim: Populates department shares in PENDING_LOCK status.
  // On lock, transitions to AUTO_CLAIMED and promotes to PaymentEligible
  // for direct M4 compensation payroll intake without citizen intake.
  // ═══════════════════════════════════════════════════════════════════════════
  describe('Modes 3/4/5 (Govt / Forest / Lease) — Auto-Claim Lifecycle', () => {
    it('creates department shares with owner_type = GOVT_DEPARTMENT and share_status = PENDING_LOCK', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'prop-forest-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.FOREST_DIVERSION),
      })

      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(501),
          plot_id: BigInt(1928501),
          proposal_id: 'prop-forest-1',
          plot_no: 'F-12',
          mouza_lgd: BigInt(2819052),
          total_ror_area: 12.5000,
          previously_purchased_area: 0.0000,
          available_area: 12.5000,
          annexure_state: 'A',
          acq_status: 'PUBLISHED',
          dept_code: 'STATE_FOREST',
          dept_name: 'Jharkhand State Forest Department',
        },
      ])

      mockTx.share_register.findFirst.mockResolvedValue(null)
      mockTx.share_register.count.mockResolvedValue(1)

      const populateUseCase = new PopulateShareRegisterUseCase(
        mockTxManager,
        mockShareRegisterRepo,
        mockKhatianPlotRepo
      )

      const popResult = await populateUseCase.execute({
        proposal_id: 'prop-forest-1',
        actor: 'forest-nodal-officer',
      })

      expect(popResult.isSuccess).toBe(true)
      expect(popResult.value!.created_count).toBe(1)
      expect(mockShareRegisterRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          proposalId: 'prop-forest-1',
          scheduleId: BigInt(501),
          ownerType: 'GOVT_DEPARTMENT',
          deptCode: 'STATE_FOREST',
          deptName: 'Jharkhand State Forest Department',
          shareStatus: 'PENDING_LOCK',
        }),
        mockTx
      )
    })

    it('transitions department holdings to AUTO_CLAIMED and sets PaymentEligible state on lock', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'prop-forest-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.FOREST_DIVERSION),
      })
      mockTx.share_register.count.mockResolvedValue(1)

      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(501),
          plot_no: 'F-12',
          available_area: 12.5000,
        },
      ])

      // Department share pending lock
      mockTx.share_register.findMany.mockImplementation(async (args) => {
        if (args?.where?.owner_type === 'GOVT_DEPARTMENT') {
          return [
            {
              share_reg_id: 'SRG-FOREST-001',
              proposal_id: 'prop-forest-1',
              schedule_id: BigInt(501),
              owner_type: 'GOVT_DEPARTMENT',
              dept_code: 'STATE_FOREST',
              dept_name: 'Jharkhand State Forest Department',
              share_status: 'PENDING_LOCK',
              claim_id: null,
            },
          ]
        }
        return [
          {
            share_reg_id: 'SRG-FOREST-001',
            khatian_share: null,
          },
        ]
      })

      mockTx.form_i_claim.create.mockResolvedValue({
        id: 'SYS-CLM-001',
        claim_code: 'CLM-SYS-F001',
        state: CLAIM_STATES.PAYMENT_ELIGIBLE,
      })

      mockShareRegisterRepo.lockRegister.mockResolvedValue(1)

      const lockUseCase = new LockShareRegisterUseCase(mockTxManager, mockShareRegisterRepo)
      const lockResult = await lockUseCase.execute({
        proposal_id: 'prop-forest-1',
        actor: 'forest-nodal-officer',
      })

      expect(lockResult.isSuccess).toBe(true)
      expect(lockResult.value!.locked_count).toBe(1)

      // Verified: System form_i_claim created in PaymentEligible state
      expect(mockTx.form_i_claim.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
          state: CLAIM_STATES.PAYMENT_ELIGIBLE,
          ownership_source: 'GOVT_ORDER',
          payee_type: 'GOVT_DEPARTMENT',
          proposal_id: 'prop-forest-1',
          share_reg_id: 'SRG-FOREST-001',
          entry_by: 'system',
        }),
      })

      // Verified: share_register updated to AUTO_CLAIMED and source = SYSTEM
      expect(mockTx.share_register.update).toHaveBeenCalledWith({
        where: { share_reg_id: 'SRG-FOREST-001' },
        data: expect.objectContaining({
          share_status: 'AUTO_CLAIMED',
          claim_id: 'SYS-CLM-001',
          claim_source: 'SYSTEM',
        }),
      })

      // Verified: Domain event emitted for downstream M4 intake
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'CLAIM_AUTO_CLAIMED_FOR_GOVT',
          module: MODULE_CODES.FORM_I_CLAIM,
          entity_id: 'SRG-FOREST-001',
          data: expect.objectContaining({
            proposal_id: 'prop-forest-1',
            share_reg_id: 'SRG-FOREST-001',
            claim_id: 'SYS-CLM-001',
            share_status: 'AUTO_CLAIMED',
            state: CLAIM_STATES.PAYMENT_ELIGIBLE,
            source: 'SYSTEM',
          }),
        }),
        mockTx
      )
    })
  })
})
