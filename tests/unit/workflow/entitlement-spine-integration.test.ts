/**
 * tests/unit/workflow/entitlement-spine-integration.test.ts
 *
 * Entitlement & Payroll Modules Spine Integration Tests (Phase 7 Wave 3):
 * - Module 4: COMPENSATION_PAYROLL (Banker's Rounding HALF_EVEN, BR-3 anti-duplication)
 * - Module 9: RNR_PAYROLL (Statutory allowances, anti-duplication)
 * - Module 8: DISBURSEMENT (4-Way Convergence Gate DEC-33, active encroachment blocker BR-47,
 *   Form-D append-only ledger idempotency DEC-34, BR-2 XOR burn)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ROLE_NAMES } from '@/core/config/rbac.config';
import { AdvanceCompensationPayrollUseCase } from '@/application/use-cases/payrolls/AdvanceCompensationPayrollUseCase'
import { AdvanceRnrPayrollUseCase } from '@/application/use-cases/rnr-payrolls/AdvanceRnrPayrollUseCase'
import { AdvanceDisbursementUseCase } from '@/application/use-cases/disbursement/AdvanceDisbursementUseCase'
import { AdvanceEmploymentWorkflowUseCase } from '@/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase'
import { AdvancePafCensusWorkflowUseCase } from '@/application/use-cases/paf/AdvancePafCensusWorkflowUseCase'
import { AdvanceRnrAllotmentUseCase } from '@/application/use-cases/rnr-payrolls/AdvanceRnrAllotmentUseCase'
import { AdvanceClaimWorkflowUseCase } from '@/application/use-cases/land-acquisition/claims/AdvanceClaimWorkflowUseCase'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import { PAYROLL_STATES } from '@/core/workflow/flows/payroll.flow'
import { RNR_PAYROLL_STATES, RNR_ALLOTMENT_STATES } from '@/core/workflow/flows/rnr.flow'
import { DISBURSEMENT_STATES } from '@/core/workflow/flows/disbursement.flow'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { PAF_CENSUS_STATES } from '@/core/workflow/flows/paf.flow'
import { CLAIMS_STATES } from '@/core/workflow/flows/claims.flow'
import { FormDLedgerService } from '@/modules/disbursement/services/FormDLedgerService'
import type { ConvergenceCandidateInput } from '@/modules/disbursement/interfaces/IConvergenceService'

vi.mock('@/infrastructure/di/Container', async () => {
  const { Result } = await import('@/core')
  return {
    getChecklistStatusUseCase: {
      execute: vi.fn().mockResolvedValue(
        Result.ok({
          isCurrentStageComplete: true,
          currentStage: { code: 'INIT', label: 'Initiation', stepOrder: 1 },
          items: [],
        })
      ),
    },
  }
})

vi.mock('@/lib/db', () => ({
  db: {
    compensation_payroll: {
      findUnique: vi.fn().mockImplementation(async ({ where }: any) => ({
        id: where?.id || where?.payroll_id || 'PAY-001',
        payroll_id: where?.payroll_id || where?.id || 'PAY-001',
        project_id: 'PROJ-01',
        acq_mode_id: 1,
        state: 'DRAFTING',
        status: 'DRAFTING',
      })),
      findMany: vi.fn().mockResolvedValue([]),
    },
    entity_flag: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    manual_milestone: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    payroll: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    rnr_payroll: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    checklist_submission: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    checklist_requirement_rule: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    application: {
      findUnique: vi.fn().mockImplementation(async ({ where }: any) => {
        if (where?.application_id === 'EMP-APP-002') {
          return {
            application_id: 'EMP-APP-002',
            application_code: 'EMP/KJD/0042',
            pool_id: 'POOL-EMP-002',
            proj_cd: 'KJD',
            nominee_pan_hash: 'pan-hash-emp-002',
            nominee_name: 'Verified Nominee',
            nominee_gender: 'M',
            state: 'WEBSITE_PUBLICATION',
            publication_expires_ts: BigInt(1000000000),
            screening_data: { medical_fitness_verified: true, medical_status: 'FIT_CATEGORY_A' },
            nominee_pool: {
              pool_id: 'POOL-EMP-002',
              status: 'THRESHOLD_MET',
              pooled_acreage: 2.5,
              nominee_pool_contribution: [{ status: 'ACTIVE', share_reg_id: 'SR-EMP-002' }],
            },
          }
        }
        return null
      }),
    },
    project: {
      findUnique: vi.fn().mockResolvedValue({ projCd: 'KJD', totalEmpSanctioned: 50 }),
    },
    workflow_freeze: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    entitlement_ledger: {
      findFirst: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(0),
    },
    employment_nominee_pool_contribution: {
      findMany: vi.fn().mockResolvedValue([{ id: 'CONTRIB-EMP-002', status: 'ACTIVE' }]),
    },
    file_attachment: {
      findMany: vi.fn().mockResolvedValue([{ entity_id: 'CONTRIB-EMP-002', file_id: 'signed-form-a-emp-002' }]),
    },
    $queryRawUnsafe: vi.fn().mockResolvedValue([]),
    $queryRaw: vi.fn().mockResolvedValue([]),
  },
}))

function createMockPrisma() {
  const processes = new Map<string, any>()
  const actions: any[] = []
  const formDLedger = new Map<string, any>()
  const manualMilestones: any[] = []

  const client: any = {
    process: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const p of processes.values()) {
          let match = true
          if (where.entity_type && p.entity_type !== where.entity_type) match = false
          if (where.entity_id && p.entity_id !== where.entity_id) match = false
          if (where.flow_code && p.flow_code !== where.flow_code) match = false
          if (match) return { ...p }
        }
        return null
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const p = processes.get(where.id)
        return p ? { ...p } : null
      }),
      create: vi.fn(async ({ data }: any) => {
        const id = data.id ?? `proc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const record = {
          id,
          entity_type: data.entity_type,
          entity_id: data.entity_id,
          flow_code: data.flow_code,
          state: data.state,
          claimed_by: data.claimed_by ?? null,
          pending_review: data.pending_review ?? null,
          state_entered_at: new Date(),
          created_at: new Date(),
        }
        processes.set(id, record)
        return { ...record }
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = processes.get(where.id)
        if (!p) throw new Error('Process not found')
        const updated = {
          ...p,
          ...data,
        }
        processes.set(where.id, updated)
        return { ...updated }
      }),
    },
    workflow_action: {
      create: vi.fn(async ({ data }: any) => {
        const id = `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const record = {
          id,
          process_id: data.process_id,
          action: data.action,
          from_state: data.from_state,
          to_state: data.to_state,
          actor_id: data.actor_id,
          justification: data.justification,
          recommendation: data.recommendation ?? null,
          in_reply_to: data.in_reply_to ?? null,
          meta: data.meta ?? {},
          created_at: new Date(),
        }
        actions.push(record)
        return { ...record }
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return actions.filter((a) => a.process_id === where.process_id)
      }),
    },
    form_d_ledger: {
      findFirst: vi.fn(async ({ where }: any) => {
        if (where.idempotency_key && formDLedger.has(where.idempotency_key)) {
          return { ...formDLedger.get(where.idempotency_key) }
        }
        return null
      }),
      create: vi.fn(async ({ data }: any) => {
        const record = {
          ...data,
          id: data.id ?? `tx-${Date.now()}`,
          created_at: new Date(),
        }
        formDLedger.set(data.idempotency_key, record)
        return { ...record }
      }),
    },
    manual_milestone: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          manualMilestones.find((m) => {
            if (where?.entity_id && m.entity_id !== where.entity_id) return false
            if (where?.milestone_type && m.milestone_type !== where.milestone_type) return false
            if (where?.outcome && m.outcome !== where.outcome) return false
            return true
          }) ?? null
        )
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return manualMilestones.filter((m) => !where?.entity_id || m.entity_id === where.entity_id)
      }),
      create: vi.fn(async ({ data }: any) => {
        const rec = { id: `ms-${manualMilestones.length + 1}`, ...data }
        manualMilestones.push(rec)
        return rec
      }),
    },
    application: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.application_id === 'EMP-APP-002') {
          return {
            application_id: 'EMP-APP-002',
            pool_id: 'POOL-EMP-002',
            nominee_pan_hash: 'pan-hash-emp-002',
            screening_data: { medical_fitness_verified: true, medical_status: 'FIT_CATEGORY_A' },
          }
        }
        return null
      }),
    },
    checklist_submission: {
      findMany: vi.fn(async () => []),
      findFirst: vi.fn(async () => null),
    },
    employment_nominee_pool_contribution: {
      findMany: vi.fn(async ({ where }: any) => {
        if (where?.pool_id === 'POOL-EMP-002') {
          return [{ id: 'CONTRIB-EMP-002', status: 'ACTIVE' }]
        }
        return []
      }),
    },
    file_attachment: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids: string[] = where?.entity_id?.in ?? []
        if (ids.includes('CONTRIB-EMP-002')) {
          return [{ entity_id: 'CONTRIB-EMP-002', file_id: 'signed-form-a-emp-002' }]
        }
        return []
      }),
    },
    document_template_signature: {
      findMany: vi.fn(async ({ where }: any) => {
        if (where?.template_code === 'DISBURSEMENT_ORDER') {
          return [
            {
              sig_permission: 'disbursement.approve_finance',
              workflow_state: 'FINANCE_APPROVED',
              is_required: true,
              display_order: 1,
            },
          ]
        }
        return []
      }),
    },
    document_instance: {
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.template_code === 'ANTI_DUPLICATION_CERT' && where?.application_id === 'PAY-001') {
          const signedAt = new Date().toISOString()
          return {
            id: 'doc-anti-dup-pay-001',
            template_code: 'ANTI_DUPLICATION_CERT',
            application_id: 'PAY-001',
            signature_data_json: [
              { role: 'COLLIERY_SURVEYOR', signed_at: signedAt },
              { role: 'COLLIERY_MANAGER', signed_at: signedAt },
              { role: 'AREA_REVENUE_OFFICER', signed_at: signedAt },
              { role: 'AREA_FINANCE_MANAGER', signed_at: signedAt },
            ],
          }
        }
        if (where?.template_code === 'DISBURSEMENT_ORDER' && where?.application_id === 'BATCH-REL-01') {
          return {
            id: 'doc-disb-rel-01',
            template_code: 'DISBURSEMENT_ORDER',
            application_id: 'BATCH-REL-01',
            signature_data_json: [
              { sig_permission: 'disbursement.approve_finance', signed_at: new Date().toISOString() },
            ],
          }
        }
        return null
      }),
    },
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(client)),
    $queryRaw: vi.fn(async (strings: any, ...values: any[]) => {
      const sqlText = Array.isArray(strings) ? strings.join(' ') : String(strings ?? '')
      if (sqlText.includes('disbursement.order')) {
        return [
          {
            order_id: values[0] || 'BATCH-REL-01',
            status: 'FINANCE_APPROVED',
            title_converged: true,
            possession_converged: true,
            award_converged: true,
            demarcation_converged: true,
            beneficiary_account_verified: true,
          },
        ]
      }
      const id = values[0]
      if (id && processes.has(id)) {
        return [processes.get(id)]
      }
      for (const p of processes.values()) {
        if (p.id === id) return [p]
      }
      return []
    }),
  }

  return { client, processes, actions, formDLedger }
}

describe('AdvanceCompensationPayrollUseCase (Module 4 Integration)', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
      eventBus: mockEventBus,
    })
  })

  it('enforces Banker Rounding (HALF_EVEN) on payroll calculation lines', async () => {
    const useCase = new AdvanceCompensationPayrollUseCase({ engine })
    const result = await useCase.execute({
      payrollId: 'PAY-001',
      action: 'submit_unit',
      toState: PAYROLL_STATES.UNIT_SUBMITTED,
      user: { id: 10, roles: [ROLE_NAMES.UNIT_SURVEYOR] },
      justification: 'Calculating baseline land valuation entitlements with fractional shares',
      meta: {
        antiDuplicationSigned: true,
        lines: [
          { line_id: 'L1', amount: 125000.125 }, // Banker rounds to 125000.12 (even)
          { line_id: 'L2', amount: 125000.135 }, // Banker rounds to 125000.14 (even)
        ],
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(PAYROLL_STATES.UNIT_SUBMITTED)
    expect((result.value!.meta as any)?.lines[0].amount).toBe(125000.12)
    expect((result.value!.meta as any)?.lines[1].amount).toBe(125000.14)
  }, 30000)

  it('blocks UnitSubmitted if 4-signature anti-duplication certificate is incomplete (BR-3)', async () => {
    const useCase = new AdvanceCompensationPayrollUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'COMPENSATION_PAYROLL',
        entity_id: 'PAY-001',
        flow_code: 'COMPENSATION_PAYROLL',
        state: PAYROLL_STATES.DRAFTING,
      },
    })

    // Only 2 signatures present (Surveyor & Manager)
    mockPrisma.client.document_instance.findFirst.mockResolvedValueOnce({
      id: 'doc-anti-dup-incomplete',
      template_code: 'ANTI_DUPLICATION_CERT',
      application_id: 'PAY-001',
      signature_data_json: [
        { role: 'COLLIERY_SURVEYOR', signed_at: new Date().toISOString() },
        { role: 'COLLIERY_MANAGER', signed_at: new Date().toISOString() },
      ],
    })

    const result = await useCase.execute({
      payrollId: 'PAY-001',
      action: 'submit_unit',
      toState: PAYROLL_STATES.UNIT_SUBMITTED,
      user: { id: 20, roles: [ROLE_NAMES.UNIT_SURVEYOR] },
      justification: 'Sanctioning compensation roll without project officer counter-signature',
      meta: {
        anti_duplication_signatures: ['SURVEYOR', 'LAND_OFFICER'],
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('BR-3:')
  })

  it('successfully reaches UnitSubmitted when all 4 statutory anti-dup signatures are verified', async () => {
    const useCase = new AdvanceCompensationPayrollUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'COMPENSATION_PAYROLL',
        entity_id: 'PAY-001',
        flow_code: 'COMPENSATION_PAYROLL',
        state: PAYROLL_STATES.DRAFTING,
      },
    })

    const result = await useCase.execute({
      payrollId: 'PAY-001',
      action: 'submit_unit',
      toState: PAYROLL_STATES.UNIT_SUBMITTED,
      user: { id: 20, roles: [ROLE_NAMES.UNIT_SURVEYOR] },
      justification: 'Sanctioning compensation roll with all 4 anti-duplication signatures verified',
      meta: {
        anti_duplication_signatures: [
          'SURVEYOR',
          'LAND_OFFICER',
          'MINE_MANAGER',
          'PROJECT_OFFICER',
        ],
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(PAYROLL_STATES.UNIT_SUBMITTED)
  }, 30000)

  it('allocates award_no and updates state when reaching AwardPublished', async () => {
    const mockRepo: any = {
      findPayrollById: vi.fn().mockResolvedValue({
        id: 'PAY-001',
        project_id: 'PROJ-01',
        state: PAYROLL_STATES.CMD_SANCTION,
        meta: '{}',
      }),
      allocateAwardNo: vi.fn().mockResolvedValue('AWD/PROJ-01/2026/001'),
      updatePayrollState: vi.fn().mockResolvedValue({
        id: 'PAY-001',
        state: PAYROLL_STATES.AWARD_PUBLISHED,
        award_no: 'AWD/PROJ-01/2026/001',
      }),
    }
    const useCase = new AdvanceCompensationPayrollUseCase({ engine, payrollRepo: mockRepo })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'COMPENSATION_PAYROLL',
        entity_id: 'PAY-001',
        flow_code: 'COMPENSATION_PAYROLL',
        state: PAYROLL_STATES.CMD_SANCTION,
      },
    })
    await mockPrisma.client.manual_milestone.create({
      data: {
        entity_type: 'compensation_payroll',
        entity_id: 'PAY-001',
        milestone_type: 'CMD_SANCTION',
        outcome: 'COMPLETED',
      },
    })

    const result = await useCase.execute({
      payrollId: 'PAY-001',
      action: 'publish_award',
      toState: PAYROLL_STATES.AWARD_PUBLISHED,
      user: { id: 1, roles: [ROLE_NAMES.GM_LRE] },
      justification: 'Publishing formal compensation award following CMD administrative sanction approval',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(PAYROLL_STATES.AWARD_PUBLISHED)
    expect(mockRepo.allocateAwardNo).toHaveBeenCalledWith('PROJ-01')
    expect(mockRepo.updatePayrollState).toHaveBeenCalledWith(
      'PAY-001',
      PAYROLL_STATES.AWARD_PUBLISHED,
      expect.objectContaining({
        award_publication: expect.objectContaining({
          award_no: 'AWD/PROJ-01/2026/001',
        }),
      }),
      'AWD/PROJ-01/2026/001'
    )
  }, 30000)
})

describe('AdvanceRnrPayrollUseCase (Module 9 Integration)', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
      eventBus: mockEventBus,
    })
  })

  it('blocks CMD Sanction if anti-duplication undertaking is missing', async () => {
    const useCase = new AdvanceRnrPayrollUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'RNR_PAYROLL',
        entity_id: 'RNR-001',
        flow_code: 'RNR_PAYROLL',
        state: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      },
    })

    const result = await useCase.execute({
      payrollId: 'RNR-001',
      action: 'sanction_cmd',
      toState: RNR_PAYROLL_STATES.CMD_SANCTION,
      user: { id: 20, roles: [ROLE_NAMES.SUPER_ADMINISTRATOR] },
      justification: 'Attempting R&R desk sanction without verified anti-duplication undertaking',
      meta: { antiDuplicationSigned: false },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('ANTI_DUPLICATION_REQUIRED')
  })

  it('successfully sanctions R&R payroll when anti-duplication undertaking is signed', async () => {
    const useCase = new AdvanceRnrPayrollUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'RNR_PAYROLL',
        entity_id: 'RNR-001',
        flow_code: 'RNR_PAYROLL',
        state: RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
      },
    })

    const result = await useCase.execute({
      payrollId: 'RNR-001',
      action: 'sanction_cmd',
      toState: RNR_PAYROLL_STATES.CMD_SANCTION,
      user: { id: 20, roles: [ROLE_NAMES.SUPER_ADMINISTRATOR] },
      justification: 'Sanctioning R&R allowance payout with verified anti-duplication certificate',
      meta: { antiDuplicationSigned: true },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(RNR_PAYROLL_STATES.CMD_SANCTION)
  })
})

describe('AdvanceDisbursementUseCase (Module 8 Integration)', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine
  let formDLedgerService: FormDLedgerService

  const convergedCandidate: ConvergenceCandidateInput = {
    claim_id: 'CLM-001',
    award_state: 'AWARD_PUBLISHED',
    claim_state: 'PAYMENT_ELIGIBLE',
    possession_status: 'SIGNED_LOCKED',
    census_state: 'LOCKED',
    has_active_encroachments: false,
    encroachment_count: 0,
  }

  const unconvergedCandidateMissingPillars: ConvergenceCandidateInput = {
    claim_id: 'CLM-002',
    award_state: 'Draft', // Pillar 1 missing
    claim_state: 'Submitted', // Pillar 2 missing
    possession_status: 'PENDING', // Pillar 3 missing
    census_state: 'DRAFT', // Pillar 4 missing
  }

  const encumberedCandidate: ConvergenceCandidateInput = {
    claim_id: 'CLM-003',
    award_state: 'AWARD_PUBLISHED',
    claim_state: 'PAYMENT_ELIGIBLE',
    possession_status: 'SIGNED_LOCKED',
    census_state: 'LOCKED',
    has_active_encroachments: true, // Pillar 3 active encroachment blocker!
    encroachment_count: 1,
    active_encroachments: ['PP_ACT_NOTICE_1_SERVED'],
  }

  const directPurchaseCandidate: ConvergenceCandidateInput = {
    claim_id: 'CLM-004',
    award_state: 'AWARD_PUBLISHED',
    claim_state: 'PAYMENT_ELIGIBLE',
    census_state: 'LOCKED',
    is_direct_purchase: true, // Possession bypassed for Mode 6
  }

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
      eventBus: mockEventBus,
    })

    const mockRepo: any = {
      findFormDLedgerByIdempotencyKey: vi.fn(async (key: string) => {
        return mockPrisma.formDLedger.get(key) ?? null
      }),
      createFormDLedgerRecord: vi.fn(async (data: any) => {
        mockPrisma.formDLedger.set(data.idempotency_key, data)
        return { ...data }
      }),
      appendLedgerEntry: vi.fn(async (data: any) => {
        const id = `tx-${Date.now()}`
        const already_paid = mockPrisma.formDLedger.has(data.idempotency_key)
        mockPrisma.formDLedger.set(data.idempotency_key, data)
        return {
          success: true,
          entry_id: id,
          already_paid,
          ledger_entry: { ...data, id },
        }
      }),
    }
    formDLedgerService = new FormDLedgerService(mockRepo)
  })

  it('fails closed on 4-way convergence join when statutory pillars are unsatisfied', async () => {
    const useCase = new AdvanceDisbursementUseCase({
      engine,
      formDLedgerService,
    })

    await mockPrisma.client.process.create({
      data: {
        entity_type: 'DISBURSEMENT',
        entity_id: 'BATCH-001',
        flow_code: 'DISBURSEMENT',
        state: DISBURSEMENT_STATES.BATCH_GENERATED,
      },
    })

    const result = await useCase.execute({
      batchId: 'BATCH-001',
      action: 'VERIFY_CONVERGENCE',
      toState: DISBURSEMENT_STATES.PILLARS_CONVERGED,
      user: { id: 15, roles: [ROLE_NAMES.AREA_FINANCE_MANAGER] },
      justification: 'Auditing 4-way convergence before payment release to state treasury',
      meta: { candidate: unconvergedCandidateMissingPillars },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('CONVERGENCE_GATE_FAILED')
    expect(result.error).toContain('AWARD_NOT_PUBLISHED')
    expect(result.error).toContain('CLAIM_NOT_PAYMENT_ELIGIBLE')
  })

  it('blocks convergence when candidate plot carries an active encroachment (BR-47)', async () => {
    const useCase = new AdvanceDisbursementUseCase({
      engine,
      formDLedgerService,
    })

    await mockPrisma.client.process.create({
      data: {
        entity_type: 'DISBURSEMENT',
        entity_id: 'BATCH-001',
        flow_code: 'DISBURSEMENT',
        state: DISBURSEMENT_STATES.BATCH_GENERATED,
      },
    })

    const result = await useCase.execute({
      batchId: 'BATCH-001',
      action: 'VERIFY_CONVERGENCE',
      toState: DISBURSEMENT_STATES.PILLARS_CONVERGED,
      user: { id: 15, roles: [ROLE_NAMES.AREA_FINANCE_MANAGER] },
      justification: 'Auditing convergence for parcel undergoing active eviction proceedings',
      meta: { candidate: encumberedCandidate },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('CONVERGENCE_GATE_FAILED')
    expect(result.error).toContain('ENCROACHMENT_ACTIVE_BLOCKER')
  })

  it('successfully converges candidate parcel and advances to PillarsConverged', async () => {
    const useCase = new AdvanceDisbursementUseCase({
      engine,
      formDLedgerService,
    })

    await mockPrisma.client.process.create({
      data: {
        entity_type: 'DISBURSEMENT',
        entity_id: 'BATCH-001',
        flow_code: 'DISBURSEMENT',
        state: DISBURSEMENT_STATES.BATCH_GENERATED,
      },
    })

    const result = await useCase.execute({
      batchId: 'BATCH-001',
      action: 'VERIFY_CONVERGENCE',
      toState: DISBURSEMENT_STATES.PILLARS_CONVERGED,
      user: { id: 15, roles: [ROLE_NAMES.AREA_FINANCE_MANAGER] },
      justification: '100% convergence achieved across award, claim, possession and census pillars',
      meta: { candidate: convergedCandidate },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.action.toState).toBe(DISBURSEMENT_STATES.PILLARS_CONVERGED)
    expect(result.value!.convergenceDiagnosis?.is_converged).toBe(true)
  })

  it('successfully converges Direct Purchase parcel via statutory possession bypass', async () => {
    const useCase = new AdvanceDisbursementUseCase({
      engine,
      formDLedgerService,
    })

    await mockPrisma.client.process.create({
      data: {
        entity_type: 'DISBURSEMENT',
        entity_id: 'BATCH-DP-01',
        flow_code: 'DISBURSEMENT',
        state: DISBURSEMENT_STATES.BATCH_GENERATED,
      },
    })

    const result = await useCase.execute({
      batchId: 'BATCH-DP-01',
      action: 'VERIFY_CONVERGENCE',
      toState: DISBURSEMENT_STATES.PILLARS_CONVERGED,
      user: { id: 15, roles: [ROLE_NAMES.AREA_FINANCE_MANAGER] },
      justification: 'Direct Purchase deed executed; possession bypassed per statutory property law',
      meta: { candidate: directPurchaseCandidate },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.action.toState).toBe(DISBURSEMENT_STATES.PILLARS_CONVERGED)
    expect(result.value!.convergenceDiagnosis?.details.is_direct_purchase_bypass).toBe(true)
  })

  it('releases batch, generates Form-D ledger records with SHA-256 idempotency, and executes BR-2 XOR burn', async () => {
    const useCase = new AdvanceDisbursementUseCase({
      engine,
      formDLedgerService,
    })

    await mockPrisma.client.process.create({
      data: {
        entity_type: 'DISBURSEMENT',
        entity_id: 'BATCH-REL-01',
        flow_code: 'DISBURSEMENT',
        state: DISBURSEMENT_STATES.FINANCE_APPROVED,
      },
    })

    const releaseLines = [
      {
        line_id: 'LINE-01',
        payroll_line_id: 'LINE-01',
        claim_id: 'CLM-01',
        amount: 500000.5,
        ifsc: 'SBIN0001234',
        beneficiary_name: 'Suresh Kumar',
        account_number: '12345678901',
        monetary_in_lieu: true, // BR-2 XOR Burn!
        share_reg_id: 'SHARE-REG-01',
        proposal_id: 'PROP-01',
      },
      {
        line_id: 'LINE-02',
        payroll_line_id: 'LINE-02',
        claim_id: 'CLM-02',
        amount: 350000.0,
        ifsc: 'PUNB0005678',
        beneficiary_name: 'Anita Devi',
        account_number: '98765432100',
        monetary_in_lieu: false, // Retains nomination rights
        share_reg_id: 'SHARE-REG-02',
        proposal_id: 'PROP-01',
      },
    ]

    // 1. Initial Release
    const res1 = await useCase.execute({
      batchId: 'BATCH-REL-01',
      action: 'RELEASE_FUNDS',
      toState: DISBURSEMENT_STATES.RELEASED,
      user: { id: 99, roles: [ROLE_NAMES.AREA_FINANCE_MANAGER] },
      justification: 'Authorizing electronic batch transmission to SBI colliery payment gateway',
      meta: { lines: releaseLines },
    })

    expect(res1.isSuccess).toBe(true)
    expect(res1.value!.action.toState).toBe(DISBURSEMENT_STATES.RELEASED)
    expect(res1.value!.batchFile?.line_count).toBe(2)
    expect(res1.value!.batchFile?.batch_hash).toBeDefined()
    expect(res1.value!.transactions?.length).toBe(2)
    expect(res1.value!.transactions![0].already_existed).toBe(false)
    expect(res1.value!.burnedShares).toContain('SHARE-REG-01')
    expect(res1.value!.burnedShares).not.toContain('SHARE-REG-02')

    // 2. Re-executing release on same batch returns existing ledger transactions idempotently
    const res2 = await useCase.execute({
      batchId: 'BATCH-REL-01',
      action: 'RELEASE_FUNDS',
      toState: DISBURSEMENT_STATES.RELEASED,
      user: { id: 99, roles: [ROLE_NAMES.AREA_FINANCE_MANAGER] },
      justification: 'Re-transmitting release authorization to verify cryptographic idempotency',
      meta: { lines: releaseLines },
      processId: res1.value!.action.processId,
    })

    // Both lines returned with already_existed = true
    expect(res2.isSuccess).toBe(true)
    expect(res2.value!.transactions![0].already_existed).toBe(true)
    expect(res2.value!.transactions![1].already_existed).toBe(true)
    expect(res2.value!.transactions![0].idempotency_key).toBe(
      res1.value!.transactions![0].idempotency_key
    )
  })
})

describe('AdvanceEmploymentWorkflowUseCase (Module 6 Integration)', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
      eventBus: mockEventBus,
    })
  })

  it('rejects duplicate employment appointment for same PAN fail-closed (BR-1)', async () => {
    const useCase = new AdvanceEmploymentWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'EMPLOYMENT_APP',
        entity_id: 'EMP-APP-001',
        flow_code: 'EMPLOYMENT_APP',
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      },
    })

    const result = await useCase.execute({
      applicationId: 'EMP-APP-001',
      action: 'FORWARD',
      toState: EMPLOYMENT_STATES.UNIT_VERIFICATION,
      user: { id: 10, roles: [ROLE_NAMES.COLLIERY_MANAGER] },
      justification: 'Attempting PAN verification on candidate with prior lifetime job consumption',
      meta: {
        pan: 'ABCDE1234F',
        isPanDuplicate: true, // Prior appointment consumed
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('DUPLICATE_JOB_REJECTED')
  })

  it('rejects workflow advancement when actor user.id is missing or non-numeric (ACTOR_REQUIRED)', async () => {
    const useCase = new AdvanceEmploymentWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'EMPLOYMENT_APP',
        entity_id: 'EMP-APP-ACTOR-01',
        flow_code: 'EMPLOYMENT_APP',
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      },
    })

    const resMissing = await useCase.execute({
      applicationId: 'EMP-APP-ACTOR-01',
      action: 'ACCEPT',
      toState: EMPLOYMENT_STATES.ACCEPTED,
      user: { id: undefined as any, roles: [ROLE_NAMES.UNIT_SURVEYOR] },
      justification: 'Attempting employment workflow advance without a valid numeric actor ID',
    })
    expect(resMissing.isFailure).toBe(true)
    expect(resMissing.error).toContain('ACTOR_REQUIRED')

    const resNonNumeric = await useCase.execute({
      applicationId: 'EMP-APP-ACTOR-01',
      action: 'ACCEPT',
      toState: EMPLOYMENT_STATES.ACCEPTED,
      user: { id: 'officer-abc' as any, roles: [ROLE_NAMES.UNIT_SURVEYOR] },
      justification: 'Attempting employment workflow advance with a non-numeric actor ID',
    })
    expect(resNonNumeric.isFailure).toBe(true)
    expect(resNonNumeric.error).toContain('ACTOR_REQUIRED')
  })

  it('rejects Appointed transition without appoint_nominee / JOB_CONSUMED ledger proof (closes BR-07 bypass)', async () => {
    const useCase = new AdvanceEmploymentWorkflowUseCase({ engine })
    const procRes = await mockPrisma.client.process.create({
      data: {
        entity_type: 'EMPLOYMENT_APP',
        entity_id: 'EMP-APP-002',
        flow_code: 'EMPLOYMENT_APP',
        state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      },
    })

    // 1. AdvanceEmploymentWorkflowUseCase must NOT fabricate JOB/KJD/0042 or seq=1 from meta
    const ucResult = await useCase.execute({
      applicationId: 'EMP-APP-002',
      action: 'APPOINT',
      toState: EMPLOYMENT_STATES.APPOINTED,
      user: { id: 20, roles: [ROLE_NAMES.GM_LRE] },
      justification: 'Attempting transition to APPOINTED with caller meta serial instead of appoint_nominee',
      meta: {
        projCd: 'KJD',
        sequenceNo: 42,
        eightGatesPass: true,
      },
    })

    expect(ucResult.isFailure).toBe(true)
    expect(ucResult.error).toContain('BR07_APPOINTMENT_PROC_REQUIRED')

    // 2. Direct WorkflowSpineEngine.route() (POST /api/workflow/spine/route) must ALSO block via jobSerialAllocated
    const directRouteResult = await engine.route({
      processId: procRes.id,
      action: 'FORWARD',
      toState: EMPLOYMENT_STATES.APPOINTED,
      actorId: 20,
      actorRoles: ['GM_LRE'],
      justification: 'Attempting direct spine route to APPOINTED without JOB_CONSUMED ledger proof',
    })

    expect(directRouteResult.isFailure).toBe(true)
    expect(directRouteResult.error).toContain('GUARD_BLOCKED')
    expect(directRouteResult.error).toContain('jobSerialAllocated')
  })

  it('gates Appointed with atomic appoint_nominee serial allocation JOB/<proj_cd>/<seq> and JOB_CONSUMED ledger proof (BR-7)', async () => {
    const { db } = await import('@/lib/db')
    let appointedState: { job_serial_no: number | null; job_serial_code: string | null } = {
      job_serial_no: null,
      job_serial_code: null,
    }

    vi.mocked(db.application.findUnique).mockImplementation((async ({ where }: any) => {
      if (where?.application_id === 'EMP-APP-002') {
        return {
          application_id: 'EMP-APP-002',
          application_code: 'EMP/KJD/0042',
          pool_id: 'POOL-EMP-002',
          proj_cd: 'KJD',
          nominee_pan_hash: 'pan-hash-emp-002',
          nominee_name: 'Verified Nominee',
          nominee_gender: 'M',
          state: appointedState.job_serial_code ? 'APPOINTED' : 'WEBSITE_PUBLICATION',
          job_serial_no: appointedState.job_serial_no,
          job_serial_code: appointedState.job_serial_code,
          publication_expires_ts: BigInt(1000000000),
          screening_data: { medical_fitness_verified: true, medical_status: 'FIT_CATEGORY_A' },
          nominee_pool: {
            pool_id: 'POOL-EMP-002',
            status: 'THRESHOLD_MET',
            pooled_acreage: 2.5,
            nominee_pool_contribution: [{ status: 'ACTIVE', share_reg_id: 'SR-EMP-002' }],
          },
        } as any
      }
      return null
    }) as any)

    vi.mocked(db.entitlement_ledger.findFirst).mockImplementation((async ({ where }: any) => {
      if (where?.employment_app_id === 'EMP-APP-002' && where?.delta_type === 'JOB_CONSUMED') {
        return appointedState.job_serial_code
          ? ({
              entry_id: 'ledger-job-042',
              job_serial_no: appointedState.job_serial_no,
              job_serial_code: appointedState.job_serial_code,
            } as any)
          : null
      }
      return null
    }) as any)

    mockPrisma.client.application.findUnique.mockImplementation(async ({ where }: any) => {
      if (where?.application_id === 'EMP-APP-002') {
        return {
          application_id: 'EMP-APP-002',
          pool_id: 'POOL-EMP-002',
          nominee_pan_hash: 'pan-hash-emp-002',
          state: appointedState.job_serial_code ? 'APPOINTED' : 'WEBSITE_PUBLICATION',
          job_serial_no: appointedState.job_serial_no,
          job_serial_code: appointedState.job_serial_code,
          screening_data: { medical_fitness_verified: true, medical_status: 'FIT_CATEGORY_A' },
        }
      }
      return null
    })

    const mockEmploymentRepo: any = {
      appointNominee: vi.fn(async () => {
        appointedState = { job_serial_no: 42, job_serial_code: 'JOB/KJD/0042' }
        return {
          success: true,
          out_serial_code: 'JOB/KJD/0042',
          error_code: null,
          error_message: null,
        }
      }),
    }

    const useCase = new AdvanceEmploymentWorkflowUseCase({
      engine,
      employmentRepository: mockEmploymentRepo,
    })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'EMPLOYMENT_APP',
        entity_id: 'EMP-APP-002',
        flow_code: 'EMPLOYMENT_APP',
        state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      },
    })

    const result = await useCase.execute({
      applicationId: 'EMP-APP-002',
      action: 'APPOINT',
      toState: EMPLOYMENT_STATES.APPOINTED,
      user: { id: 20, roles: [ROLE_NAMES.GM_LRE] },
      justification: 'Allocating permanent corporate employment serial number under project lock',
      meta: {
        post_title: 'Mining Sirdar',
        unit_cd: 'UNIT-KJD',
        joining_date: '2026-12-15',
      },
    })

    expect(mockEmploymentRepo.appointNominee).toHaveBeenCalledTimes(1)
    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(EMPLOYMENT_STATES.APPOINTED)
    expect((result.value!.meta as any)?.job_serial_code).toBe('JOB/KJD/0042')
  })
})

describe('AdvancePafCensusWorkflowUseCase (Module 7 Integration)', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
      eventBus: mockEventBus,
    })
  })

  it('rejects Displaced classification for families without residential structure loss (DEC-36/BR-46)', async () => {
    const useCase = new AdvancePafCensusWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'PAF_CENSUS',
        entity_id: 'PAF-001',
        flow_code: 'PAF_CENSUS',
        state: PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED,
      },
    })

    const result = await useCase.execute({
      pafId: 'PAF-001',
      action: 'CLASSIFY_HOMESTEAD',
      toState: PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED,
      user: { id: 10, roles: [ROLE_NAMES.AREA_LAND_OFFICER] },
      justification: 'Attempting to classify agricultural-only land loser family as Displaced',
      meta: {
        classification: 'DISPLACED',
        hasHomesteadLoss: false, // Land loss only!
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('INVALID_CLASSIFICATION')
  })

  it('blocks FinalCensusApproved when unresolved citizen objections exist', async () => {
    const useCase = new AdvancePafCensusWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'PAF_CENSUS',
        entity_id: 'PAF-002',
        flow_code: 'PAF_CENSUS',
        state: PAF_CENSUS_STATES.OBJECTIONS_DISPOSED,
      },
    })

    const result = await useCase.execute({
      pafId: 'PAF-002',
      action: 'APPROVE_FINAL',
      toState: PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED,
      user: { id: 20, roles: [ROLE_NAMES.AREA_GENERAL_MANAGER] },
      justification: 'Sanctioning final census roll while citizen grievance hearings are pending',
      meta: {
        unresolvedObjectionsCount: 3,
        hasPendingObjections: true,
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('UNRESOLVED_OBJECTIONS')
  })

  it('successfully sanctions final census when all objections are disposed', async () => {
    const useCase = new AdvancePafCensusWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'PAF_CENSUS',
        entity_id: 'PAF-003',
        flow_code: 'PAF_CENSUS',
        state: PAF_CENSUS_STATES.OBJECTIONS_DISPOSED,
      },
    })

    const result = await useCase.execute({
      pafId: 'PAF-003',
      action: 'APPROVE_FINAL',
      toState: PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED,
      user: { id: 20, roles: [ROLE_NAMES.AREA_GENERAL_MANAGER] },
      justification: 'Sanctioning final census roll with 100% citizen objections formally disposed',
      meta: {
        unresolvedObjectionsCount: 0,
        hasPendingObjections: false,
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED)
  })
})

describe('AdvanceRnrAllotmentUseCase (Module 9 Allotment Integration)', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
      eventBus: mockEventBus,
    })
  })

  it('rejects colony plot allotment to non-displaced families (DEC-36/BR-46)', async () => {
    const useCase = new AdvanceRnrAllotmentUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'RNR_ALLOTMENT',
        entity_id: 'ALLOT-001',
        flow_code: 'RNR_ALLOTMENT',
        state: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      },
    })

    const result = await useCase.execute({
      allotmentId: 'ALLOT-001',
      action: 'SANCTION',
      toState: RNR_ALLOTMENT_STATES.SANCTIONED,
      user: { id: 20, roles: [ROLE_NAMES.AREA_GENERAL_MANAGER] },
      justification: 'Attempting colony plot allotment to family suffering only land loss',
      meta: {
        isDisplaced: false, // Ineligible for housing plot!
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('PAF_NOT_DISPLACED')
  })

  it('rejects duplicate colony plot allotment to the same PAF family (DEC-36/BR-46)', async () => {
    const useCase = new AdvanceRnrAllotmentUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'RNR_ALLOTMENT',
        entity_id: 'ALLOT-002',
        flow_code: 'RNR_ALLOTMENT',
        state: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      },
    })

    const result = await useCase.execute({
      allotmentId: 'ALLOT-002',
      action: 'SANCTION',
      toState: RNR_ALLOTMENT_STATES.SANCTIONED,
      user: { id: 20, roles: [ROLE_NAMES.AREA_GENERAL_MANAGER] },
      justification: 'Attempting duplicate colony plot allotment to previously housed family',
      meta: {
        pafId: 'PAF-888',
        isDisplaced: true,
        alreadyAllotted: true, // Already allotted a plot!
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('FAMILY_ALREADY_ALLOTTED')
  })

  it('successfully sanctions colony plot allotment for displaced PAF family', async () => {
    const useCase = new AdvanceRnrAllotmentUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'RNR_ALLOTMENT',
        entity_id: 'ALLOT-003',
        flow_code: 'RNR_ALLOTMENT',
        state: RNR_ALLOTMENT_STATES.ALLOTMENT_ORDER_DRAFTED,
      },
    })

    const result = await useCase.execute({
      allotmentId: 'ALLOT-003',
      action: 'SANCTION',
      toState: RNR_ALLOTMENT_STATES.SANCTIONED,
      user: { id: 20, roles: [ROLE_NAMES.AREA_GENERAL_MANAGER] },
      justification: 'Sanctioning resettlement colony plot allotment order for displaced family',
      meta: {
        pafId: 'PAF-999',
        isDisplaced: true,
        alreadyAllotted: false,
        colonyCode: 'BAGH-01',
        plotNo: 'PL-101',
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(RNR_ALLOTMENT_STATES.SANCTIONED)
  })
})

describe('AdvanceClaimWorkflowUseCase (Module 3 Integration)', () => {
  let mockPrisma: ReturnType<typeof createMockPrisma>
  let mockEventBus: { publish: any }
  let engine: WorkflowSpineEngine

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    engine = new WorkflowSpineEngine({
      prisma: mockPrisma.client,
      flows: FLOWS as any,
      guards: GUARDS,
      eventBus: mockEventBus,
    })
  })

  it('rejects inherited claim without legal heir succession authorization', async () => {
    const useCase = new AdvanceClaimWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'FORM_I_CLAIM',
        entity_id: 'CLM-INH-001',
        flow_code: 'FORM_I_CLAIM',
        state: CLAIMS_STATES.TALLY_MATCHED,
      },
    })

    const result = await useCase.execute({
      claimId: 'CLM-INH-001',
      action: 'SCRUTINIZE_TITLE',
      toState: CLAIMS_STATES.TITLE_SCRUTINY_PENDING,
      user: { id: 8, roles: [ROLE_NAMES.AREA_LAND_OFFICER] },
      justification: 'Attempting title scrutiny on inherited claim lacking succession proof',
      meta: {
        ownership_source: 'INHERITED',
        heir_verified: false,
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('HEIR_VERIFICATION_REQUIRED')
  })

  it('fails loud with identity conflict if recorded owner is bound to different verified PAN (BR-31)', async () => {
    const useCase = new AdvanceClaimWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'FORM_I_CLAIM',
        entity_id: 'CLM-PAN-001',
        flow_code: 'FORM_I_CLAIM',
        state: CLAIMS_STATES.INQUIRY_COMPLETED,
      },
    })

    const result = await useCase.execute({
      claimId: 'CLM-PAN-001',
      action: 'APPROVE_COMPENSATION',
      toState: CLAIMS_STATES.APPROVED_FOR_COMPENSATION,
      user: { id: 20, roles: [ROLE_NAMES.AREA_GENERAL_MANAGER] },
      justification: 'Approving compensation award with conflicting claimant and owner PAN records',
      meta: {
        claimant_pan_hash: '1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff',
        recorded_owner_pan_hash: 'ffff222233334444555566667777888899990000aaaabbbbccccddddeeee1111',
      },
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('IDENTITY_CONFLICT')
  })

  it('successfully admits Form-I claim for compensation award when title scrutiny passes', async () => {
    const useCase = new AdvanceClaimWorkflowUseCase({ engine })
    await mockPrisma.client.process.create({
      data: {
        entity_type: 'FORM_I_CLAIM',
        entity_id: 'CLM-OK-001',
        flow_code: 'FORM_I_CLAIM',
        state: CLAIMS_STATES.INQUIRY_COMPLETED,
      },
    })

    const result = await useCase.execute({
      claimId: 'CLM-OK-001',
      action: 'APPROVE_COMPENSATION',
      toState: CLAIMS_STATES.APPROVED_FOR_COMPENSATION,
      user: { id: 20, roles: [ROLE_NAMES.AREA_GENERAL_MANAGER] },
      justification: 'Sanctioning Form-I claim for statutory award disbursement after successful hearing',
      meta: {
        ownership_source: 'PURCHASED',
        claimant_pan_hash: '1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff',
        recorded_owner_pan_hash: '1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff',
      },
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.toState).toBe(CLAIMS_STATES.APPROVED_FOR_COMPENSATION)
  })
})

