import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { Ok, Fail } from '@/core/result/Result'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'

const {
  mockAuthorizeApi,
  mockSaveDocumentFormUseCase,
  mockSignDocumentUseCase,
  mockGenerateDocumentInstanceUseCase,
  mockStartDocumentWorkspaceUseCase,
  mockDocumentTemplateRepository,
  mockDocumentInstanceRepository,
  mockDocumentQueryService,
  mockEmploymentRepository,
  mockAdvanceEmploymentWorkflowUseCase,
  mockJobDispatcher,
  mockManualMilestoneService,
  mockFormIXStatus,
  mockFormXStatus,
  mockFreezeService,
} = vi.hoisted(() => ({
  mockAuthorizeApi: vi.fn(),
  mockSaveDocumentFormUseCase: { execute: vi.fn() },
  mockSignDocumentUseCase: { execute: vi.fn() },
  mockGenerateDocumentInstanceUseCase: { execute: vi.fn() },
  mockStartDocumentWorkspaceUseCase: { execute: vi.fn() },
  mockDocumentTemplateRepository: {
    findByCode: vi.fn(),
    findSignatureRules: vi.fn(),
  },
  mockDocumentInstanceRepository: {
    findById: vi.fn(),
    findLatestByTemplateAndApplication: vi.fn(),
    findManyByTemplateCode: vi.fn(),
  },
  mockDocumentQueryService: {
    getAllMines: vi.fn().mockResolvedValue([]),
    getAllAreas: vi.fn().mockResolvedValue([]),
    getProposal: vi.fn().mockResolvedValue(null),
  },
  mockEmploymentRepository: {
    findMilestoneByType: vi.fn(),
    createMilestone: vi.fn(),
    updateMilestone: vi.fn(),
    findMedicalBoardApplication: vi.fn(),
    updateMedicalBoardApplication: vi.fn(),
  },
  mockAdvanceEmploymentWorkflowUseCase: { execute: vi.fn() },
  mockJobDispatcher: {
    dispatchTenant: vi.fn().mockResolvedValue(undefined),
    dispatch: vi.fn().mockResolvedValue(undefined),
  },
  mockManualMilestoneService: {
    updateMilestone: vi.fn(),
    deleteMilestone: vi.fn(),
  },
  mockFormIXStatus: vi.fn().mockResolvedValue({ consumed_acres: 0 }),
  mockFormXStatus: vi.fn().mockResolvedValue({ remaining_jobs: 5 }),
  mockFreezeService: {
    assertEntityUnfrozen: vi.fn(),
    getFreezeStatus: vi.fn(),
    getFreezeStatusBatch: vi.fn(),
  },
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: mockAuthorizeApi,
}))

vi.mock('@/core/workflow/services/SealDossierUseCase', () => ({
  sealDossierUseCase: {
    assertMutationAllowed: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: true }),
  },
}))

vi.mock('@/core/workflow/services/WorkflowFreezeService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/workflow/services/WorkflowFreezeService')>()
  return {
    ...actual,
    workflowFreezeService: mockFreezeService,
  }
})

vi.mock('@/infrastructure/di/Container', () => ({
  saveDocumentFormUseCase: mockSaveDocumentFormUseCase,
  signDocumentUseCase: mockSignDocumentUseCase,
  generateDocumentInstanceUseCase: mockGenerateDocumentInstanceUseCase,
  jobDispatcher: mockJobDispatcher,
  Container: { jobDispatcher: mockJobDispatcher },
}))

vi.mock('@/infrastructure/di/modules/document-engine.di', () => ({
  getDocumentInstanceStatusUseCase: { execute: vi.fn() },
  startDocumentWorkspaceUseCase: mockStartDocumentWorkspaceUseCase,
  documentTemplateRepository: mockDocumentTemplateRepository,
  documentInstanceRepository: mockDocumentInstanceRepository,
  documentQueryService: mockDocumentQueryService,
}))

vi.mock('@/infrastructure/di/modules/employment.di', () => ({
  employmentRepository: mockEmploymentRepository,
  advanceEmploymentWorkflowUseCase: mockAdvanceEmploymentWorkflowUseCase,
}))

