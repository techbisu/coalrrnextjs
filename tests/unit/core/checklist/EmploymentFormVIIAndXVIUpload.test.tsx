import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { isGeneratedDocumentChecklistItem } from '@/core/checklist/utils/checklist-item-type'
import {
  GetChecklistStatusUseCase,
  getStatutoryStagesForModule,
  mapRuleToStatutoryStage,
} from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { GeneratedDocumentChecklistAdapter } from '@/core/checklist/services/GeneratedDocumentChecklistAdapter'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { StageSectionCard } from '@/core/checklist/components/StageSectionCard'
import { OperationalChecklistSection } from '@/core/checklist/components/sections/OperationalChecklistSection'
import {
  ACQ_LAND_SCHEDULE,
  CHECKABLE_ENTITY_TYPES,
  MODULE_CODES,
} from '@/core/config/module-codes.config'
import { documentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, fallbackOrValues?: string | Record<string, unknown>, fallback?: string) => {
    if (typeof fallback === 'string') return fallback
    if (typeof fallbackOrValues === 'string') return fallbackOrValues
    return key
  },
}))

vi.mock('@/shared/components/coalrr', () => ({
  DocumentUploader: ({ checklist_item_key, label }: { checklist_item_key: string; label: string }) => (
    <div data-testid={`document-uploader-${checklist_item_key}`}>{label}</div>
  ),
}))

describe('isGeneratedDocumentChecklistItem', () => {
  it('returns false for DOCUMENT_UPLOAD items even when chkCode matches FORM_VII or FORM_XVI', () => {
    expect(
      isGeneratedDocumentChecklistItem({
        chkCode: 'FORM_VII',
        type: 'DOCUMENT_UPLOAD',
        templateCode: 'FORM_VII',
        inputSchema: { control_type: 'DOCUMENT_UPLOAD' },
      }),
    ).toBe(false)

    expect(
      isGeneratedDocumentChecklistItem({
        chkCode: 'FORM_XVI',
        type: 'document_upload',
        inputSchema: { control_type: 'DOCUMENT_UPLOAD', stage_code: 'UNIT_VERIFICATION' },
      }),
    ).toBe(false)

    expect(
      isGeneratedDocumentChecklistItem({
        chkCode: 'EMP_CL_003',
        type: 'BOOLEAN_DECLARATION',
        inputSchema: { control_type: 'BOOLEAN_DECLARATION' },
      }),
    ).toBe(false)
  })

  it('returns true for generated_document items including M2 FORM_VII and FORM_XVI', () => {
    expect(
      isGeneratedDocumentChecklistItem({
        chkCode: 'RECONCILIATION_CERT_FORM_VII',
        type: 'generated_document',
        templateCode: 'FORM_VII',
        inputSchema: { type: 'generated_document', template_code: 'FORM_VII' },
      }),
    ).toBe(true)

    expect(
      isGeneratedDocumentChecklistItem({
        chkCode: 'FORM_XVI',
        type: 'GENERATED_DOCUMENT',
        templateCode: 'FORM_XVI',
      }),
    ).toBe(true)

    expect(
      isGeneratedDocumentChecklistItem({
        chkCode: 'FORM_B',
        templateCode: 'FORM_B',
      }),
    ).toBe(true)
  })
})

