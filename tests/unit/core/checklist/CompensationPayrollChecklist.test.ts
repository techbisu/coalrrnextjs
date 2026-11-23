import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { PayrollChecklistResolver } from '@/modules/payrolls/services/PayrollChecklistResolver'
import { CompensationPayrollFactAdapter } from '@/core/flags/adapters/CompensationPayrollFactAdapter'
import { FactResolver } from '@/core/flags/services/FactResolver'
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    compensation_payroll: {
      findUnique: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
    project: {
      findUnique: vi.fn(),
    },
  },
}))

describe('Module 4 (COMPENSATION_PAYROLL) Checklist & Fact Adapter Suite', () => {
  let mockRepo: IChecklistRepository
  let factResolver: FactResolver
  let contextBuilder: ConditionContextBuilder
  let payrollResolver: PayrollChecklistResolver
  let registry: ChecklistContextRegistry
  let useCase: GetChecklistStatusUseCase
  let factAdapter: CompensationPayrollFactAdapter

  const mockRules = [
    {
      chk_id: 'r1',
      chk_code: 'COMP_PAYROLL_VALUATION_RECONCILED',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      title: 'Valuation Reconciliation Clearance',
      requirement_type: 'BOOLEAN_DECLARATION',
      is_mandatory: true,
      display_order: 10,
      show_if: null,
    },
    {
      chk_id: 'r2',
      chk_code: 'COMP_PAYROLL_ANTI_DUP_SIGNED',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      title: 'Anti-Duplication Certificate (4-Signature Ceremony)',
      requirement_type: 'DOCUMENT_UPLOAD',
      is_mandatory: true,
      display_order: 20,
      show_if: null,
    },
    {
      chk_id: 'r3',
      chk_code: 'COMP_PAYROLL_PAN_VERIFIED',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      title: 'Payee PAN Verification & Deduplication',
      requirement_type: 'BOOLEAN_DECLARATION',
      is_mandatory: true,
      display_order: 30,
      show_if: null,
    },
    {
      chk_id: 'r4',
      chk_code: 'COMP_PAYROLL_SOLATIUM_MULTIPLIER',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      title: 'Statutory Solatium & Multiplier Audit',
      requirement_type: 'BOOLEAN_DECLARATION',
      is_mandatory: true,
      display_order: 40,
      show_if: null,
    },
    {
      chk_id: 'r5',
      chk_code: 'COMP_PAYROLL_CMD_SANCTION_RECORD',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      title: 'CMD Administrative Sanction Order',
      requirement_type: 'DOCUMENT_UPLOAD',
      is_mandatory: true,
      display_order: 50,
      show_if: null,
    },
  ]

  beforeEach(() => {
    vi.clearAllMocks()

    mockRepo = {
      findRulesByModule: vi.fn().mockResolvedValue(mockRules),
      findSubmissions: vi.fn().mockResolvedValue([]),
      findSubmission: vi.fn().mockResolvedValue(null),
      upsertSubmission: vi.fn(),
    }

    const mockFlagRepo: any = {
      getAll: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn(),
      delete: vi.fn(),
    }

    factResolver = new FactResolver(mockFlagRepo)
    factAdapter = new CompensationPayrollFactAdapter()
    factResolver.registerAdapter(factAdapter)
    contextBuilder = new ConditionContextBuilder(factResolver)

    payrollResolver = new PayrollChecklistResolver(contextBuilder)
    registry = new ChecklistContextRegistry()
    registry.register(MODULE_CODES.COMPENSATION_PAYROLL, payrollResolver)

    useCase = new GetChecklistStatusUseCase(mockRepo, registry)
  })

  it('1. CompensationPayrollFactAdapter queries db.project with projCd without invalid proj_cd argument', async () => {
    const mockPayroll = {
      id: 'pay-001',
      payroll_code: 'PAY/2026/001',
      project_id: 'PRJ_RAJMAHAL',
      proposal_id: null,
      state: 'Drafting',
      total_award: '1000000.00',
      landowner_count: 2,
      multiplication_factor: '1.0',
      compensation_payroll_line: [],
      meta: JSON.stringify({}),
    }

    vi.mocked(db.compensation_payroll.findUnique).mockResolvedValue(mockPayroll as any)
    vi.mocked(db.project.findUnique).mockResolvedValue({
      projCd: 'PRJ_RAJMAHAL',
      projNm: 'Rajmahal OCP',
      landBudget: 5000000,
    } as any)

    const facts = await factAdapter.resolveDomainFacts('pay-001')

    expect(db.project.findUnique).toHaveBeenCalledWith({
      where: { projCd: 'PRJ_RAJMAHAL' },
    })
    expect(facts.payroll_id).toBe('pay-001')
    expect(facts.state).toBe('Drafting')
    expect(facts.budget_exceeded).toBe(false)
  })

  it('2. Returns stage-gated checklist items: 2 in Drafting (Unit Stage) and all 5 in CmdSanction (HQ Stage)', async () => {
    const mockPayroll = {
      id: 'pay-001',
      payroll_code: 'PAY/2026/001',
      project_id: 'PRJ_RAJMAHAL',
      proposal_id: null,
      state: 'Drafting',
      total_award: '1000000.00',
      landowner_count: 2,
      multiplication_factor: '1.0',
      compensation_payroll_line: [],
      meta: JSON.stringify({}),
    }

    vi.mocked(db.compensation_payroll.findUnique).mockResolvedValue(mockPayroll as any)
    vi.mocked(db.project.findUnique).mockResolvedValue({
      projCd: 'PRJ_RAJMAHAL',
      projNm: 'Rajmahal OCP',
    } as any)

    const draftingResult = await useCase.execute({
      moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
      checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
      checkableId: 'pay-001',
    })

    expect(draftingResult.isSuccess).toBe(true)
    const draftingChecklist = draftingResult.value
    // In Drafting (Unit Stage), only the 2 Unit-level statutory requirements are active
    expect(draftingChecklist.items).toHaveLength(2)
    expect(draftingChecklist.items.map((i: any) => i.chkCode)).toEqual([
      'COMP_PAYROLL_VALUATION_RECONCILED',
      'COMP_PAYROLL_ANTI_DUP_SIGNED',
    ])

    // In CmdSanction (HQ Stage), all 5 statutory checklist requirements across all 3 stages are visible
    mockPayroll.state = 'CmdSanction'
    const hqResult = await useCase.execute({
      moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
      checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
      checkableId: 'pay-001',
    })
    expect(hqResult.isSuccess).toBe(true)
    const hqChecklist = hqResult.value
    expect(hqChecklist.items).toHaveLength(5)
    expect(hqChecklist.items.map((i: any) => i.chkCode)).toEqual([
      'COMP_PAYROLL_VALUATION_RECONCILED',
      'COMP_PAYROLL_ANTI_DUP_SIGNED',
      'COMP_PAYROLL_PAN_VERIFIED',
      'COMP_PAYROLL_SOLATIUM_MULTIPLIER',
      'COMP_PAYROLL_CMD_SANCTION_RECORD',
    ])
  })

  it('3. Demonstrates the bug: restrictive show_if filters out all rules in Drafting', async () => {
    const buggyRules = [
      {
        chk_id: 'r1',
        chk_code: 'COMP_PAYROLL_VALUATION_RECONCILED',
        show_if: { or: [{ op: 'eq', field: 'current_stage_cd', value: 'UnitSubmitted' }] },
      },
      {
        chk_id: 'r2',
        chk_code: 'COMP_PAYROLL_ANTI_DUP_SIGNED',
        show_if: { or: [{ op: 'eq', field: 'current_stage_cd', value: 'UnitSubmitted' }] },
      },
      {
        chk_id: 'r3',
        chk_code: 'COMP_PAYROLL_PAN_VERIFIED',
        show_if: { or: [{ op: 'eq', field: 'current_stage_cd', value: 'AreaVetting' }] },
      },
      {
        chk_id: 'r4',
        chk_code: 'COMP_PAYROLL_SOLATIUM_MULTIPLIER',
        show_if: { or: [{ op: 'eq', field: 'current_stage_cd', value: 'HqVetting' }] },
      },
      {
        chk_id: 'r5',
        chk_code: 'COMP_PAYROLL_CMD_SANCTION_RECORD',
        show_if: { or: [{ op: 'eq', field: 'current_stage_cd', value: 'CmdSanction' }] },
      },
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(buggyRules as any)

    const mockPayroll = {
      id: 'pay-001',
      payroll_code: 'PAY/2026/001',
      project_id: 'PRJ_RAJMAHAL',
      proposal_id: null,
      state: 'Drafting',
      total_award: '1000000.00',
      landowner_count: 2,
      multiplication_factor: '1.0',
      compensation_payroll_line: [],
      meta: JSON.stringify({}),
    }

    vi.mocked(db.compensation_payroll.findUnique).mockResolvedValue(mockPayroll as any)
    vi.mocked(db.project.findUnique).mockResolvedValue({
      projCd: 'PRJ_RAJMAHAL',
      projNm: 'Rajmahal OCP',
    } as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
      checkableType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
      checkableId: 'pay-001',
    })

    expect(result.isSuccess).toBe(true)
    const checklist = result.value
    // With restrictive show_if, all 5 rules evaluate to false in Drafting -> 0 items!
    expect(checklist.items).toHaveLength(0)
  })
})
