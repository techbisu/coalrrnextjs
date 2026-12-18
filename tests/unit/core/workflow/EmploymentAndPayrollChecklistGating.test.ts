import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { employmentFlow, EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { payrollFlow, PAYROLL_STATES } from '@/core/workflow/flows/payroll.flow'
import { employmentGuards } from '@/modules/employment/workflow/employment.guards'
import { payrollGuards } from '@/modules/payrolls/workflow/payroll.guards'
import { GUARDS } from '@/core/workflow/spine/guards'
import { GeneratedDocumentChecklistAdapter } from '@/core/checklist/services/GeneratedDocumentChecklistAdapter'
import { GetChecklistStatusUseCase, getStatutoryStagesForModule, resolveCurrentStatutoryStageOrder, mapRuleToStatutoryStage } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { documentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import { DocumentFingerprintService } from '@/modules/document-engine/domain/services/DocumentFingerprintService'
import type { FlowDefinition, GuardFn } from '@/core/workflow/spine/types'

vi.mock('@/core/document-requirement/DocumentSignatureRequirementResolver', () => ({
  documentSignatureRequirementResolver: {
    resolve: vi.fn(),
  },
}))

function createMockPrisma() {
  const processes = new Map<string, any>()
  const actions: any[] = []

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
        if (!p) throw new Error('Not found')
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
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(client)),
    $queryRaw: vi.fn(async () => []),
  }

  const mockTransactionManager: any = {
    runInTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(client)),
  }

  return { client, processes, actions, mockTransactionManager }
}