describe('EMPLOYMENT_APP FORM_VII and FORM_XVI as uploaded documents', () => {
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

    vi.spyOn(documentSignatureRequirementResolver, 'resolve').mockResolvedValue({
      hasSignatureRules: false,
      allRules: [],
      currentStageRequiredRules: [],
      completedCount: 0,
      totalRequired: 0,
      allCurrentStageSatisfied: true,
      fullyCompleted: true,
      nextPendingRule: null,
      appliedSignatures: [],
      currentUserCanSign: () => true,
    } as any)

    docAdapter = new GeneratedDocumentChecklistAdapter(mockDocRepo, mockRepo)
    useCase = new GetChecklistStatusUseCase(mockRepo, mockRegistry, docAdapter)
  })

  it('keeps templateCode undefined and generatedDocInfo absent for EMPLOYMENT_APP DOCUMENT_UPLOAD FORM_VII and FORM_XVI', async () => {
    mockRegistry.register(MODULE_CODES.EMPLOYMENT_APP, {
      resolve: vi.fn().mockResolvedValue({
        current_state: 'UNIT_VERIFICATION',
        currentStateCode: 'UNIT_VERIFICATION',
      }),
    })

    const employmentRules = [
      {
        id: 'ad44b2a5-91b7-4784-a1f4-0892c30e7a82',
        chk_id: 'ad44b2a5-91b7-4784-a1f4-0892c30e7a82',
        chk_code: 'FORM_XVI',
        module_code: MODULE_CODES.EMPLOYMENT_APP,
        requirement_type: 'DOCUMENT_UPLOAD',
        title: 'Form-XVI: Five-Point Land Condition Certificate (Signed Copy from M2)',
        description: 'Download signed Form-XVI from M2 and upload PDF here.',
        input_schema: {
          control_type: 'DOCUMENT_UPLOAD',
          stage_code: 'UNIT_VERIFICATION',
          requires_page_no: true,
          allowed_file_types: ['pdf'],
          max_size_mb: 25,
        },
        is_mandatory: true,
        display_order: 14,
      },
      {
        id: 'a2ce660f-7768-4ba1-8970-c983e092e13d',
        chk_id: 'a2ce660f-7768-4ba1-8970-c983e092e13d',
        chk_code: 'FORM_VII',
        module_code: MODULE_CODES.EMPLOYMENT_APP,
        requirement_type: 'DOCUMENT_UPLOAD',
        title: 'Form-VII: Joint Reconciliation Certificate (Signed Copy from M2)',
        description: 'Download signed Form-VII from M2 and upload PDF here.',
        input_schema: {
          control_type: 'DOCUMENT_UPLOAD',
          stage_code: 'UNIT_VERIFICATION',
          requires_page_no: true,
          allowed_file_types: ['pdf'],
          max_size_mb: 25,
        },
        is_mandatory: true,
        display_order: 36,
      },
    ]

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue(employmentRules as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.EMPLOYMENT_APP,
      checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      checkableId: 'emp_app_upload_01',
      userPermissions: ['employment.edit'],
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value.items).toHaveLength(2)

    for (const item of result.value.items) {
      expect(item.type).toBe('DOCUMENT_UPLOAD')
      expect(item.templateCode).toBeUndefined()
      expect(item.generatedDocInfo).toBeUndefined()
      expect(item.stageCode).toBe('UNIT_VERIFICATION')
      expect(isGeneratedDocumentChecklistItem(item)).toBe(false)
    }

    expect(mockDocRepo.findLatestByTemplateAndApplication).not.toHaveBeenCalled()
  })

  it('preserves M2 LAND_SCHEDULE FORM_VII and RECONCILIATION_CERT_FORM_VII as generated_document', async () => {
    mockRegistry.register(MODULE_CODES.LAND_SCHEDULE, {
      resolve: vi.fn().mockResolvedValue({
        acq_mode_id: 1,
        acq_mode: 1,
        current_stage_cd: 'Drafting',
        is_cross_colliery: false,
      }),
    })

    const m2Rule = {
      id: '0807cbba-7e53-43ec-bbd5-eef4fa02091e',
      chk_id: '0807cbba-7e53-43ec-bbd5-eef4fa02091e',
      chk_code: 'RECONCILIATION_CERT_FORM_VII',
      module_code: MODULE_CODES.LAND_SCHEDULE,
      requirement_type: 'generated_document',
      title: 'Reconciliation Certificate (Form VII)',
      input_schema: {
        type: 'generated_document',
        template_code: 'FORM_VII',
        document_code: 'FORM_VII',
      },
      is_mandatory: true,
      display_order: 139,
    }

    vi.spyOn(mockRepo, 'findRulesByModule').mockResolvedValue([m2Rule] as any)

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      checkableType: ACQ_LAND_SCHEDULE,
      checkableId: 'prop_m2_01',
      userPermissions: ['form_vii.generate'],
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value.items).toHaveLength(1)
    const item = result.value.items[0]
    expect(item.type).toBe('generated_document')
    expect(item.templateCode).toBe('FORM_VII')
    expect(item.generatedDocInfo).toBeDefined()
    expect(isGeneratedDocumentChecklistItem(item)).toBe(true)
  })

  it('renders EMPLOYMENT_APP FORM_VII and FORM_XVI as DocumentUploadField in StageSectionCard and respects readonly', () => {
    const uploadItems = [
      {
        ruleId: 'ad44b2a5-91b7-4784-a1f4-0892c30e7a82',
        chkCode: 'FORM_XVI',
        title: 'Form-XVI: Five-Point Land Condition Certificate (Signed Copy from M2)',
        type: 'DOCUMENT_UPLOAD',
        isMandatory: true,
        isSatisfied: false,
        inputSchema: { control_type: 'DOCUMENT_UPLOAD', stage_code: 'UNIT_VERIFICATION' },
      },
      {
        ruleId: 'a2ce660f-7768-4ba1-8970-c983e092e13d',
        chkCode: 'FORM_VII',
        title: 'Form-VII: Joint Reconciliation Certificate (Signed Copy from M2)',
        type: 'DOCUMENT_UPLOAD',
        isMandatory: true,
        isSatisfied: false,
        inputSchema: { control_type: 'DOCUMENT_UPLOAD', stage_code: 'UNIT_VERIFICATION' },
      },
    ]

    render(
      <StageSectionCard
        stage={{
          code: 'UNIT_VERIFICATION',
          label: 'Unit Verification',
          order: 1,
          status: 'CURRENT',
          isReadOnly: false,
          items: uploadItems,
        }}
        isExpanded={true}
        onToggleExpand={vi.fn()}
        openDocWorkspace={vi.fn()}
        onSubmitRequirement={vi.fn()}
        checkableType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
        checkableId="emp_app_01"
        moduleCode={MODULE_CODES.EMPLOYMENT_APP}
        readonly={false}
      />,
    )

    expect(screen.getByTestId('document-uploader-FORM_XVI')).toBeInTheDocument()
    expect(screen.getByTestId('document-uploader-FORM_VII')).toBeInTheDocument()
    expect(screen.queryByText('Generated Forms & Statutory Documents')).not.toBeInTheDocument()

    render(
      <OperationalChecklistSection
        items={uploadItems}
        checkableType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
        checkableId="emp_app_01"
        moduleCode={MODULE_CODES.EMPLOYMENT_APP}
        onSubmit={vi.fn()}
        readonly={true}
      />,
    )

    expect(screen.getAllByText('Cannot upload document: Baseline is locked.')).toHaveLength(2)
  })
})

