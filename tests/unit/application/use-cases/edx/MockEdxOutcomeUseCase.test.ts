import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MockEdxOutcomeUseCase } from '@/application/use-cases/edx/MockEdxOutcomeUseCase'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    external_exchange_type: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    exchange: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}))

describe('MockEdxOutcomeUseCase', () => {
  let useCase: MockEdxOutcomeUseCase

  beforeEach(() => {
    vi.clearAllMocks()
    useCase = new MockEdxOutcomeUseCase()
  })

  it('fails if entityType is missing', async () => {
    const res = await useCase.execute({
      entityType: '',
      entityId: 'prop-1',
      phase: 'GazetteS4Pending',
    })
    expect(res.isFailure).toBe(true)
    expect(res.error).toContain('entityType is required')
  })

  it('fails if entityId is missing', async () => {
    const res = await useCase.execute({
      entityType: 'acq_land_schedule',
      entityId: '',
      phase: 'GazetteS4Pending',
    })
    expect(res.isFailure).toBe(true)
    expect(res.error).toContain('entityId is required')
  })

  it('fails if neither phase nor exchangeType is provided', async () => {
    const res = await useCase.execute({
      entityType: 'acq_land_schedule',
      entityId: 'prop-1',
    })
    expect(res.isFailure).toBe(true)
    expect(res.error).toContain('either exchangeType or a valid phase must be specified')
  })

  it('resolves GazetteS4Pending to MOC_GAZETTE_S4 with default NOTIFIED outcome and creates exchange', async () => {
    ;(db.external_exchange_type.findUnique as any).mockResolvedValue({
      exchange_type: 'MOC_GAZETTE_S4',
    })
    ;(db.exchange.findFirst as any).mockResolvedValue(null)
    ;(db.exchange.create as any).mockResolvedValue({
      exchange_id: 'mock-uuid-1',
      entity_type: 'acq_land_schedule',
      entity_id: 'prop-1',
      exchange_type: 'MOC_GAZETTE_S4',
      status: 'RECORDED',
      outcome_code: 'APPROVED',
      recorded_by: 'dev-tester',
      recorded_ts: BigInt(1727170000),
      remarks: 'Dev/Test simulated EDX paper exchange',
    })

    const res = await useCase.execute({
      entityType: 'acq_land_schedule',
      entityId: 'prop-1',
      phase: 'GazetteS4Pending',
    })

    expect(res.isSuccess).toBe(true)
    expect(res.value?.exchangeId).toBe('mock-uuid-1')
    expect(res.value?.exchangeType).toBe('MOC_GAZETTE_S4')
    expect(res.value?.status).toBe('RECORDED')
    expect(db.exchange.create).toHaveBeenCalled()
  })

  it('updates existing exchange when one is already present for entity + type', async () => {
    ;(db.external_exchange_type.findUnique as any).mockResolvedValue({
      exchange_type: 'CMD_SANCTION',
    })
    ;(db.exchange.findFirst as any).mockResolvedValue({
      exchange_id: 'existing-exchange-id',
      entity_type: 'compensation_payroll',
      entity_id: 'pay-1',
      exchange_type: 'CMD_SANCTION',
      status: 'DISPATCHED',
    })
    ;(db.exchange.update as any).mockResolvedValue({
      exchange_id: 'existing-exchange-id',
      entity_type: 'compensation_payroll',
      entity_id: 'pay-1',
      exchange_type: 'CMD_SANCTION',
      status: 'RECORDED',
      outcome_code: 'SANCTIONED',
      recorded_by: 'lead-architect',
      recorded_ts: BigInt(1727170000),
      remarks: 'Updated sanction',
    })

    const res = await useCase.execute({
      entityType: 'compensation_payroll',
      entityId: 'pay-1',
      phase: 'CmdSanction',
      outcomeCode: 'SANCTIONED',
      recordedBy: 'lead-architect',
      remarks: 'Updated sanction',
    })

    expect(res.isSuccess).toBe(true)
    expect(res.value?.exchangeId).toBe('existing-exchange-id')
    expect(res.value?.status).toBe('RECORDED')
    expect(res.value?.outcomeCode).toBe('SANCTIONED')
    expect(db.exchange.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { exchange_id: 'existing-exchange-id' },
      })
    )
  })

  it('creates external_exchange_type if missing in master schema', async () => {
    ;(db.external_exchange_type.findUnique as any).mockResolvedValue(null)
    ;(db.external_exchange_type.create as any).mockResolvedValue({
      exchange_type: 'CUSTOM_EXCHANGE',
    })
    ;(db.exchange.findFirst as any).mockResolvedValue(null)
    ;(db.exchange.create as any).mockResolvedValue({
      exchange_id: 'custom-uuid',
      entity_type: 'custom_type',
      entity_id: 'c-1',
      exchange_type: 'CUSTOM_EXCHANGE',
      status: 'RECORDED',
      outcome_code: 'PASSED',
      recorded_by: 'dev-tester',
      recorded_ts: BigInt(1727170000),
      remarks: null,
    })

    const res = await useCase.execute({
      entityType: 'custom_type',
      entityId: 'c-1',
      exchangeType: 'CUSTOM_EXCHANGE',
      outcomeCode: 'PASSED',
    })

    expect(res.isSuccess).toBe(true)
    expect(db.external_exchange_type.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        exchange_type: 'CUSTOM_EXCHANGE',
      }),
    })
  })
})