describe('Employment and Payroll Workflow Checklist & Signature Gating Suite (Phase 4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('1. Statutory Stage & Rule Mapping for EMPLOYMENT_APP and COMPENSATION_PAYROLL', () => {
    it('returns 3 statutory stages for EMPLOYMENT_APP: UNIT_VERIFICATION, AREA_VERIFICATION, HQ_SCREENING', () => {
      const stages = getStatutoryStagesForModule(MODULE_CODES.EMPLOYMENT_APP)
      expect(stages).toHaveLength(3)
      expect(stages[0].code).toBe('UNIT_VERIFICATION')
      expect(stages[1].code).toBe('AREA_VERIFICATION')
      expect(stages[2].code).toBe('HQ_SCREENING')
    })

    it('returns 3 statutory stages for COMPENSATION_PAYROLL: UNIT_STAGE, AREA_STAGE, HQ_DISBURSEMENT', () => {
      const stages = getStatutoryStagesForModule(MODULE_CODES.COMPENSATION_PAYROLL)
      expect(stages).toHaveLength(3)
      expect(stages[0].code).toBe('UNIT_STAGE')
      expect(stages[1].code).toBe('AREA_STAGE')
      expect(stages[2].code).toBe('HQ_DISBURSEMENT')
    })

    it('resolves stage order for EMPLOYMENT_APP states correctly', () => {
      const stages = getStatutoryStagesForModule(MODULE_CODES.EMPLOYMENT_APP)
      
      const unitStage = resolveCurrentStatutoryStageOrder(stages, 'NomineePooled')
      expect(unitStage.currentStage.code).toBe('UNIT_VERIFICATION')
      expect(unitStage.currentOrder).toBe(1)

      const areaStage = resolveCurrentStatutoryStageOrder(stages, 'ScrutinyPassed')
      expect(areaStage.currentStage.code).toBe('AREA_VERIFICATION')
      expect(areaStage.currentOrder).toBe(2)

      const hqStage = resolveCurrentStatutoryStageOrder(stages, 'DirectorPersonnelSanctioned')
      expect(hqStage.currentStage.code).toBe('HQ_SCREENING')
      expect(hqStage.currentOrder).toBe(3)
    })

    it('resolves stage order for COMPENSATION_PAYROLL states correctly', () => {
      const stages = getStatutoryStagesForModule(MODULE_CODES.COMPENSATION_PAYROLL)

      const unitStage = resolveCurrentStatutoryStageOrder(stages, 'Drafting')
      expect(unitStage.currentStage.code).toBe('UNIT_STAGE')
      expect(unitStage.currentOrder).toBe(1)

      const areaStage = resolveCurrentStatutoryStageOrder(stages, 'AreaVetting')
      expect(areaStage.currentStage.code).toBe('AREA_STAGE')
      expect(areaStage.currentOrder).toBe(2)

      const hqStage = resolveCurrentStatutoryStageOrder(stages, 'CmdSanction')
      expect(hqStage.currentStage.code).toBe('HQ_DISBURSEMENT')
      expect(hqStage.currentOrder).toBe(3)
    })

    it('maps statutory rules to stages based on input_schema.stage_code or form code', () => {
      const empStages = getStatutoryStagesForModule(MODULE_CODES.EMPLOYMENT_APP)
      expect(mapRuleToStatutoryStage({ chk_code: 'FORM_V', input_schema: { stage_code: 'UNIT_VERIFICATION' } }, empStages).code).toBe('UNIT_VERIFICATION')
      expect(mapRuleToStatutoryStage({ chk_code: 'FORM_VI', input_schema: { stage_code: 'UNIT_VERIFICATION' } }, empStages).code).toBe('UNIT_VERIFICATION')
      expect(mapRuleToStatutoryStage({ chk_code: 'FORM_B', input_schema: { stage_code: 'UNIT_VERIFICATION' } }, empStages).code).toBe('UNIT_VERIFICATION')
      expect(mapRuleToStatutoryStage({ chk_code: 'FORM_C', input_schema: { stage_code: 'AREA_VERIFICATION' } }, empStages).code).toBe('AREA_VERIFICATION')
      expect(mapRuleToStatutoryStage({ chk_code: 'FORM_VIII', input_schema: { stage_code: 'AREA_VERIFICATION' } }, empStages).code).toBe('AREA_VERIFICATION')

      const payrollStages = getStatutoryStagesForModule(MODULE_CODES.COMPENSATION_PAYROLL)
      expect(mapRuleToStatutoryStage({ chk_code: 'FORM_XI' }, payrollStages).code).toBe('UNIT_STAGE')
      expect(mapRuleToStatutoryStage({ chk_code: 'FORM_XII' }, payrollStages).code).toBe('AREA_STAGE')
      expect(mapRuleToStatutoryStage({ chk_code: 'FORM_D' }, payrollStages).code).toBe('HQ_DISBURSEMENT')
    })
  })

  describe('2. GeneratedDocumentChecklistAdapter Document & Signature Evaluation', () => {
    let mockDocRepo: any
    let mockChecklistRepo: any
    let mockSealService: any
    let adapter: GeneratedDocumentChecklistAdapter

    const formVRule = {
      chk_id: 'chk_form_v',
      chk_code: 'FORM_V',
      title: 'Form-V Nominee Application',
      is_mandatory: true,
      input_schema: {
        template_code: 'FORM_V',
        completion_steps: [
          { type: 'GENERATE', permission: 'form_v.generate' },
          { type: 'SIGN' },
        ],
      },
    }

    beforeEach(() => {
      mockDocRepo = {
        findLatestByTemplateAndApplication: vi.fn(),
      }
      mockChecklistRepo = {
        findSubmission: vi.fn().mockResolvedValue(null),
        upsertSubmission: vi.fn(),
      }
      mockSealService = {
        assertMutationAllowed: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false }),
      }
      adapter = new GeneratedDocumentChecklistAdapter(mockDocRepo, mockChecklistRepo, mockSealService)
    })

    it('returns status pending when document has not been generated', async () => {
      mockDocRepo.findLatestByTemplateAndApplication.mockResolvedValueOnce(null)

      const res = await adapter.resolveStatus(
        formVRule,
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        'app-123',
        null,
        ['form_v.generate'],
        'NomineePooled'
      )

      expect(res.status).toBe('pending')
      expect(res.generatedDocInfo.status).toBe('PENDING')
      const genStep = res.generatedDocInfo.stepDetails?.find((s) => s.type === 'GENERATE')
      expect(genStep?.status).toBe('PENDING')
    })

    it('returns status in_progress when document is generated but required signatures are missing', async () => {
      vi.mocked(documentSignatureRequirementResolver.resolve).mockResolvedValueOnce({
        allCurrentStageSatisfied: false,
        hasSignatureRules: true,
        completedCount: 0,
        totalRequired: 2,
        fullyCompleted: false,
        nextPendingRule: { sig_permission: 'form_v.sign.land_clerk', display_order: 1, is_required: true, workflow_state: null },
      } as any)

      mockDocRepo.findLatestByTemplateAndApplication.mockResolvedValueOnce({
        document_instance_id: 'doc-inst-1',
        template_code: 'FORM_V',
        application_id: 'app-123',
        generated_docx_path: '/storage/form_v.docx',
        pdf_file_id: 'pdf-file-1',
        pdf_status: 'READY',
        signature_data_json: [], // No signatures applied
        resolver_signatures_json: [
          { sig_permission: 'form_v.sign.land_clerk', is_required: true, display_order: 1 },
          { sig_permission: 'form_v.sign.colliery_manager', is_required: true, display_order: 2 },
        ],
      })

      const res = await adapter.resolveStatus(
        formVRule,
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        'app-123',
        null,
        ['form_v.generate'],
        'NomineePooled'
      )

      expect(res.status).toBe('in_progress')
      const signStep = res.generatedDocInfo.stepDetails?.find((s) => s.type === 'SIGN')
      expect(signStep?.status).toBe('PENDING')
    })

    it('returns status complete when document is generated and all required signatures are satisfied', async () => {
      vi.mocked(documentSignatureRequirementResolver.resolve).mockResolvedValueOnce({
        allCurrentStageSatisfied: true,
        hasSignatureRules: true,
        completedCount: 2,
        totalRequired: 2,
        fullyCompleted: true,
        nextPendingRule: null,
      } as any)

      const sigData = [
        { sig_permission: 'form_v.sign.land_clerk', signed_at: new Date().toISOString() },
        { sig_permission: 'form_v.sign.colliery_manager', signed_at: new Date().toISOString() },
      ]
      const instComplete = {
        document_instance_id: 'doc-inst-1',
        template_code: 'FORM_V',
        application_id: 'app-123',
        generated_docx_path: '/storage/form_v.docx',
        pdf_file_id: 'pdf-file-1',
        pdf_status: 'READY',
        status: 'COMPLETED',
        signature_data_json: sigData,
        resolver_signatures_json: [
          { sig_permission: 'form_v.sign.land_clerk', is_required: true, display_order: 1 },
          { sig_permission: 'form_v.sign.colliery_manager', is_required: true, display_order: 2 },
        ],
        pdf_fingerprint: '',
      }
      instComplete.pdf_fingerprint = DocumentFingerprintService.computeFingerprint({
        templateCode: 'FORM_V',
        templateVerHash: '',
        formData: undefined,
        signatureData: sigData,
        reviewData: undefined,
        status: 'COMPLETED',
        resolverPayloadHash: DocumentFingerprintService.computeResolverPayloadHash({}),
      })

      mockDocRepo.findLatestByTemplateAndApplication.mockResolvedValueOnce(instComplete)

      const res = await adapter.resolveStatus(
        formVRule,
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        'app-123',
        null,
        ['form_v.generate'],
        'NomineePooled'
      )

      expect(res.status).toBe('complete')
      const genStep = res.generatedDocInfo.stepDetails?.find((s) => s.type === 'GENERATE')
      expect(genStep?.status).toBe('COMPLETED')
      const signStep = res.generatedDocInfo.stepDetails?.find((s) => s.type === 'SIGN')
      expect(signStep?.status).toBe('COMPLETED')
    })
  })

  describe('3. Employment Application Workflow Transitions with Checklist Gating', () => {
    let mockPrisma: ReturnType<typeof createMockPrisma>
    let engine: WorkflowSpineEngine

    beforeEach(() => {
      mockPrisma = createMockPrisma()
    })

    it('BLOCKS transition from NomineePooled to OneJobPerPanCleared when required forms (Form-V, Form-VI, Form-B) are missing', async () => {
      const mockChecklistGuard: GuardFn = vi.fn().mockResolvedValue({
        passed: false,
        reason: 'Unsatisfied mandatory checklist items: 3 item(s) pending approval (Form-V: Statutory Nominee Employment Application, Form-VI: Relationship Declaration & Witnesses, Form-B: Certificate of Possession of Land by Unit)',
      })

      engine = new WorkflowSpineEngine({
        transactionManager: mockPrisma.mockTransactionManager,
        flows: { EMPLOYMENT_APP: employmentFlow },
        guards: {
          ...GUARDS,
          ...employmentGuards,
          checklistComplete: mockChecklistGuard,
        },
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const proc = await engine.createProcess(
        {
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId: 'app-001',
          flowCode: 'EMPLOYMENT_APP',
          initialState: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
        },
        mockPrisma.client
      )
      expect(proc.isSuccess).toBe(true)

      const res = await engine.route({
        processId: proc.value!.id,
        action: 'FORWARD',
        toState: EMPLOYMENT_STATES.AREA_VERIFICATION,
        actorId: 101,
        actorRoles: ['CollieryManager'],
        justification: 'Attempting Area forwarding without required statutory Form-V/VI/B documents',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('GUARD_BLOCKED')
      expect(res.error).toContain('checklistComplete')
      expect(res.error).toContain('Form-V: Statutory Nominee Employment Application')
    })

    it('BLOCKS transition when forms are generated but officer signatures are missing', async () => {
      const mockChecklistGuard: GuardFn = vi.fn().mockResolvedValue({
        passed: false,
        reason: 'Unsatisfied mandatory checklist items: 1 item(s) pending approval (Form-V: Statutory Nominee Employment Application - pending Land Clerk and Colliery Manager signatures)',
      })

      engine = new WorkflowSpineEngine({
        transactionManager: mockPrisma.mockTransactionManager,
        flows: { EMPLOYMENT_APP: employmentFlow },
        guards: {
          ...GUARDS,
          ...employmentGuards,
          checklistComplete: mockChecklistGuard,
        },
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const proc = await engine.createProcess(
        {
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId: 'app-002',
          flowCode: 'EMPLOYMENT_APP',
          initialState: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
        },
        mockPrisma.client
      )

      const res = await engine.route({
        processId: proc.value!.id,
        action: 'FORWARD',
        toState: EMPLOYMENT_STATES.AREA_VERIFICATION,
        actorId: 101,
        actorRoles: ['CollieryManager'],
        justification: 'Attempting Area forwarding with unsigned Form-V application',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('GUARD_BLOCKED')
      expect(res.error).toContain('pending Land Clerk and Colliery Manager signatures')
    })

    it('ALLOWS transition from UnitVerification to AreaVerification when all required forms and signatures are satisfied', async () => {
      const mockChecklistGuard: GuardFn = vi.fn().mockResolvedValue({
        passed: true,
      })

      engine = new WorkflowSpineEngine({
        transactionManager: mockPrisma.mockTransactionManager,
        flows: { EMPLOYMENT_APP: employmentFlow },
        guards: {
          ...GUARDS,
          ...employmentGuards,
          checklistComplete: mockChecklistGuard,
        },
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const proc = await engine.createProcess(
        {
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId: 'app-003',
          flowCode: 'EMPLOYMENT_APP',
          initialState: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
        },
        mockPrisma.client
      )

      const res = await engine.route({
        processId: proc.value!.id,
        action: 'FORWARD',
        toState: EMPLOYMENT_STATES.AREA_VERIFICATION,
        actorId: 101,
        actorRoles: ['CollieryManager'],
        justification: 'Form-V, Form-VI, and Form-B fully generated and signed by unit officials',
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value!.toState).toBe(EMPLOYMENT_STATES.AREA_VERIFICATION)
      const updatedProc = await mockPrisma.client.process.findUnique({ where: { id: proc.value!.id } })
      expect(updatedProc!.state).toBe(EMPLOYMENT_STATES.AREA_VERIFICATION)
    })

    it('BLOCKS transition from AreaVerification to HqScreening when Form-C or Form-VIII is missing', async () => {
      const mockChecklistGuard: GuardFn = vi.fn().mockResolvedValue({
        passed: false,
        reason: 'Unsatisfied mandatory checklist items: 2 item(s) pending approval (Form-C: Certificate of Relationship Verification, Form-VIII: Land Utilisation Certificate)',
      })

      engine = new WorkflowSpineEngine({
        transactionManager: mockPrisma.mockTransactionManager,
        flows: { EMPLOYMENT_APP: employmentFlow },
        guards: {
          ...GUARDS,
          ...employmentGuards,
          checklistComplete: mockChecklistGuard,
        },
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const proc = await engine.createProcess(
        {
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId: 'app-004',
          flowCode: 'EMPLOYMENT_APP',
          initialState: EMPLOYMENT_STATES.AREA_VERIFICATION,
        },
        mockPrisma.client
      )

      const res = await engine.route({
        processId: proc.value!.id,
        action: 'FORWARD',
        toState: EMPLOYMENT_STATES.HQ_SCREENING,
        actorId: 102,
        actorRoles: ['AreaLandOfficer'],
        justification: 'Attempting to forward to HQ screening without Form-C/Form-VIII clearance',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('GUARD_BLOCKED')
      expect(res.error).toContain('Form-C')
    })

    it('BLOCKS transition from HqScreening to WebsitePublication when Attestation Form is missing', async () => {
      const mockChecklistGuard: GuardFn = vi.fn().mockResolvedValue({
        passed: false,
        reason: 'Unsatisfied mandatory checklist items: 1 item(s) pending approval (Statutory Attestation & Verification Form)',
      })

      engine = new WorkflowSpineEngine({
        transactionManager: mockPrisma.mockTransactionManager,
        flows: { EMPLOYMENT_APP: employmentFlow },
        guards: {
          ...GUARDS,
          ...employmentGuards,
          checklistComplete: mockChecklistGuard,
        },
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const proc = await engine.createProcess(
        {
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId: 'app-005',
          flowCode: 'EMPLOYMENT_APP',
          initialState: EMPLOYMENT_STATES.HQ_SCREENING,
        },
        mockPrisma.client
      )

      const res = await engine.route({
        processId: proc.value!.id,
        action: 'FORWARD',
        toState: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        actorId: 103,
        actorRoles: ['HQPersonnelOfficer'],
        justification: 'Attempting Website publication without signed statutory attestation form',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('GUARD_BLOCKED')
      expect(res.error).toContain('Statutory Attestation & Verification Form')
    })
  })

  describe('4. Compensation Payroll Workflow Transitions with Checklist Gating', () => {
    let mockPrisma: ReturnType<typeof createMockPrisma>
    let engine: WorkflowSpineEngine

    beforeEach(() => {
      mockPrisma = createMockPrisma()
    })

    it('BLOCKS transition from Drafting to UnitSubmitted when Form-XI is missing', async () => {
      const mockChecklistGuard: GuardFn = vi.fn().mockResolvedValue({
        passed: false,
        reason: 'Unsatisfied mandatory checklist items: 1 item(s) pending approval (Form-XI: Preliminary Land Compensation Award Statement)',
      })

      engine = new WorkflowSpineEngine({
        transactionManager: mockPrisma.mockTransactionManager,
        flows: { COMPENSATION_PAYROLL: payrollFlow },
        guards: {
          ...GUARDS,
          ...payrollGuards,
          checklistComplete: mockChecklistGuard,
          antiDuplicationSigned: vi.fn().mockResolvedValue({ passed: true }),
        },
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const proc = await engine.createProcess(
        {
          entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          entityId: 'pay-001',
          flowCode: 'COMPENSATION_PAYROLL',
          initialState: PAYROLL_STATES.DRAFTING,
        },
        mockPrisma.client
      )

      const res = await engine.route({
        processId: proc.value!.id,
        action: 'FORWARD',
        toState: PAYROLL_STATES.UNIT_SUBMITTED,
        actorId: 201,
        actorRoles: ['Surveyor'],
        justification: 'Submitting draft payroll without Form-XI preliminary award statement',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('GUARD_BLOCKED')
      expect(res.error).toContain('Form-XI')
    })

    it('ALLOWS transition from Drafting to UnitSubmitted when Form-XI and anti-duplication are satisfied', async () => {
      const mockChecklistGuard: GuardFn = vi.fn().mockResolvedValue({
        passed: true,
      })

      engine = new WorkflowSpineEngine({
        transactionManager: mockPrisma.mockTransactionManager,
        flows: { COMPENSATION_PAYROLL: payrollFlow },
        guards: {
          ...GUARDS,
          ...payrollGuards,
          checklistComplete: mockChecklistGuard,
          antiDuplicationSigned: vi.fn().mockResolvedValue({ passed: true }),
        },
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const proc = await engine.createProcess(
        {
          entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          entityId: 'pay-002',
          flowCode: 'COMPENSATION_PAYROLL',
          initialState: PAYROLL_STATES.DRAFTING,
        },
        mockPrisma.client
      )

      const res = await engine.route({
        processId: proc.value!.id,
        action: 'FORWARD',
        toState: PAYROLL_STATES.UNIT_SUBMITTED,
        actorId: 201,
        actorRoles: ['Surveyor'],
        justification: 'Preliminary award Form-XI generated and anti-duplication ceremony signed',
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value!.toState).toBe(PAYROLL_STATES.UNIT_SUBMITTED)
      const updatedProc = await mockPrisma.client.process.findUnique({ where: { id: proc.value!.id } })
      expect(updatedProc!.state).toBe(PAYROLL_STATES.UNIT_SUBMITTED)
    })

    it('BLOCKS transition from HqVetting to DirectorConsent when Form-XII (Public Notice) is missing or unsigned', async () => {
      const mockChecklistGuard: GuardFn = vi.fn().mockResolvedValue({
        passed: false,
        reason: 'Unsatisfied mandatory checklist items: 1 item(s) pending approval (Form-XII: Public Notice of Award)',
      })

      engine = new WorkflowSpineEngine({
        transactionManager: mockPrisma.mockTransactionManager,
        flows: { COMPENSATION_PAYROLL: payrollFlow },
        guards: {
          ...GUARDS,
          ...payrollGuards,
          checklistComplete: mockChecklistGuard,
          antiDuplicationSigned: vi.fn().mockResolvedValue({ passed: true }),
        },
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const proc = await engine.createProcess(
        {
          entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          entityId: 'pay-003',
          flowCode: 'COMPENSATION_PAYROLL',
          initialState: PAYROLL_STATES.HQ_VETTING,
        },
        mockPrisma.client
      )

      const res = await engine.route({
        processId: proc.value!.id,
        action: 'FORWARD',
        toState: PAYROLL_STATES.DIRECTOR_CONSENT,
        actorId: 202,
        actorRoles: ['GeneralManager'],
        justification: 'Attempting to forward to Director Consent without Form-XII public notice',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('GUARD_BLOCKED')
      expect(res.error).toContain('Form-XII: Public Notice of Award')
    })

    it('BLOCKS transition from CmdSanction to AwardPublished when Form-D (Disbursement Ledger) is missing or unsigned', async () => {
      const mockChecklistGuard: GuardFn = vi.fn().mockResolvedValue({
        passed: false,
        reason: 'Unsatisfied mandatory checklist items: 1 item(s) pending approval (Form-D: Compensation Disbursement Register)',
      })

      engine = new WorkflowSpineEngine({
        transactionManager: mockPrisma.mockTransactionManager,
        flows: { COMPENSATION_PAYROLL: payrollFlow },
        guards: {
          ...GUARDS,
          ...payrollGuards,
          checklistComplete: mockChecklistGuard,
          milestoneRecorded: vi.fn().mockResolvedValue({ passed: true }),
        },
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const proc = await engine.createProcess(
        {
          entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          entityId: 'pay-004',
          flowCode: 'COMPENSATION_PAYROLL',
          initialState: PAYROLL_STATES.CMD_SANCTION,
        },
        mockPrisma.client
      )

      const res = await engine.route({
        processId: proc.value!.id,
        action: 'FORWARD',
        toState: PAYROLL_STATES.AWARD_PUBLISHED,
        actorId: 203,
        actorRoles: ['CMD'],
        justification: 'Publishing award without signed Form-D statutory disbursement register',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('GUARD_BLOCKED')
      expect(res.error).toContain('Form-D: Compensation Disbursement Register')
    })

    it('ALLOWS transition from CmdSanction to AwardPublished when Form-D and CMD sanction are completed', async () => {
      const mockChecklistGuard: GuardFn = vi.fn().mockResolvedValue({
        passed: true,
      })

      engine = new WorkflowSpineEngine({
        transactionManager: mockPrisma.mockTransactionManager,
        flows: { COMPENSATION_PAYROLL: payrollFlow },
        guards: {
          ...GUARDS,
          ...payrollGuards,
          checklistComplete: mockChecklistGuard,
          antiDuplicationSigned: vi.fn().mockResolvedValue({ passed: true }),
          milestoneRecorded: vi.fn().mockResolvedValue({ passed: true }),
        },
        eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
      })

      const proc = await engine.createProcess(
        {
          entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          entityId: 'pay-005',
          flowCode: 'COMPENSATION_PAYROLL',
          initialState: PAYROLL_STATES.CMD_SANCTION,
        },
        mockPrisma.client
      )

      const res = await engine.route({
        processId: proc.value!.id,
        action: 'FORWARD',
        toState: PAYROLL_STATES.AWARD_PUBLISHED,
        actorId: 203,
        actorRoles: ['SUPER_ADMINISTRATOR'],
        justification: 'Award formally sanctioned by CMD and Form-D permanent ledger initialized',
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value!.toState).toBe(PAYROLL_STATES.AWARD_PUBLISHED)
      const updatedProc = await mockPrisma.client.process.findUnique({ where: { id: proc.value!.id } })
      expect(updatedProc!.state).toBe(PAYROLL_STATES.AWARD_PUBLISHED)
    })
  })
})
