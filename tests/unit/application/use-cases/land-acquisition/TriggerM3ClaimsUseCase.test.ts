import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runWithRequestContext } from '@/core/context/RequestContext'
import {
  TriggerM3ClaimsUseCase,
  TriggerM3ClaimsDTO,
} from '@/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { EventBus } from '@/core/notifications/EventBus'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'

describe('TriggerM3ClaimsUseCase', () => {
  let mockTx: any
  let mockTxManager: any
  let mockDbClient: any
  let useCase: TriggerM3ClaimsUseCase

  beforeEach(() => {
    vi.clearAllMocks()

    mockTx = {
      acq_proposal: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      plot_schedule: {
        findMany: vi.fn(),
        updateMany: vi.fn(),
      },
      satellite_freeze: {
        upsert: vi.fn().mockResolvedValue({}),
      },
      $queryRaw: vi.fn().mockResolvedValue([]),
      $executeRaw: vi.fn().mockResolvedValue(1),
    }

    mockTxManager = {
      runInTransaction: vi.fn(async (callback: (tx: any) => Promise<any>) => {
        return callback(mockTx)
      }),
    }

    mockDbClient = {
      acq_proposal: {
        findUnique: vi.fn(),
      },
      plot_schedule: {
        findMany: vi.fn(),
      },
    }

    vi.spyOn(EventBus, 'publish').mockResolvedValue(undefined)
    vi.spyOn(jobDispatcher, 'dispatch').mockResolvedValue({ isSuccess: true } as any)

    useCase = new TriggerM3ClaimsUseCase({
      transactionManager: mockTxManager,
      dbClient: mockDbClient,
    })
  })

  const executeWithTenant = (dto: TriggerM3ClaimsDTO) => runWithRequestContext(
    { tenantId: 'tenant-test', userId: dto.actor ?? 'test-user', accessMode: 'user' },
    () => Reflect.apply(useCase.execute, useCase, [dto])
  )

  describe('Validation & Statutory Gates', () => {
    it('fails if proposal_id is missing', async () => {
      const result = await executeWithTenant({ proposal_id: '' })
      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('PROPOSAL_ID_REQUIRED')
    })

    it('fails if proposal does not exist', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue(null)

      const result = await executeWithTenant({ proposal_id: 'non-existent-uuid' })
      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('PROPOSAL_NOT_FOUND')
    })

    it('rejects CBA Mode 1 proposal before GazetteS9Published', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'cba-prop-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
        overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S7_PUBLISHED,
      })

      const result = await executeWithTenant({ proposal_id: 'cba-prop-1' })
      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('PROPOSAL_NOT_STATUTORILY_VESTED')
      expect(result.error).toContain(WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED)
    })

    it('rejects RFCTLARR Mode 2 proposal before Sec19Published', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'rfctlarr-prop-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        overall_status: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.STATE_LA_APPLICATION_PENDING,
      })

      const result = await executeWithTenant({ proposal_id: 'rfctlarr-prop-1' })
      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('PROPOSAL_NOT_STATUTORILY_VESTED')
      expect(result.error).toContain(WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED)
    })

    it('rejects Direct Purchase Mode 6 proposal before DeedExecuted', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'dp-prop-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
        overall_status: WORKFLOW_STATES.LAND_SCHEDULE_DP.NEGOTIATION_IN_PROGRESS,
      })

      const result = await executeWithTenant({ proposal_id: 'dp-prop-1' })
      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('PROPOSAL_NOT_STATUTORILY_VESTED')
      expect(result.error).toContain(WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED)
    })
  })

  describe('Contract C3 & BR-9 Plot Filtering and Execution', () => {
    it('atomically publishes eligible plots, excluding dropped and Annexure B plots', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'cba-prop-valid',
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
        overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
        gazette_s9_ref: 'GAZ/CBA/2026/099',
      })

      // 4 plots: 1 eligible fresh, 1 eligible partial, 1 Annexure B, 1 Dropped
      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(101),
          proposal_id: 'cba-prop-valid',
          plot_no: 'P-101',
          mouza_lgd: BigInt(551001),
          total_ror_area: '2.5000',
          previously_purchased_area: '0.0000',
          available_area: '2.5000',
          annexure_state: 'A',
          acq_status: 'PROPOSED',
          to_be_acquired_area: '2.5000',
        },
        {
          schedule_id: BigInt(102),
          proposal_id: 'cba-prop-valid',
          plot_no: 'P-102',
          mouza_lgd: BigInt(551001),
          total_ror_area: '3.0000',
          previously_purchased_area: '1.0000',
          available_area: '2.0000',
          annexure_state: 'C',
          acq_status: 'PROPOSED',
          to_be_acquired_area: '2.0000',
        },
        {
          schedule_id: BigInt(103),
          proposal_id: 'cba-prop-valid',
          plot_no: 'P-103',
          mouza_lgd: BigInt(551001),
          total_ror_area: '1.5000',
          previously_purchased_area: '1.5000',
          available_area: '0.0000',
          annexure_state: 'B', // Prior purchase fully consumed
          acq_status: 'PROPOSED',
          to_be_acquired_area: '1.5000',
        },
        {
          schedule_id: BigInt(104),
          proposal_id: 'cba-prop-valid',
          plot_no: 'P-104',
          mouza_lgd: BigInt(551001),
          total_ror_area: '4.0000',
          previously_purchased_area: '0.0000',
          available_area: '4.0000',
          annexure_state: 'A',
          acq_status: 'DROPPED', // Dropped plot
          to_be_acquired_area: '4.0000',
        },
      ])

      const dto: TriggerM3ClaimsDTO = {
        proposal_id: 'cba-prop-valid',
        actor: 'user-alo-1',
        declaration_certified: true,
      }

      const result = await executeWithTenant(dto)

      expect(result.isSuccess).toBe(true)
      const data = result.value!
      expect(data.proposal_id).toBe('cba-prop-valid')
      expect(data.total_plots).toBe(4)
      expect(data.eligible_plots_count).toBe(2)
      expect(data.dropped_plots_count).toBe(1)
      expect(data.annexure_b_plots_count).toBe(1)
      expect(data.satellite_freeze_captured).toBe(true)
      expect(data.publication_created).toBe(true)
      expect(data.status).toBe('PUBLISHED')

      // Verify updateMany targeted ONLY eligible plots 101 and 102
      expect(mockTx.plot_schedule.updateMany).toHaveBeenCalledWith({
        where: {
          schedule_id: { in: [BigInt(101), BigInt(102)] },
        },
        data: expect.objectContaining({
          acq_status: 'PUBLISHED',
          updt_by: 'user-alo-1',
        }),
      })

      // Verify satellite freeze upserted
      expect(mockTx.satellite_freeze.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            proposal_id_trigger_event: {
              proposal_id: 'cba-prop-valid',
              trigger_event: 'S9_NOTIFIED',
            },
          },
        })
      )

      // Verify proposal freeze_dt updated
      expect(mockTx.acq_proposal.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { proposal_id: 'cba-prop-valid' },
          data: expect.objectContaining({
            freeze_dt: expect.any(Date),
            updt_by: 'user-alo-1',
          }),
        })
      )

      // Verify Domain Events emitted to EventBus outbox
      expect(EventBus.publish).toHaveBeenCalledTimes(2)
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'ACQUISITION_NOTIFIED',
          entity_id: 'cba-prop-valid',
        }),
        mockTx
      )
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'PLOTS_RELEASED_TO_M3',
          entity_id: 'cba-prop-valid',
          data: expect.objectContaining({
            released_plots_count: 2,
            total_plots: 4,
          }),
        }),
        mockTx
      )

      // Verify async checklist sync job queued
      expect(jobDispatcher.dispatchTenant).toHaveBeenCalledWith('syncChecklistContext', {
        entityId: 'cba-prop-valid',
      }, expect.objectContaining({
        tenant_id: 'tenant-test',
        user_id: 'user-alo-1',
        access_mode: 'worker',
      }))
    })

    it('fails if all plots are dropped or Annexure B', async () => {
      mockTx.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'cba-prop-all-dropped',
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
        overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
      })

      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(201),
          proposal_id: 'cba-prop-all-dropped',
          plot_no: 'P-201',
          total_ror_area: '1.0000',
          previously_purchased_area: '0.0000',
          available_area: '1.0000',
          annexure_state: 'A',
          acq_status: 'DROPPED',
        },
        {
          schedule_id: BigInt(202),
          proposal_id: 'cba-prop-all-dropped',
          plot_no: 'P-202',
          total_ror_area: '2.0000',
          previously_purchased_area: '2.0000',
          available_area: '0.0000',
          annexure_state: 'B',
          acq_status: 'PROPOSED',
        },
      ])

      const result = await executeWithTenant({ proposal_id: 'cba-prop-all-dropped' })
      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('NO_ELIGIBLE_PLOTS')
    })
  })

  describe('Eligibility Preview (Read-Only)', () => {
    it('returns preview metrics without mutating database', async () => {
      mockDbClient.acq_proposal.findUnique.mockResolvedValue({
        proposal_id: 'rfctlarr-preview-prop',
        proposal_no: 'PROP-2026-0042',
        purpose_justification: 'Open Cast Project Expansion',
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        overall_status: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED,
      })

      mockDbClient.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(301),
          plot_no: 'P-301',
          total_ror_area: '5.0000',
          previously_purchased_area: '0.0000',
          available_area: '5.0000',
          annexure_state: 'A',
          acq_status: 'PROPOSED',
        },
        {
          schedule_id: BigInt(302),
          plot_no: 'P-302',
          total_ror_area: '2.0000',
          previously_purchased_area: '2.0000',
          available_area: '0.0000',
          annexure_state: 'B',
          acq_status: 'PROPOSED',
        },
      ])

      const previewResult = await useCase.getEligibilityPreview('rfctlarr-preview-prop')
      expect(previewResult.isSuccess).toBe(true)
      const preview = previewResult.value!

      expect(preview.proposal_id).toBe('rfctlarr-preview-prop')
      expect(preview.proposal_no).toBe('PROP-2026-0042')
      expect(preview.mode_id).toBe(ACQ_MODE_ID.RFCTLARR)
      expect(preview.statutory_vested).toBe(true)
      expect(preview.total_plots).toBe(2)
      expect(preview.eligible_plots_count).toBe(1)
      expect(preview.annexure_b_plots_count).toBe(1)
      expect(preview.eligible_area_acres).toBe(5)
    })
  })
})
