import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SignDocumentUseCase } from '@/modules/document-engine/application/use-cases/SignDocumentUseCase'
import { DocumentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import { workflowTargetResolverRegistry } from '@/core/workflow/resolvers/WorkflowTargetResolverRegistry'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

describe('SignDocumentUseCase — Mode-Aware & Stage-Scoped Signature Sequencing', () => {
  let mockInstanceRepo: any
  let mockTemplateRepo: any
  let mockResolverRegistry: any
  let mockJobDispatcher: any
  let sigRequirementResolver: DocumentSignatureRequirementResolver
  let useCase: SignDocumentUseCase

  beforeEach(() => {
    vi.restoreAllMocks()

    mockInstanceRepo = {
      findById: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
    }

    mockTemplateRepo = {
      findSignatureRules: vi.fn(),
    }

    mockResolverRegistry = {
      getResolver: vi.fn().mockReturnValue({
        resolve: vi.fn().mockResolvedValue({ fields: {}, tables: {} }),
      }),
    }

    mockJobDispatcher = {
      dispatchTenant: vi.fn().mockResolvedValue(undefined),
    }

    sigRequirementResolver = new DocumentSignatureRequirementResolver(mockTemplateRepo)
    useCase = new SignDocumentUseCase(
      mockInstanceRepo,
      sigRequirementResolver,
      mockResolverRegistry,
      mockJobDispatcher
    )
  })

  it('passes modeOverride from workflowCode and does not let downstream cross-colliery rules block Drafting signatures', async () => {
    vi.spyOn(workflowTargetResolverRegistry, 'resolveStatus').mockResolvedValue({
      currentStateCode: 'Drafting',
      workflowCode: MODULE_CODES.LAND_SCHEDULE_DP,
      title: 'Proposal:PROP-DP-1',
    })

    // Cross-colliery adjacent mine rules have lower display_order (1..6) than DP_PREPARATION (7..8)
    mockTemplateRepo.findSignatureRules.mockResolvedValue([
      {
        sig_permission: 'form_vii.sign.adjacent_surveyor',
        workflow_state: 'CBA_CROSS_COLLIERY',
        display_order: 1,
        is_required: true,
      },
      {
        sig_permission: 'form_vii.sign.adjacent_colliery_manager',
        workflow_state: 'CBA_CROSS_COLLIERY',
        display_order: 2,
        is_required: true,
      },
      {
        sig_permission: 'form_vii.sign.land_clerk',
        workflow_state: 'DP_PREPARATION',
        display_order: 7,
        is_required: true,
      },
      {
        sig_permission: 'form_vii.sign.surveyor',
        workflow_state: 'DP_PREPARATION',
        display_order: 8,
        is_required: true,
      },
    ])

    mockInstanceRepo.findById.mockResolvedValue({
      document_instance_id: 'inst-form-vii-1',
      template_code: 'FORM_VII',
      application_id: 'PROP-DP-1',
      signature_data_json: [],
      form_data: {},
      status: 'DRAFT',
    })

    const resolveSpy = vi.spyOn(sigRequirementResolver, 'resolve')

    // Surveyor signs first in Drafting (even though display_order=8 > land_clerk=7 and adjacent=1..2)
    const res = await useCase.execute({
      instanceId: 'inst-form-vii-1',
      targetPerm: 'form_vii.sign.surveyor',
      signatureText: 'Signed by Surveyor',
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      user: {
        id: 101,
        name: 'Unit Surveyor',
        roles: ['Surveyor'],
        permissions: ['form_vii.sign.surveyor'],
      },
    })

    expect(res.isSuccess).toBe(true)
    expect(resolveSpy).toHaveBeenCalledWith(
      'FORM_VII',
      [],
      'Drafting',
      undefined,
      'dp'
    )
  })

  it('allows co-equal unit preparation roles (Land Clerk and Surveyor) to sign FORM_II in any order in Drafting', async () => {
    vi.spyOn(workflowTargetResolverRegistry, 'resolveStatus').mockResolvedValue({
      currentStateCode: 'Drafting',
      workflowCode: MODULE_CODES.LAND_SCHEDULE_CBA,
      title: 'Proposal:PROP-CBA-1',
    })

    mockTemplateRepo.findSignatureRules.mockResolvedValue([
      {
        sig_permission: 'form_ii.sign.land_clerk',
        workflow_state: 'CBA_PREPARATION',
        display_order: 1,
        is_required: true,
      },
      {
        sig_permission: 'form_ii.sign.surveyor',
        workflow_state: 'CBA_PREPARATION',
        display_order: 2,
        is_required: true,
      },
      {
        sig_permission: 'form_ii.sign.colliery_manager',
        workflow_state: 'UnitSubmitted',
        display_order: 3,
        is_required: true,
      },
    ])

    mockInstanceRepo.findById.mockResolvedValue({
      document_instance_id: 'inst-form-ii-1',
      template_code: 'FORM_II',
      application_id: 'PROP-CBA-1',
      signature_data_json: [],
      form_data: {},
      status: 'DRAFT',
    })

    const res = await useCase.execute({
      instanceId: 'inst-form-ii-1',
      targetPerm: 'form_ii.sign.surveyor',
      signatureText: 'Signed by Surveyor',
      user: {
        id: 102,
        name: 'Surveyor',
        roles: ['Surveyor'],
        permissions: ['form_ii.sign.surveyor'],
      },
    })

    expect(res.isSuccess).toBe(true)
  })

  it('still enforces sequential order within the same stage for non-co-equal roles', async () => {
    vi.spyOn(workflowTargetResolverRegistry, 'resolveStatus').mockResolvedValue({
      currentStateCode: 'AreaVetting',
      workflowCode: MODULE_CODES.LAND_SCHEDULE_CBA,
      title: 'Proposal:PROP-CBA-2',
    })

    mockTemplateRepo.findSignatureRules.mockResolvedValue([
      {
        sig_permission: 'form_xxii.sign.area_land_officer',
        workflow_state: 'AreaVetting',
        display_order: 1,
        is_required: true,
      },
      {
        sig_permission: 'form_xxii.sign.area_gm',
        workflow_state: 'AreaVetting',
        display_order: 2,
        is_required: true,
      },
    ])

    mockInstanceRepo.findById.mockResolvedValue({
      document_instance_id: 'inst-form-xxii-1',
      template_code: 'FORM_XXII',
      application_id: 'PROP-CBA-2',
      signature_data_json: [],
      form_data: {},
      status: 'DRAFT',
    })

    const res = await useCase.execute({
      instanceId: 'inst-form-xxii-1',
      targetPerm: 'form_xxii.sign.area_gm',
      signatureText: 'Signed by Area GM',
      user: {
        id: 103,
        name: 'Area GM',
        roles: ['AreaGeneralManager'],
        permissions: ['form_xxii.sign.area_gm'],
      },
    })

    expect(res.isFailure).toBe(true)
    expect(res.error).toContain('Preceding signatures must be completed')
  })
})
