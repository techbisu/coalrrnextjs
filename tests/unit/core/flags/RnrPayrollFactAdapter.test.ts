import { describe, it, expect, vi } from 'vitest'
import { RnrPayrollFactAdapter } from '@/core/flags/adapters/RnrPayrollFactAdapter'
import { RnrPayrollChecklistResolver } from '@/modules/rnr-payrolls/services/RnrPayrollChecklistResolver'
import {
  CHECKABLE_ENTITY_TYPES,
  MODULE_CODES,
  WORKFLOW_CODES,
  normalizeCheckableEntityType,
  normalizeModuleCode,
} from '@/core/config/module-codes.config'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn(),
    payroll: {
      findUnique: vi.fn(),
    },
    payroll_line: {
      findMany: vi.fn(),
    },
  },
}))

describe('RnrPayroll Configuration and Normalization', () => {
  it('should have canonical module, entity type, and workflow codes defined', () => {
    expect(MODULE_CODES.RNR_PAYROLL).toBe('RNR_PAYROLL')
    expect(CHECKABLE_ENTITY_TYPES.RNR_PAYROLL).toBe('rnr_payroll')
    expect(WORKFLOW_CODES.RNR_PAYROLL).toBe('RNR_PAYROLL')
  })

  it('should normalize checkable entity types correctly', () => {
    expect(normalizeCheckableEntityType('RNR_PAYROLL')).toBe(CHECKABLE_ENTITY_TYPES.RNR_PAYROLL)
    expect(normalizeCheckableEntityType('RNR_ASSET_PAYROLL')).toBe(CHECKABLE_ENTITY_TYPES.RNR_PAYROLL)
    expect(normalizeCheckableEntityType('rnr_payroll')).toBe(CHECKABLE_ENTITY_TYPES.RNR_PAYROLL)
    expect(normalizeCheckableEntityType('rnr_asset_payroll')).toBe(CHECKABLE_ENTITY_TYPES.RNR_PAYROLL)
  })

  it('should normalize module code aliases correctly', () => {
    expect(normalizeModuleCode('RNR_PAYROLL')).toBe('RNR_PAYROLL')
    expect(normalizeModuleCode('RNR_ASSET_PAYROLL')).toBe('RNR_PAYROLL')
    expect(normalizeModuleCode('RNR')).toBe('RNR_PAYROLL')
  })
})

describe('RnrPayrollFactAdapter', () => {
  it('should have correct entityType', () => {
    const adapter = new RnrPayrollFactAdapter()
    expect(adapter.entityType).toBe(CHECKABLE_ENTITY_TYPES.RNR_PAYROLL)
  })

  it('should resolve facts from canonical rnr.payroll raw query', async () => {
    const mockRow = {
      id: 'rnr-p-123',
      payroll_code: 'RNR-2026-001',
      proposal_id: 'prop-uuid-1',
      project_id: 'PRJ001',
      acq_mode_id: 2,
      rr_award_no: 'RNR/PRJ001/0001',
      state: 'RnRAwardApproved',
      family_count: 5,
      total_award: '500000.00',
      is_rfctlarr_mode: true,
      meta: JSON.stringify({ custom_field: 'test_val' }),
      line_count: 5,
      line_total: '500000.00',
      unverified_pan_count: 0,
    }

    vi.mocked(db.$queryRaw).mockResolvedValueOnce([mockRow])

    const adapter = new RnrPayrollFactAdapter()
    const facts = await adapter.resolveDomainFacts('rnr-p-123')

    expect(facts.payroll_id).toBe('rnr-p-123')
    expect(facts.payroll_code).toBe('RNR-2026-001')
    expect(facts.project_id).toBe('PRJ001')
    expect(facts.state).toBe('RnRAwardApproved')
    expect(facts.status).toBe('RnRAwardApproved')
    expect(facts.current_stage_cd).toBe('RnRAwardApproved')
    expect(facts.is_approved).toBe(true)
    expect(facts.has_award_no).toBe(true)
    expect(facts.award_no).toBe('RNR/PRJ001/0001')
    expect(facts.total_award_amount).toBe(500000)
    expect(facts.total_award).toBe(500000)
    expect(facts.family_count).toBe(5)
    expect(facts.line_count).toBe(5)
    expect(facts.valuation_reconciled).toBe(true)
    expect(facts.has_unverified_pan).toBe(false)
    expect(facts.is_rfctlarr_mode).toBe(true)
    expect(facts.acq_mode_id).toBe(2)
    expect(facts.custom_field).toBe('test_val')
  })

  it('should fall back to typed Prisma models (rnr.payroll / rnr.payroll_line) if raw query returns empty', async () => {
    vi.mocked(db.$queryRaw).mockResolvedValueOnce([])

    const mockPrismaPayroll = {
      id: 'rnr-p-456',
      payroll_code: 'RNR-2026-002',
      proposal_id: 'prop-uuid-2',
      project_id: 'PRJ002',
      state: 'Drafting',
      total_award: '200000.00',
      family_count: 2,
      is_rfctlarr_mode: false,
      acq_mode_id: 1,
    }
    const mockPrismaLines = [
      { id: 'l1', payroll_id: 'rnr-p-456', amount: '100000.00', payee_pan_hash: 'pan1' },
      { id: 'l2', payroll_id: 'rnr-p-456', amount: '100000.00', payee_pan_hash: null },
    ]

    vi.mocked(db.payroll.findUnique).mockResolvedValueOnce(mockPrismaPayroll as any)
    vi.mocked(db.payroll_line.findMany).mockResolvedValueOnce(mockPrismaLines as any)

    const adapter = new RnrPayrollFactAdapter()
    const facts = await adapter.resolveDomainFacts('rnr-p-456')

    expect(facts.payroll_id).toBe('rnr-p-456')
    expect(facts.payroll_code).toBe('RNR-2026-002')
    expect(facts.is_approved).toBe(false)
    expect(facts.has_award_no).toBe(false)
    expect(facts.valuation_reconciled).toBe(true)
    expect(facts.has_unverified_pan).toBe(true)
    expect(facts.line_count).toBe(2)
  })
})

describe('RnrPayrollChecklistResolver', () => {
  it('should resolve facts from condition builder when provided', async () => {
    const mockContextBuilder = {
      buildContext: vi.fn().mockResolvedValueOnce({
        toDictionary: () => ({
          payroll_id: 'p-1',
          state: 'UnitSubmitted',
          is_approved: false,
          is_rfctlarr_mode: true,
        }),
      }),
    }

    const resolver = new RnrPayrollChecklistResolver(mockContextBuilder as any)
    const result = await resolver.resolve('p-1')

    expect(mockContextBuilder.buildContext).toHaveBeenCalledWith(
      CHECKABLE_ENTITY_TYPES.RNR_PAYROLL,
      'p-1'
    )
    expect(result.payroll_id).toBe('p-1')
    expect(result.state).toBe('UnitSubmitted')
    expect(result.is_rfctlarr_mode).toBe(true)
  })
})
