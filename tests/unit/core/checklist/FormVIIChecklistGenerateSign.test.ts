import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { GeneratedDocumentChecklistAdapter } from '@/core/checklist/services/GeneratedDocumentChecklistAdapter'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { ACQ_LAND_SCHEDULE, MODULE_CODES } from '@/core/config/module-codes.config'
import { documentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'

describe('Form-VII Checklist Generate & Sign Option (Module 2 Land Acquisition)', () => {
  let mockRepo: IChecklistRepository
  let mockRegistry: ChecklistContextRegistry
  let mockDocRepo: any
  let docAdapter: GeneratedDocumentChecklistAdapter
  let useCase: GetChecklistStatusUseCase

  beforeEach(() => {
    mockRepo = {
      findRulesByModule: vi.fn(),
      findSubmissions: vi.fn().mockResolvedValue([]),
      findSubmission: vi.fn().mockResolvedValue(null),
      upsertSubmission: vi.fn().mockResolvedValue({}),
    }

    mockRegistry = new ChecklistContextRegistry()

    mockDocRepo = {
      findById: vi.fn(),
      findDraft: vi.fn(),
      findLatestByTemplateAndApplication: vi.fn().mockResolvedValue(null),
      findManyByApplicationId: vi.fn().mockResolvedValue([]),
      findManyByTemplateCode: vi.fn().mockResolvedValue([]),
      findByFileId: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      addAuditLog: vi.fn(),
      claimForGeneration: vi.fn(),
      rollbackGenerationClaim: vi.fn(),
      claimPdfGeneration: vi.fn(),
      setPdfStatus: vi.fn(),
      recordReview: vi.fn(),
      voidInstance: vi.fn(),
      deleteDraft: vi.fn(),
    }

    vi.spyOn(documentSignatureRequirementResolver, 'resolve').mockImplementation(
      async (_tmpl, sigs, _stage, fallbackRules) => {
        const rules = fallbackRules || []
        const appliedSigs = Array.isArray(sigs) ? sigs : []
        const isSatisfied = rules.length > 0 && appliedSigs.length >= rules.length
        return {
          hasSignatureRules: rules.length > 0,
          allRules: rules,
          currentStageRequiredRules: rules,
          completedCount: appliedSigs.length,
          totalRequired: rules.length,
          allCurrentStageSatisfied: isSatisfied,
          fullyCompleted: isSatisfied,
          nextPendingRule: rules[0] || null,
          appliedSignatures: appliedSigs.map((s: any) => ({ permission: s.sig_permission, applied: true })),
          currentUserCanSign: () => true,
        }
      }
    )

    docAdapter = new GeneratedDocumentChecklistAdapter(mockDocRepo, mockRepo)
    useCase = new GetChecklistStatusUseCase(mockRepo, mockRegistry, docAdapter)
  })

  it('normalizes legacy RECONCILIATION_CERT_FORM_VII into generated_document with FORM_VII template and completion_steps', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1,
        current_stage_cd: 'Drafting',
        is_cross_colliery: true,
        adjacent_mine_cds: ['COLLIERY_B'],
      }),
    })

    const ruleUuid = '2219b249-0074-413c-b83a-ac534b775ed2'
    const legacyRule = {
      id: ruleUuid,
      chk_id: ruleUuid,
      chk_code: 'RECONCILIATION_CERT_FORM_VII',
      title: 'Reconciliation Certificate (Form VII)',
      requirement_type: 'DOCUMENT_UPLOAD',
      input_schema: {
        control_type: 'DOCUMENT_UPLOAD',
        form_fields: [{ name: 'form_vii_ref_no', type: 'text', required: true }],
      },
      is_mandatory: true,
      display_order: 40,
    }

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue([legacyRule] as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_m2_101',
      userPermissions: ['form_vii.generate', 'form_vii.sign.purchasing_land_clerk'],
    })

    expect(result.isSuccess).toBe(true)
    const items = result.value.items
    expect(items.length).toBeGreaterThan(0)

    const formVIIItem = items.find((i: any) => i.chkCode === 'RECONCILIATION_CERT_FORM_VII' || i.templateCode === 'FORM_VII')
    expect(formVIIItem).toBeDefined()
    expect(formVIIItem.type).toBe('generated_document')
    expect(formVIIItem.templateCode).toBe('FORM_VII')
    expect(formVIIItem.title).toContain('Reconciliation Certificate (Form VII)')
    expect(formVIIItem.inputSchema.template_code).toBe('FORM_VII')
    expect(formVIIItem.inputSchema.completion_rule).toBe('DOCUMENT_GENERATED_AND_SIGNED')

    // Verify completion_steps contain GENERATE and SIGN
    expect(formVIIItem.inputSchema.completion_steps).toEqual([
      { type: 'GENERATE', permission: 'form_vii.generate', label: 'Generate Form-VII' },
      { type: 'SIGN', label: 'Sign Form-VII' },
    ])

    // Verify generatedDocInfo is attached
    expect(formVIIItem.generatedDocInfo).toBeDefined()
    expect(formVIIItem.generatedDocInfo.templateCode).toBe('FORM_VII')
    expect(formVIIItem.generatedDocInfo.stepDetails).toBeDefined()

    // Step 0 is GENERATE
    expect(formVIIItem.generatedDocInfo.stepDetails[0].type).toBe('GENERATE')
    expect(formVIIItem.generatedDocInfo.stepDetails[1].type).toBe('SIGN')

    // User has permission, so nextAction canCurrentUserAct is true
    expect(formVIIItem.generatedDocInfo.nextAction).toBeDefined()
    expect(formVIIItem.generatedDocInfo.nextAction.canCurrentUserAct).toBe(true)
    expect(formVIIItem.generatedDocInfo.nextAction.type).toBe('GENERATE')
  })

  it('provides Generate Form-VII and Sign steps for canonical FORM_VII rule with adjacent colliery', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1,
        acq_mode: 1,
        current_stage_cd: 'Drafting',
        is_cross_colliery: true,
        adjacent_mine_cds: ['COLLIERY_SOUTH', 'COLLIERY_NORTH'],
      }),
    })

    const ruleUuid = '15e835c8-4f78-4664-9f7d-8c8127389264'
    const canonicalRule = {
      id: ruleUuid,
      chk_id: ruleUuid,
      chk_code: 'FORM_VII',
      title: 'Form-VII — Cross-Colliery Reconciliation',
      requirement_type: 'generated_document',
      input_schema: {
        template_code: 'FORM_VII',
        document_code: 'FORM_VII',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        context_source: 'adjacent_mine_cds',
        target_type: 'MULTI_TARGET',
      },
      show_if: {
        and: [
          { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
          { op: 'eq', field: 'is_cross_colliery', value: true },
        ],
      },
      is_mandatory: true,
      display_order: 140,
    }

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue([canonicalRule] as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_m2_102',
      userPermissions: ['*'],
    })

    expect(result.isSuccess).toBe(true)
    const items = result.value.items

    // Should produce 2 multi-target items for SOUTH and NORTH
    expect(items).toHaveLength(2)
    for (const item of items) {
      expect(item.type).toBe('generated_document')
      expect(item.templateCode).toBe('FORM_VII')
      expect(item.title).toContain('Form-VII')
      expect(item.generatedDocInfo).toBeDefined()
      expect(item.generatedDocInfo.stepDetails).toHaveLength(2)
      expect(item.generatedDocInfo.nextAction.canCurrentUserAct).toBe(true)
    }
  })

  it('provides Generate & Sign options for universal RECONCILIATION_CERT_FORM_VII on standard proposals without cross-colliery', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1,
        acq_mode: 1,
        current_stage_cd: 'Drafting',
        is_cross_colliery: false,
        adjacent_mine_cds: [],
      }),
    })

    const ruleUuid = '2219b249-0074-413c-b83a-ac534b775ed2'
    const standardRule = {
      id: ruleUuid,
      chk_id: ruleUuid,
      chk_code: 'RECONCILIATION_CERT_FORM_VII',
      title: 'Reconciliation Certificate (Form VII)',
      requirement_type: 'generated_document',
      input_schema: {
        template_code: 'FORM_VII',
        document_code: 'FORM_VII',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        completion_steps: [
          { type: 'GENERATE', permission: 'form_vii.generate', label: 'Generate Form-VII' },
          { type: 'SIGN', label: 'Sign Form-VII' },
        ],
      },
      show_if: { op: 'in', field: 'acq_mode', value: [1, 2, 6] },
      is_mandatory: true,
      display_order: 140,
    }

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue([standardRule] as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_m2_standard_01',
      userPermissions: ['form_vii.sign.purchasing_land_clerk'],
    })

    expect(result.isSuccess).toBe(true)
    const items = result.value.items
    expect(items).toHaveLength(1)

    const item = items[0]
    expect(item.chkCode).toBe('RECONCILIATION_CERT_FORM_VII')
    expect(item.type).toBe('generated_document')
    expect(item.templateCode).toBe('FORM_VII')
    expect(item.generatedDocInfo).toBeDefined()
    expect(item.generatedDocInfo.stepDetails).toHaveLength(2)
    expect(item.generatedDocInfo.stepDetails[0].type).toBe('GENERATE')
    expect(item.generatedDocInfo.stepDetails[1].type).toBe('SIGN')
    // Land clerk has signature permission on template, so canCurrentUserAct for GENERATE is true
    expect(item.generatedDocInfo.nextAction.canCurrentUserAct).toBe(true)
  })

  it('omits obsolete INVOLVEMENT_EMPLOYMENT_COUNT in Module 2 (LAND_SCHEDULE) because employment KPI is already displayed', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1,
        acq_mode: 1,
        current_stage_cd: 'Drafting',
        employment_proposed_count: 5,
      }),
    })

    const obsoleteRule = {
      id: 'f9a060bd-1661-4366-9234-b7ab98ef84ba',
      chk_id: 'f9a060bd-1661-4366-9234-b7ab98ef84ba',
      chk_code: 'INVOLVEMENT_EMPLOYMENT_COUNT',
      title: 'Involvement of Employment Details',
      description: 'Involvement of employment, if any (Specify Number of employment)',
      requirement_type: 'DATA_FORM',
      input_schema: {
        control_type: 'DATA_FORM',
        form_fields: [{ name: 'employment_count', type: 'number', label: 'Number of Employments', required: true }],
      },
      is_mandatory: true,
      display_order: 110,
    }

    const validRule = {
      id: 'rule_valid_01',
      chk_id: 'rule_valid_01',
      chk_code: 'VALID_M2_RULE',
      title: 'Valid M2 Statutory Rule',
      requirement_type: 'DOCUMENT_UPLOAD',
      is_mandatory: true,
      display_order: 120,
    }

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue([obsoleteRule, validRule] as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_m2_emp_test',
      userPermissions: ['*'],
    })

    expect(result.isSuccess).toBe(true)
    const items = result.value.items

    // Obsolete employment count rule must NOT be in the checklist items
    const empRule = items.find((i: any) => i.chkCode === 'INVOLVEMENT_EMPLOYMENT_COUNT')
    expect(empRule).toBeUndefined()

    // Valid rule should remain
    const validItem = items.find((i: any) => i.chkCode === 'VALID_M2_RULE')
    expect(validItem).toBeDefined()
  })

  it('scopes adjacent_mine_cds / MULTI_TARGET Form-VII expansion strictly to LAND_SCHEDULE so M9 EMPLOYMENT_APP FORM_VII stays a single employment rule', async () => {
    mockRegistry.register(MODULE_CODES.EMPLOYMENT_APP, {
      resolve: vi.fn().mockResolvedValue({
        current_state: 'UNIT_VERIFICATION',
        currentStateCode: 'UNIT_VERIFICATION',
        adjacent_mine_cds: ['COLLIERY_SOUTH', 'COLLIERY_NORTH'],
        cross_colliery_cds: ['COLLIERY_SOUTH', 'COLLIERY_NORTH'],
      }),
    })

    const m9FormVIIRule = {
      id: '3319b249-0074-413c-b83a-ac534b775ed9',
      chk_id: '3319b249-0074-413c-b83a-ac534b775ed9',
      chk_code: 'FORM_VII',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      title: 'Form-VII: Joint Reconciliation Certificate (Anti-Duplication)',
      requirement_type: 'generated_document',
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_VII',
        document_code: 'FORM_VII',
        stage_code: 'UNIT_VERIFICATION',
        completion_rule: 'DOCUMENT_GENERATED_AND_SIGNED',
        completion_steps: [
          { type: 'GENERATE', permission: 'employment.edit' },
          { type: 'SIGN' },
        ],
      },
      show_if: null,
      is_mandatory: true,
      display_order: 36,
    }

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue([m9FormVIIRule] as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.EMPLOYMENT_APP,
      checkableType: 'employment_application',
      checkableId: 'emp_app_form_vii_01',
      userPermissions: ['employment.edit'],
    })

    expect(result.isSuccess).toBe(true)
    const items = result.value.items
    // Must NOT expand into 2 adjacent-mine items and must NOT inject M2 adjacent_mine_cds / MULTI_TARGET
    expect(items).toHaveLength(1)
    expect(items[0].chkCode).toBe('FORM_VII')
    expect(items[0].stageCode).toBe('UNIT_VERIFICATION')
    expect(items[0].contextId).toBeUndefined()
    expect(items[0].inputSchema.context_source).toBeUndefined()
    expect(items[0].inputSchema.target_type).toBeUndefined()
    expect(items[0].inputSchema.completion_steps).toEqual([
      { type: 'GENERATE', permission: 'employment.edit' },
      { type: 'SIGN' },
    ])
  })
})
