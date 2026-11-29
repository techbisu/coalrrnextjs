import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaDisbursementRepository } from '@/infrastructure/persistence/repositories/PrismaDisbursementRepository'
import { SettleDisbursementBatchUseCase } from '@/application/use-cases/disbursement/SettleDisbursementBatchUseCase'
import { FormDLedgerService } from '@/modules/disbursement/services/FormDLedgerService'
import { disbursementConfig } from '@/core/config/disbursement.config'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn().mockResolvedValue(undefined) },
}))

describe('Vulnerability 4: Automated Sync of Settled Disbursement to master.plot_purchase_status', () => {
  let mockDb: any
  let repository: PrismaDisbursementRepository

  const mockProposalId = 'a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d'
  const mockOrderId = 'b2c3d4e5-f6a1-4b2c-9d3e-4f5a6b7c8d9e'
  const mockScheduleId = BigInt(101)
  const mockPlotId = BigInt(5001)
  const mockGisPlotId = BigInt(9001)

  beforeEach(() => {
    vi.clearAllMocks()

    const plotPurchaseStatuses: any[] = []
    const plotSchedules: any[] = [
      {
        schedule_id: mockScheduleId,
        proposal_id: mockProposalId,
        plot_no: '101',
        plot_number: '101',
        plot_ty: 'LR',
        bata_no: '',
        mouza_lgd: BigInt(19001),
        to_be_acquired_area: 2.5,
        total_ror_area: 5.0,
        poss_status: 'PENDING',
        total_poss_area: 0,
        previously_purchased_area: 0,
        plot_id: mockPlotId,
      },
    ]
    const activityLogs: any[] = []
    const gisPlots: any[] = [
      {
        gis_plot_id: mockGisPlotId,
        mouza_lgd: BigInt(19001),
        gis_plot_ty: 'LR',
        gis_plot_no: '101',
        gis_bata_no: '',
      },
    ]
    const plotGisMappings: any[] = [
      {
        plot_id: mockPlotId,
        gis_plot_id: mockGisPlotId,
      },
    ]

    mockDb = {
      $queryRaw: vi.fn().mockImplementation(async (strings: any, ...values: any[]) => {
        const queryStr = typeof strings === 'string' ? strings : strings.join('?')
        if (queryStr.includes('FROM disbursement.order o')) {
          return [
            {
              order_id: mockOrderId,
              proposal_id: mockProposalId,
              order_type: 'LAND',
              payee_type: 'INDIVIDUAL',
              status: disbursementConfig.orderStatuses.RELEASED,
              entry_by: 'officer-1',
              entry_ts: 1700000000,
              lines: [
                {
                  line_id: 'line-1',
                  order_id: mockOrderId,
                  source_module: 'COMPENSATION_PAYROLL',
                  payroll_id: 'pay-1',
                  payroll_line_id: 'cpl-1',
                  share_reg_id: 'share-1',
                  claim_id: 'claim-1',
                  covers_land: true,
                  amount: 150000,
                  plots: [{ schedule_id: '101', plot_no: '101', area: 2.5 }],
                },
              ],
            },
          ]
        }
        if (queryStr.includes('FROM claims.share_register')) {
          return [
            {
              schedule_id: mockScheduleId,
              plot_id: mockPlotId,
              proposal_id: mockProposalId,
              share_acres: 2.5,
            },
          ]
        }
        return []
      }),
      plot_purchase_status: {
        findFirst: vi.fn().mockImplementation(async ({ where }: any) => {
          return (
            plotPurchaseStatuses.find((pps) => {
              if (where.OR) {
                return where.OR.some(
                  (cond: any) =>
                    (cond.gis_plot_id && cond.gis_plot_id === pps.gis_plot_id) ||
                    (cond.plot_id && cond.plot_id === pps.plot_id)
                )
              }
              return false
            }) || null
          )
        }),
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          const created = {
            purchase_status_id: BigInt(plotPurchaseStatuses.length + 1),
            ...data,
          }
          plotPurchaseStatuses.push(created)
          return created
        }),
        update: vi.fn().mockImplementation(async ({ where, data }: any) => {
          const idx = plotPurchaseStatuses.findIndex(
            (p) => p.purchase_status_id === where.purchase_status_id
          )
          if (idx !== -1) {
            plotPurchaseStatuses[idx] = { ...plotPurchaseStatuses[idx], ...data }
            return plotPurchaseStatuses[idx]
          }
          return null
        }),
        _data: plotPurchaseStatuses,
      },
      plot_schedule: {
        findUnique: vi.fn().mockImplementation(async ({ where }: any) => {
          return plotSchedules.find((s) => s.schedule_id === where.schedule_id) || null
        }),
        findFirst: vi.fn().mockImplementation(async () => plotSchedules[0] || null),
        update: vi.fn().mockImplementation(async ({ where, data }: any) => {
          const idx = plotSchedules.findIndex((s) => s.schedule_id === where.schedule_id)
          if (idx !== -1) {
            plotSchedules[idx] = { ...plotSchedules[idx], ...data }
            return plotSchedules[idx]
          }
          return null
        }),
        _data: plotSchedules,
      },
      land_plot: {
        findFirst: vi.fn().mockResolvedValue({ plot_id: mockPlotId }),
      },
      gis_plot: {
        findFirst: vi.fn().mockImplementation(async () => gisPlots[0] || null),
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          const newGp = { gis_plot_id: BigInt(gisPlots.length + 9001), ...data }
          gisPlots.push(newGp)
          return newGp
        }),
        _data: gisPlots,
      },
      plot_gis_mapping: {
        findFirst: vi.fn().mockImplementation(async () => plotGisMappings[0] || null),
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          plotGisMappings.push(data)
          return data
        }),
        _data: plotGisMappings,
      },
      activity_log: {
        findFirst: vi.fn().mockImplementation(async ({ where }: any) => {
          return (
            activityLogs.find(
              (a) => a.table_name === where.table_name && a.activity === where.activity
            ) || null
          )
        }),
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          activityLogs.push(data)
          return { id: 'act-log-1', ...data }
        }),
        _data: activityLogs,
      },
    }

    repository = new PrismaDisbursementRepository({
      runInTransaction: <T>(fn: any) => fn(mockDb),
    } as any)
    // Inject mock DB into repo's getDb
    ;(repository as any).getDb = () => mockDb
  })

  it('syncs settled batch to master.plot_purchase_status and updates plot_schedule to TAKEN', async () => {
    const result = await repository.syncSettledBatchToPurchaseStatus(mockOrderId, 'officer_1')

    expect(result.plots_synced).toBe(1)
    expect(result.total_acres_settled).toBe(2.5)

    // Verify master.plot_purchase_status record was created
    expect(mockDb.plot_purchase_status._data).toHaveLength(1)
    const pps = mockDb.plot_purchase_status._data[0]
    expect(pps.plot_id).toBe(mockPlotId)
    expect(pps.gis_plot_id).toBe(mockGisPlotId)
    expect(pps.acquired_area).toBe(2.5)
    expect(pps.purchase_basis).toBe('MAIN_PLOT')

    // Verify acquisition.plot_schedule status was updated to TAKEN
    const sched = mockDb.plot_schedule._data[0]
    expect(sched.poss_status).toBe('TAKEN')
    expect(sched.previously_purchased_area).toBe(2.5)
    expect(sched.total_poss_area).toBe(2.5)

    // Verify idempotency marker was written to audit.activity_log
    expect(mockDb.activity_log._data).toHaveLength(1)
    expect(mockDb.activity_log._data[0].activity).toBe(`SYNC_PLOT_PURCHASE_STATUS:${mockOrderId}`)
  })

  it('strictly prevents double-counting if syncSettledBatchToPurchaseStatus is called twice', async () => {
    // First sync
    const firstSync = await repository.syncSettledBatchToPurchaseStatus(mockOrderId, 'officer_1')
    expect(firstSync.plots_synced).toBe(1)
    expect(firstSync.total_acres_settled).toBe(2.5)

    // Second sync on same orderId
    const secondSync = await repository.syncSettledBatchToPurchaseStatus(mockOrderId, 'officer_1')
    expect(secondSync.plots_synced).toBe(0)
    expect(secondSync.total_acres_settled).toBe(0)

    // Acreage in plot_purchase_status must NOT be double-counted
    expect(mockDb.plot_purchase_status._data).toHaveLength(1)
    expect(mockDb.plot_purchase_status._data[0].acquired_area).toBe(2.5)
  })

  it('integrates with SettleDisbursementBatchUseCase to sync purchase status on settlement', async () => {
    // Mock order update
    mockDb.order = {
      findUnique: vi.fn().mockResolvedValue({
        order_id: mockOrderId,
        status: disbursementConfig.orderStatuses.RELEASED,
        lines: [
          {
            line_id: 'line-1',
            source_module: 'COMPENSATION_PAYROLL',
            payroll_line_id: 'cpl-1',
            covers_land: true,
            amount: 150000,
            plots: [{ schedule_id: '101', plot_no: '101', area: 2.5 }],
          },
        ],
      }),
    }
    repository.findOrderById = vi.fn().mockResolvedValue({
      order_id: mockOrderId,
      proposal_id: mockProposalId,
      status: disbursementConfig.orderStatuses.RELEASED,
      order_type: 'LAND',
      payee_type: 'INDIVIDUAL',
      entry_by: 'officer-1',
      entry_ts: 1700000000,
      total_amount: 150000,
      lines: [
        {
          line_id: 'line-1',
          order_id: mockOrderId,
          source_module: 'COMPENSATION_PAYROLL',
          payroll_id: 'pay-1',
          payroll_line_id: 'cpl-1',
          covers_land: true,
          amount: 150000,
          plots: [{ schedule_id: '101', plot_no: '101', area: 2.5 }],
        },
      ],
    })
    repository.updateOrderStatus = vi.fn().mockResolvedValue(true)

    const formDLedgerService = new FormDLedgerService(repository)
    formDLedgerService.settleTransaction = vi.fn().mockResolvedValue({
      success: true,
      entry_id: 'led-1',
      state: 'SETTLED',
      amount: '150000',
    } as any)

    const settleUseCase = new SettleDisbursementBatchUseCase(
      repository,
      formDLedgerService,
      { runInTransaction: <T>(fn: any) => fn(mockDb) } as any
    )

    const settleResult = await settleUseCase.execute({
      batch_id: mockOrderId,
      batch_utr: 'UTR-TEST-PLOT-SYNC',
      actor: 'finance_officer',
    })

    expect(settleResult.isSuccess).toBe(true)
    if (settleResult.isSuccess) {
      expect(settleResult.value.status).toBe(disbursementConfig.orderStatuses.SETTLED)
      expect(settleResult.value.plots_synced).toBe(1)
    }

    // Verify master.plot_purchase_status has been populated
    expect(mockDb.plot_purchase_status._data).toHaveLength(1)
    expect(mockDb.plot_purchase_status._data[0].acquired_area).toBe(2.5)

    // Verify plot_schedule marked TAKEN
    expect(mockDb.plot_schedule._data[0].poss_status).toBe('TAKEN')
  })
})