describe('EMPLOYMENT_APP FORM_XV and FORM_XVA as AREA_VERIFICATION DOCUMENT_UPLOAD items', () => {
  let mockRepo: IChecklistRepository
  let mockRegistry: ChecklistContextRegistry
  let mockDocRepo: any
  let docAdapter: GeneratedDocumentChecklistAdapter
  let useCase: GetChecklistStatusUseCase

  const formXvAndXvaRules = [
    {
      id: 'a34c03af-7b03-444d-a487-8529744b65f7',
      chk_id: 'a34c03af-7b03-444d-a487-8529744b65f7',
      chk_code: 'FORM_XV',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Form-XV: On-the-Spot Declaration by Area Verification Team (Signed Scan)',
      description: 'Physical on-the-spot declaration signed by the Area verification team, landowner, nominee, and 2 neighbour witnesses; upload the signed PDF scan here.',
      show_if: null,
      input_schema: {
        stage_code: 'AREA_VERIFICATION',
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
      },
      is_mandatory: true,
      display_order: 42,
    },
    {
      id: 'b388788e-c6f0-48c8-90ba-cf72e9150dd2',
      chk_id: 'b388788e-c6f0-48c8-90ba-cf72e9150dd2',
      chk_code: 'FORM_XVA',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Form-XVA: On-the-Spot Declaration by Landowner (Signed Scan)',
      description: 'Landowner physical on-the-spot relationship declaration signed by the landowner, nominee, 4 Area officials, and 2 neighbour witnesses; upload the signed PDF scan here.',
      show_if: null,
      input_schema: {
        stage_code: 'AREA_VERIFICATION',
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
      },
      is_mandatory: true,
      display_order: 43,
    },
    {
      id: 'ad44b2a5-91b7-4784-a1f4-0892c30e7a82',
      chk_id: 'ad44b2a5-91b7-4784-a1f4-0892c30e7a82',
      chk_code: 'FORM_XVI',
      module_code: MODULE_CODES.EMPLOYMENT_APP,
      requirement_type: 'DOCUMENT_UPLOAD',
      title: 'Form-XVI: Five-Point Land Condition Certificate (Signed Copy from M2)',
      description: 'Download the signed Form-XVI approval copy from M2 Land Acquisition and upload the scanned PDF here.',
      show_if: null,
      input_schema: {
        stage_code: 'UNIT_VERIFICATION',
        control_type: 'DOCUMENT_UPLOAD',
        requires_page_no: true,
        allowed_file_types: ['pdf'],
        max_size_mb: 25,
      },
      is_mandatory: true,
      display_order: 14,
    },
  ]

  beforeEach(() => {
    mockRepo = {
      findRulesByModule: vi.fn().mockResolvedValue(formXvAndXvaRules),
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

    vi.spyOn(documentSignatureRequirementResolver, 'resolve').mockResolvedValue({
      hasSignatureRules: false,
      allRules: [],
      currentStageRequiredRules: [],
      completedCount: 0,
      totalRequired: 0,
      allCurrentStageSatisfied: true,
      fullyCompleted: true,
      nextPendingRule: null,
      appliedSignatures: [],
      currentUserCanSign: () => true,
    } as any)

    docAdapter = new GeneratedDocumentChecklistAdapter(mockDocRepo, mockRepo)
    useCase = new GetChecklistStatusUseCase(mockRepo, mockRegistry, docAdapter)
  })

  it('maps FORM_XV and FORM_XVA to AREA_VERIFICATION via stage_code while keeping FORM_XVI in UNIT_VERIFICATION', () => {
    const stages = getStatutoryStagesForModule(MODULE_CODES.EMPLOYMENT_APP)

    expect(
      mapRuleToStatutoryStage(
        { chk_code: 'FORM_XV', show_if: null, input_schema: { control_type: 'DOCUMENT_UPLOAD', stage_code: 'AREA_VERIFICATION' } },
        stages,
      ).code,
    ).toBe('AREA_VERIFICATION')

    expect(
      mapRuleToStatutoryStage(
        { chk_code: 'FORM_XVA', show_if: null, input_schema: { control_type: 'DOCUMENT_UPLOAD', stage_code: 'AREA_VERIFICATION' } },
        stages,
      ).code,
    ).toBe('AREA_VERIFICATION')

    expect(
      mapRuleToStatutoryStage(
        { chk_code: 'FORM_XVI', show_if: null, input_schema: { control_type: 'DOCUMENT_UPLOAD', stage_code: 'UNIT_VERIFICATION' } },
        stages,
      ).code,
    ).toBe('UNIT_VERIFICATION')
  })

  it('hides FORM_XV and FORM_XVA at PROPOSAL_DRAFTED (Unit stage)', async () => {
    mockRegistry.register(MODULE_CODES.EMPLOYMENT_APP, {
      resolve: vi.fn().mockResolvedValue({
        current_state: 'PROPOSAL_DRAFTED',
        currentStateCode: 'PROPOSAL_DRAFTED',
      }),
    })

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.EMPLOYMENT_APP,
      checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      checkableId: 'emp_app_unit_01',
      userPermissions: ['employment.edit'],
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value.items.map((i: any) => i.chkCode)).toEqual(['FORM_XVI'])
    expect(result.value.stages.map((s: any) => s.code)).toEqual(['UNIT_VERIFICATION'])
  })

  it('shows FORM_XV and FORM_XVA as mandatory editable DOCUMENT_UPLOAD items in AREA_VERIFICATION at AREA_VERIFICATION', async () => {
    mockRegistry.register(MODULE_CODES.EMPLOYMENT_APP, {
      resolve: vi.fn().mockResolvedValue({
        current_state: 'AREA_VERIFICATION',
        currentStateCode: 'AREA_VERIFICATION',
      }),
    })

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.EMPLOYMENT_APP,
      checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      checkableId: 'emp_app_area_01',
      userPermissions: ['employment.edit'],
    })

    expect(result.isSuccess).toBe(true)
    const areaStage = result.value.stages.find((s: any) => s.code === 'AREA_VERIFICATION')
    expect(areaStage).toBeDefined()
    expect(areaStage.status).toBe('CURRENT')
    expect(areaStage.isReadOnly).toBe(false)

    const xvAndXva = areaStage.items.filter((i: any) => i.chkCode === 'FORM_XV' || i.chkCode === 'FORM_XVA')
    expect(xvAndXva).toHaveLength(2)
    for (const item of xvAndXva) {
      expect(item.type).toBe('DOCUMENT_UPLOAD')
      expect(item.templateCode).toBeUndefined()
      expect(item.generatedDocInfo).toBeUndefined()
      expect(item.stageCode).toBe('AREA_VERIFICATION')
      expect(item.isMandatory).toBe(true)
      expect(item.isSatisfied).toBe(false)
      expect(isGeneratedDocumentChecklistItem(item)).toBe(false)
    }

    expect(mockDocRepo.findLatestByTemplateAndApplication).not.toHaveBeenCalled()
  })

  it('retains FORM_XV and FORM_XVA read-only under AREA_VERIFICATION at HQ_SCREENING', async () => {
    mockRegistry.register(MODULE_CODES.EMPLOYMENT_APP, {
      resolve: vi.fn().mockResolvedValue({
        current_state: 'HQ_SCREENING',
        currentStateCode: 'HQ_SCREENING',
      }),
    })

    const result = await useCase.execute({
      moduleCode: MODULE_CODES.EMPLOYMENT_APP,
      checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      checkableId: 'emp_app_hq_01',
      userPermissions: ['employment.edit'],
    })

    expect(result.isSuccess).toBe(true)
    const areaStage = result.value.stages.find((s: any) => s.code === 'AREA_VERIFICATION')
    expect(areaStage).toBeDefined()
    expect(areaStage.status).toBe('COMPLETED')
    expect(areaStage.isReadOnly).toBe(true)
    expect(areaStage.items.map((i: any) => i.chkCode)).toEqual(['FORM_XV', 'FORM_XVA'])
    for (const item of areaStage.items) {
      expect(item.type).toBe('DOCUMENT_UPLOAD')
      expect(item.templateCode).toBeUndefined()
    }
  })
})