vi.mock('@/infrastructure/di/modules/land.di', () => ({
  claimRepository: { findById: vi.fn(), findClaimByIdOrCode: vi.fn() },
}))

vi.mock('@/core/workflow/services/ManualMilestoneService', () => ({
  manualMilestoneService: mockManualMilestoneService,
}))

vi.mock('@/modules/employment/services/EmploymentLedgerTemporalService', () => ({
  employmentLedgerTemporalService: {
    getFormIXStatus: mockFormIXStatus,
    getFormXStatus: mockFormXStatus,
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: { logCustomAction: vi.fn().mockResolvedValue(undefined) },
}))

vi.mock('@/lib/db', () => ({
  db: {
    application: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    manual_milestone: {
      findUnique: vi.fn(),
    },
    project: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    form_i_claim: { findMany: vi.fn().mockResolvedValue([]) },
    plot_schedule: { findMany: vi.fn().mockResolvedValue([]) },
    activity_log: { create: vi.fn().mockResolvedValue({}) },
    process: { findFirst: vi.fn().mockResolvedValue(null) },
  },
}))

import { UpdateChecklistSubmissionUseCase } from '@/core/checklist/usecases/UpdateChecklistSubmissionUseCase'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { SaveDocumentFormUseCase } from '@/modules/document-engine/application/use-cases/SaveDocumentFormUseCase'
import { SignDocumentUseCase } from '@/modules/document-engine/application/use-cases/SignDocumentUseCase'
import { GenerateDocumentInstanceUseCase } from '@/modules/document-engine/application/use-cases/GenerateDocumentInstanceUseCase'
import { StartDocumentWorkspaceUseCase } from '@/modules/document-engine/application/use-cases/StartDocumentWorkspaceUseCase'
import { DocumentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import { POST as saveFormPost } from '@/app/api/document-engine/save-form/route'
import { POST as signPost } from '@/app/api/document-engine/sign/route'
import { POST as generatePost } from '@/app/api/document-engine/generate/route'
import { POST as workspacePost } from '@/app/api/document-engine/workspace/route'
import { POST as milestonePost } from '@/app/api/milestones/[entityType]/[entityId]/route'
import {
  PATCH as milestonePatch,
  DELETE as milestoneDelete,
} from '@/app/api/milestones/[entityType]/[entityId]/[milestoneId]/route'
import { PATCH as medicalBoardPatch } from '@/app/api/employment/[id]/medical-board/route'
import { GET as employmentByIdGet, PATCH as employmentByIdPatch } from '@/app/api/employment/[id]/route'
import { GET as employmentListGet } from '@/app/api/employment/route'
import { db } from '@/lib/db'

describe('Phase 20-03: Generic Freeze Lock Enforcement & Employment Read API Enrichment', () => {
  const freezeError =
    'ENTITY_FROZEN: 21-Day Statutory Website Publication Notice (18 day(s) remaining)'

  beforeEach(() => {
    vi.clearAllMocks()

    mockAuthorizeApi.mockResolvedValue({
      success: true,
      user: {
        id: 101,
        name: 'GM L&RE',
        email: 'gm@ecl.gov.in',
        roles: ['GM_LRE', 'LAND_OFFICER_LRE'],
        permissions: ['*'],
        tenant_id: 'DEFAULT_TENANT',
      },
    })

    mockFreezeService.assertEntityUnfrozen.mockResolvedValue(Fail(freezeError))
    mockFreezeService.getFreezeStatus.mockResolvedValue({
      isFrozen: true,
      freezeId: 'frz-1',
      freezeType: 'EMPLOYMENT_FROZEN',
      reason: '21-Day Statutory Website Publication Notice',
      createdAtTs: 1770000000,
      expiresAtTs: 1771814400,
      remainingSeconds: 18 * 86400,
      totalWindowDays: 21,
      windowElapsed: false,
    })
  })

  describe('1. Use Case Freeze Gates', () => {
    it('UpdateChecklistSubmissionUseCase fails closed with ENTITY_FROZEN when entity is frozen', async () => {
      const repo: any = {
        findRulesByModule: vi.fn(),
        upsertSubmission: vi.fn(),
      }
      const registry = new ChecklistContextRegistry()
      const useCase = new UpdateChecklistSubmissionUseCase(
        repo,
        registry,
        undefined,
        undefined,
        mockFreezeService as any
      )

      const res = await useCase.execute({
        moduleCode: MODULE_CODES.EMPLOYMENT_APP,
        chk_id: 'a0000000-0000-0000-0000-000000000001',
        checkableType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        checkableId: 'app-frozen-1',
        userId: '101',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('ENTITY_FROZEN')
      expect(mockFreezeService.assertEntityUnfrozen).toHaveBeenCalledWith(
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        'app-frozen-1'
      )
      expect(repo.findRulesByModule).not.toHaveBeenCalled()
      expect(repo.upsertSubmission).not.toHaveBeenCalled()
    })

    it('SaveDocumentFormUseCase fails closed with ENTITY_FROZEN before mutating form_data', async () => {
      const instanceRepo: any = {
        findById: vi.fn().mockResolvedValue({
          document_instance_id: 'inst-1',
          template_code: DOCUMENT_TEMPLATES.FORM_V,
          application_id: 'app-frozen-1',
          flow_code: MODULE_CODES.EMPLOYMENT_APP,
          status: 'DRAFT',
          signature_data_json: [],
        }),
        update: vi.fn(),
      }
      const templateRepo: any = {
        findByCode: vi.fn().mockResolvedValue({
          template_code: DOCUMENT_TEMPLATES.FORM_V,
          config: { module_code: MODULE_CODES.EMPLOYMENT_APP },
          fields: [],
        }),
      }
      const useCase = new SaveDocumentFormUseCase(
        instanceRepo,
        templateRepo,
        mockFreezeService as any
      )

      const res = await useCase.execute({
        instanceId: 'inst-1',
        formData: { nominee_name: 'Changed' },
        userId: '101',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('ENTITY_FROZEN')
      expect(mockFreezeService.assertEntityUnfrozen).toHaveBeenCalledWith(
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        'app-frozen-1'
      )
      expect(instanceRepo.update).not.toHaveBeenCalled()
    })

    it('SignDocumentUseCase fails closed with ENTITY_FROZEN before recording signature', async () => {
      const instanceRepo: any = {
        findById: vi.fn().mockResolvedValue({
          document_instance_id: 'inst-sign-1',
          template_code: DOCUMENT_TEMPLATES.FORM_V,
          application_id: 'app-frozen-1',
          flow_code: MODULE_CODES.EMPLOYMENT_APP,
          signature_data_json: [],
          status: 'DRAFT',
        }),
        update: vi.fn(),
      }
      const templateRepo: any = { findSignatureRules: vi.fn() }
      const sigResolver = new DocumentSignatureRequirementResolver(templateRepo)
      const resolverRegistry: any = { getResolver: vi.fn() }

      const useCase = new SignDocumentUseCase(
        instanceRepo,
        sigResolver,
        resolverRegistry,
        mockJobDispatcher as any,
        undefined,
        mockFreezeService as any
      )

      const res = await useCase.execute({
        instanceId: 'inst-sign-1',
        targetPerm: 'employment.approve',
        signatureText: 'Signed',
        user: { id: 101, permissions: ['employment.approve'] },
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('ENTITY_FROZEN')
      expect(mockFreezeService.assertEntityUnfrozen).toHaveBeenCalledWith(
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        'app-frozen-1'
      )
      expect(instanceRepo.update).not.toHaveBeenCalled()
      expect(mockJobDispatcher.dispatchTenant).not.toHaveBeenCalled()
    })

    it('GenerateDocumentInstanceUseCase fails closed with ENTITY_FROZEN before claiming generation lease', async () => {
      const instanceRepo: any = {
        findById: vi.fn().mockResolvedValue({
          document_instance_id: 'inst-gen-1',
          template_code: DOCUMENT_TEMPLATES.FORM_XIV,
          application_id: 'app-frozen-1',
          flow_code: MODULE_CODES.EMPLOYMENT_APP,
          status: 'DRAFT',
        }),
        claimForGeneration: vi.fn(),
      }
      const useCase = new GenerateDocumentInstanceUseCase(
        instanceRepo,
        mockJobDispatcher as any,
        mockFreezeService as any
      )

      const res = await useCase.execute({
        instanceId: 'inst-gen-1',
        tenantId: 'DEFAULT_TENANT',
        userId: '101',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('ENTITY_FROZEN')
      expect(mockFreezeService.assertEntityUnfrozen).toHaveBeenCalledWith(
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        'app-frozen-1'
      )
      expect(instanceRepo.claimForGeneration).not.toHaveBeenCalled()
      expect(mockJobDispatcher.dispatchTenant).not.toHaveBeenCalled()
    })

    it('StartDocumentWorkspaceUseCase returns existing instance in read-only frozen mode without re-queuing regeneration', async () => {
      for (const status of ['DRAFT', 'QUEUED', 'GENERATED', 'COMPLETED', 'SIGNED']) {
        mockJobDispatcher.dispatchTenant.mockClear()
        const existing = {
          document_instance_id: `inst-ws-${status}`,
          template_code: DOCUMENT_TEMPLATES.FORM_XIV,
          application_id: 'app-frozen-1',
          flow_code: MODULE_CODES.EMPLOYMENT_APP,
          status,
          generated_docx_path: 'docx-file-1',
          pdf_file_id: 'pdf-file-xiv-1',
          document_template: {
            template_code: DOCUMENT_TEMPLATES.FORM_XIV,
            config: { module_code: MODULE_CODES.EMPLOYMENT_APP },
          },
        }
        const instanceRepo: any = {
          findLatestByTemplateAndApplication: vi.fn().mockResolvedValue(existing),
          update: vi.fn(),
          create: vi.fn(),
        }
        const templateRepo: any = { findByCode: vi.fn(), findSignatureRules: vi.fn() }
        const resolverRegistry: any = { getResolver: vi.fn() }

        const useCase = new StartDocumentWorkspaceUseCase(
          instanceRepo,
          templateRepo,
          resolverRegistry,
          mockFreezeService as any
        )

        const res = await useCase.execute({
          templateCode: DOCUMENT_TEMPLATES.FORM_XIV,
          applicationId: 'app-frozen-1',
          userId: '101',
        })

        expect(res.isSuccess).toBe(true)
        expect(res.value.isFrozen).toBe(true)
        expect(res.value.freezeReason).toBe('21-Day Statutory Website Publication Notice')
        expect(res.value.pdf_file_id).toBe('pdf-file-xiv-1')
        expect(res.value.generated_docx_path).toBe('docx-file-1')
        expect(instanceRepo.update).not.toHaveBeenCalled()
        expect(mockJobDispatcher.dispatchTenant).not.toHaveBeenCalled()
      }
    })

    it('StartDocumentWorkspaceUseCase refuses creating a new workspace when entity is frozen and no instance exists', async () => {
      const instanceRepo: any = {
        findLatestByTemplateAndApplication: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      }
      const templateRepo: any = {
        findByCode: vi.fn().mockResolvedValue({
          template_code: DOCUMENT_TEMPLATES.FORM_V,
          config: { module_code: MODULE_CODES.EMPLOYMENT_APP },
        }),
      }
      const useCase = new StartDocumentWorkspaceUseCase(
        instanceRepo,
        templateRepo,
        { getResolver: vi.fn() } as any,
        mockFreezeService as any
      )

      const res = await useCase.execute({
        templateCode: DOCUMENT_TEMPLATES.FORM_V,
        applicationId: 'app-frozen-1',
        userId: '101',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('ENTITY_FROZEN')
      expect(instanceRepo.create).not.toHaveBeenCalled()
    })
  })

  describe('2. Document-Engine API Route Freeze Mapping', () => {
    it('POST /api/document-engine/save-form returns HTTP 403 on ENTITY_FROZEN', async () => {
      mockSaveDocumentFormUseCase.execute.mockResolvedValue(Fail(freezeError))

      const req = new NextRequest('http://localhost:3000/api/document-engine/save-form', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          instanceId: 'inst-1',
          formData: { foo: 'bar' },
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        }),
      })
      const res = await saveFormPost(req)
      expect(res.status).toBe(403)
      const json = await res.json()
      expect(json.error).toContain('ENTITY_FROZEN')
      expect(mockSaveDocumentFormUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          instanceId: 'inst-1',
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        })
      )
    })

    it('POST /api/document-engine/sign returns HTTP 403 on ENTITY_FROZEN', async () => {
      mockSignDocumentUseCase.execute.mockResolvedValue(Fail(freezeError))

      const req = new NextRequest('http://localhost:3000/api/document-engine/sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          instanceId: 'inst-1',
          sig_permission: 'document.sign',
          signatureText: 'Signed',
        }),
      })
      const res = await signPost(req)
      expect(res.status).toBe(403)
      const json = await res.json()
      expect(json.error).toContain('ENTITY_FROZEN')
    })

    it('POST /api/document-engine/generate returns HTTP 403 on ENTITY_FROZEN', async () => {
      mockGenerateDocumentInstanceUseCase.execute.mockResolvedValue(Fail(freezeError))

      const req = new NextRequest('http://localhost:3000/api/document-engine/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          instanceId: 'inst-1',
          moduleCode: MODULE_CODES.EMPLOYMENT_APP,
        }),
      })
      const res = await generatePost(req)
      expect(res.status).toBe(403)
      const json = await res.json()
      expect(json.error).toContain('ENTITY_FROZEN')
      expect(mockGenerateDocumentInstanceUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          instanceId: 'inst-1',
          moduleCode: MODULE_CODES.EMPLOYMENT_APP,
        })
      )
    })

    it('POST /api/document-engine/workspace forwards isFrozen and freezeReason on frozen existing instance', async () => {
      mockStartDocumentWorkspaceUseCase.execute.mockResolvedValue(
        Ok({
          document_instance_id: 'inst-xiv-1',
          template_code: DOCUMENT_TEMPLATES.FORM_XIV,
          application_id: 'app-frozen-1',
          generated_docx_path: 'docx-1',
          pdf_file_id: 'pdf-1',
          status: 'COMPLETED',
          form_data: {},
          signature_data_json: [],
          review_data_json: [],
          final_fields_json: {},
          isFrozen: true,
          freezeReason: '21-Day Statutory Website Publication Notice',
        })
      )
      mockDocumentTemplateRepository.findByCode.mockResolvedValue({
        template_code: DOCUMENT_TEMPLATES.FORM_XIV,
        template_name: 'Form XIV Synopsis',
        fields: [],
      })
      mockDocumentTemplateRepository.findSignatureRules.mockResolvedValue([])

      const req = new NextRequest('http://localhost:3000/api/document-engine/workspace', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          templateCode: DOCUMENT_TEMPLATES.FORM_XIV,
          applicationId: 'app-frozen-1',
        }),
      })
      const res = await workspacePost(req)
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.isFrozen).toBe(true)
      expect(json.freezeReason).toBe('21-Day Statutory Website Publication Notice')
      expect(json.instance.isFrozen).toBe(true)
      expect(json.instance.freezeReason).toBe('21-Day Statutory Website Publication Notice')
    })
  })

  describe('3. Milestone, Medical Board & Employment PATCH Freeze Gates', () => {
    it('POST /api/milestones/[entityType]/[entityId] returns HTTP 403 when frozen', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({ application_id: 'app-frozen-1' } as any)

      const req = new NextRequest(
        'http://localhost:3000/api/milestones/employment_application/app-frozen-1',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            milestone_code: 'CMD_SANCTION',
            outcome: 'COMPLETED',
          }),
        }
      )
      const res = await milestonePost(req, {
        params: Promise.resolve({
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId: 'app-frozen-1',
        }),
      })
      expect(res.status).toBe(403)
      const json = await res.json()
      expect(json.error).toContain('ENTITY_FROZEN')
      expect(mockEmploymentRepository.createMilestone).not.toHaveBeenCalled()
    })

    it('PATCH & DELETE /api/milestones/[entityType]/[entityId]/[milestoneId] return HTTP 403 when frozen', async () => {
      vi.mocked(db.manual_milestone.findUnique).mockResolvedValue({
        id: 'ms-1',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: 'app-frozen-1',
      } as any)

      const patchReq = new NextRequest(
        'http://localhost:3000/api/milestones/employment_application/app-frozen-1/ms-1',
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ outcome: 'COMPLETED' }),
        }
      )
      const patchRes = await milestonePatch(patchReq, {
        params: Promise.resolve({
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId: 'app-frozen-1',
          milestoneId: 'ms-1',
        }),
      })
      expect(patchRes.status).toBe(403)
      const patchJson = await patchRes.json()
      expect(patchJson.message).toContain('ENTITY_FROZEN')
      expect(mockManualMilestoneService.updateMilestone).not.toHaveBeenCalled()

      const delReq = new NextRequest(
        'http://localhost:3000/api/milestones/employment_application/app-frozen-1/ms-1',
        { method: 'DELETE' }
      )
      const delRes = await milestoneDelete(delReq, {
        params: Promise.resolve({
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId: 'app-frozen-1',
          milestoneId: 'ms-1',
        }),
      })
      expect(delRes.status).toBe(403)
      const delJson = await delRes.json()
      expect(delJson.message).toContain('ENTITY_FROZEN')
      expect(mockManualMilestoneService.deleteMilestone).not.toHaveBeenCalled()
    })

    it('PATCH /api/employment/[id]/medical-board returns HTTP 403 when frozen', async () => {
      mockEmploymentRepository.findMedicalBoardApplication.mockResolvedValue({
        application_id: 'app-frozen-1',
        state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        screening_data: {},
      })

      const req = new NextRequest('http://localhost:3000/api/employment/app-frozen-1/medical-board', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ medical_status: 'FIT' }),
      })
      const res = await medicalBoardPatch(req, {
        params: Promise.resolve({ id: 'app-frozen-1' }),
      })
      expect(res.status).toBe(403)
      const json = await res.json()
      expect(json.error).toContain('ENTITY_FROZEN')
      expect(mockEmploymentRepository.updateMedicalBoardApplication).not.toHaveBeenCalled()
    })

    it('PATCH /api/employment/[id] returns HTTP 403 when frozen', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-frozen-1',
        application_code: 'EMP/PRJ/0001',
        state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        proj_cd: 'PRJ01',
      } as any)

      const req = new NextRequest('http://localhost:3000/api/employment/app-frozen-1', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          publication_data: { notice_no: 'NOT-999' },
        }),
      })
      const res = await employmentByIdPatch(req, {
        params: Promise.resolve({ id: 'app-frozen-1' }),
      })
      expect(res.status).toBe(403)
      const json = await res.json()
      expect(json.error).toContain('ENTITY_FROZEN')
      expect(db.application.update).not.toHaveBeenCalled()
    })
  })

  describe('4. Employment Read API Freeze & Form-XIV Exposure', () => {
    it('GET /api/employment/[id] exposes freezeStatus, publication_expires_ts, form_xiv_pdf_file_id, and form_xiv_instance_id', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: 'app-read-1',
        application_code: 'EMP/PRJ/0001',
        proj_cd: 'PRJ01',
        state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        publication_expires_ts: BigInt(1771814400),
        publication_data: { notice_no: 'EMP-NOTICE-01' },
        entry_ts: BigInt(1770000000),
        updt_ts: BigInt(1770000500),
      } as any)
      vi.mocked(db.project.findUnique).mockResolvedValue({ projCd: 'PRJ01', projNm: 'Project 1' } as any)
      mockDocumentInstanceRepository.findLatestByTemplateAndApplication.mockResolvedValue({
        document_instance_id: 'inst-xiv-1',
        pdf_file_id: 'pdf-xiv-1',
      })

      const req = new NextRequest('http://localhost:3000/api/employment/app-read-1')
      const res = await employmentByIdGet(req, {
        params: Promise.resolve({ id: 'app-read-1' }),
      })
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.publication_expires_ts).toBe('1771814400')
      expect(json.publication_data).toEqual({ notice_no: 'EMP-NOTICE-01' })
      expect(json.freezeStatus.isFrozen).toBe(true)
      expect(json.freezeStatus.freezeId).toBe('frz-1')
      expect(json.form_xiv_pdf_file_id).toBe('pdf-xiv-1')
      expect(json.form_xiv_instance_id).toBe('inst-xiv-1')
    })

    it('GET /api/employment batches freezeStatus and FORM_XIV lookups without N+1 queries', async () => {
      vi.mocked(db.application.findMany).mockResolvedValue([
        {
          application_id: 'app-list-1',
          application_code: 'EMP/PRJ/0001',
          proj_cd: 'PRJ01',
          state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
          publication_expires_ts: BigInt(1771814400),
          publication_data: { notice_no: 'N-1' },
          entry_ts: BigInt(1770000000),
          updt_ts: null,
          nominee_pool: { nominee_pool_contribution: [] },
        },
        {
          application_id: 'app-list-2',
          application_code: 'EMP/PRJ/0002',
          proj_cd: 'PRJ01',
          state: EMPLOYMENT_STATES.HQ_SCREENING,
          publication_expires_ts: null,
          publication_data: null,
          entry_ts: BigInt(1770000100),
          updt_ts: null,
          nominee_pool: { nominee_pool_contribution: [] },
        },
      ] as any)
      vi.mocked(db.project.findMany).mockResolvedValue([{ projCd: 'PRJ01', projNm: 'Project 1' }] as any)

      mockFreezeService.getFreezeStatusBatch.mockResolvedValue({
        'app-list-1': {
          isFrozen: true,
          freezeId: 'frz-list-1',
          freezeType: 'EMPLOYMENT_FROZEN',
          reason: '21-Day Notice',
          createdAtTs: 1770000000,
          expiresAtTs: 1771814400,
          remainingSeconds: 1000,
          totalWindowDays: 21,
          windowElapsed: false,
        },
        'app-list-2': {
          isFrozen: false,
          freezeId: null,
          freezeType: null,
          reason: null,
          createdAtTs: null,
          expiresAtTs: null,
          remainingSeconds: 0,
          totalWindowDays: 21,
          windowElapsed: false,
        },
      })

      mockDocumentInstanceRepository.findManyByTemplateCode.mockResolvedValue([
        {
          document_instance_id: 'inst-xiv-latest',
          application_id: 'app-list-1',
          pdf_file_id: 'pdf-xiv-latest',
        },
        {
          document_instance_id: 'inst-xiv-older',
          application_id: 'app-list-1',
          pdf_file_id: 'pdf-xiv-older',
        },
      ])

      const req = new NextRequest('http://localhost:3000/api/employment')
      const res = await employmentListGet(req)
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json).toHaveLength(2)

      // Single batched call each (zero N+1)
      expect(mockFreezeService.getFreezeStatusBatch).toHaveBeenCalledTimes(1)
      expect(mockDocumentInstanceRepository.findManyByTemplateCode).toHaveBeenCalledTimes(1)
      expect(mockDocumentInstanceRepository.findManyByTemplateCode).toHaveBeenCalledWith(
        DOCUMENT_TEMPLATES.FORM_XIV
      )

      expect(json[0].publication_expires_ts).toBe('1771814400')
      expect(json[0].publication_data).toEqual({ notice_no: 'N-1' })
      expect(json[0].freezeStatus.isFrozen).toBe(true)
      expect(json[0].form_xiv_pdf_file_id).toBe('pdf-xiv-latest')
      expect(json[0].form_xiv_instance_id).toBe('inst-xiv-latest')

      expect(json[1].publication_expires_ts).toBeNull()
      expect(json[1].freezeStatus.isFrozen).toBe(false)
      expect(json[1].form_xiv_pdf_file_id).toBeNull()
      expect(json[1].form_xiv_instance_id).toBeNull()
    })
  })
})
