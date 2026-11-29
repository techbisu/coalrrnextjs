import { describe, it, expect, vi, beforeEach } from 'vitest'
import { StartDocumentWorkspaceUseCase } from '@/modules/document-engine/application/use-cases/StartDocumentWorkspaceUseCase'
import { GenerateDocumentInstanceUseCase } from '@/modules/document-engine/application/use-cases/GenerateDocumentInstanceUseCase'
import { GenerateDocumentUseCase } from '@/modules/document-engine/application/use-cases/GenerateDocumentUseCase'
import { Ok } from '@/core/result/Result'
import { getTenantTransactionContext } from '@/core/context/RequestContext'

const mockJobDispatcherLocal = {
  dispatchTenant: vi.fn().mockResolvedValue(undefined),
  dispatch: vi.fn().mockResolvedValue(undefined),
}

const mockGenerateDocumentUseCase = {
  execute: vi.fn().mockResolvedValue(Ok({})),
}

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}))

vi.mock('@/infrastructure/di/Container', () => ({
  jobDispatcher: mockJobDispatcherLocal,
  Container: {
    jobDispatcher: mockJobDispatcherLocal,
  },
  generateDocumentUseCase: mockGenerateDocumentUseCase,
}))

describe('Document Engine - Robust Tenant Context Resolution', () => {
  let mockInstanceRepo: any
  let mockTemplateRepo: any
  let mockResolverRegistry: any
  let mockResolver: any
  let mockJobDispatcher: any

  beforeEach(() => {
    vi.restoreAllMocks()
    mockJobDispatcherLocal.dispatchTenant.mockClear()
    mockJobDispatcherLocal.dispatch.mockClear()
    mockGenerateDocumentUseCase.execute.mockClear()

    mockResolver = {
      resolve: vi.fn().mockResolvedValue({
        fields: { plot_no: '101' },
        tables: {},
      }),
    }

    mockResolverRegistry = {
      getResolver: vi.fn().mockReturnValue(mockResolver),
    }

    mockInstanceRepo = {
      findLatestByTemplateAndApplication: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
      addAuditLog: vi.fn().mockResolvedValue({}),
      claimForGeneration: vi.fn().mockResolvedValue({ claimed: true }),
      rollbackGenerationClaim: vi.fn().mockResolvedValue({}),
    }

    mockTemplateRepo = {
      findByCode: vi.fn().mockResolvedValue({
        template_code: 'FORM_XXII',
        template_name: 'Form XXII',
        storage_path: 'templates/form_xxii.docx',
      }),
      findSignatureRules: vi.fn().mockResolvedValue([
        {
          id: 'rule-1',
          sig_permission: 'land_clerk',
          role: 'land_clerk',
          placeholders: ['sig1'],
          is_required: true,
          display_order: 1,
        },
      ]),
    }

    mockJobDispatcher = {
      dispatchTenant: vi.fn().mockResolvedValue(undefined),
      dispatch: vi.fn().mockResolvedValue(undefined),
    }
  })

  describe('StartDocumentWorkspaceUseCase', () => {
    it('creates a new workspace instance cleanly without active request context', async () => {
      // Ensure no active tenant context
      expect(getTenantTransactionContext()).toBeUndefined()

      mockInstanceRepo.findLatestByTemplateAndApplication.mockResolvedValue(null)
      mockInstanceRepo.create.mockResolvedValue({
        document_instance_id: 'inst-new-1',
        template_code: 'FORM_XXII',
        application_id: 'prop-123',
        status: 'DRAFT',
      })
      mockInstanceRepo.findById.mockResolvedValue({
        document_instance_id: 'inst-new-1',
        template_code: 'FORM_XXII',
        application_id: 'prop-123',
        status: 'DRAFT',
      })

      const useCase = new StartDocumentWorkspaceUseCase(
        mockInstanceRepo,
        mockTemplateRepo,
        mockResolverRegistry
      )

      const result = await useCase.execute({
        templateCode: 'FORM_XXII',
        applicationId: 'prop-123',
        userId: 'usr-456',
        tenantId: 'CUSTOM_TENANT',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value).toBeDefined()

      // Verify that instance was created
      expect(mockInstanceRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          template_code: 'FORM_XXII',
          application_id: 'prop-123',
          status: 'DRAFT',
        })
      )

      // Verify audit log was recorded
      expect(mockInstanceRepo.addAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'WORKSPACE_CREATED',
          user_id: 'usr-456',
        })
      )

      // Verify new workspace queues background generation instead of blocking inline (M2-2)
      expect(mockInstanceRepo.update).toHaveBeenCalledWith(
        'inst-new-1',
        expect.objectContaining({ status: 'QUEUED' })
      )
      expect(mockJobDispatcherLocal.dispatchTenant).toHaveBeenCalledWith(
        'generateDocument',
        { instanceId: 'inst-new-1' },
        expect.objectContaining({ tenant_id: 'CUSTOM_TENANT', access_mode: 'worker' })
      )
      expect(mockGenerateDocumentUseCase.execute).not.toHaveBeenCalled()
    })

    it('falls back to DEFAULT_TENANT when tenantId is not provided', async () => {
      expect(getTenantTransactionContext()).toBeUndefined()

      mockInstanceRepo.findLatestByTemplateAndApplication.mockResolvedValue(null)
      mockInstanceRepo.create.mockResolvedValue({
        document_instance_id: 'inst-new-2',
        template_code: 'FORM_XXII',
        application_id: 'prop-789',
        status: 'DRAFT',
      })
      mockInstanceRepo.findById.mockResolvedValue({
        document_instance_id: 'inst-new-2',
        template_code: 'FORM_XXII',
        application_id: 'prop-789',
        status: 'DRAFT',
      })

      const useCase = new StartDocumentWorkspaceUseCase(
        mockInstanceRepo,
        mockTemplateRepo,
        mockResolverRegistry
      )

      const result = await useCase.execute({
        templateCode: 'FORM_XXII',
        applicationId: 'prop-789',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value?.document_instance_id).toBe('inst-new-2')
    })

    it('refreshes draft instance and dispatches generateDocument without throwing error', async () => {
      mockInstanceRepo.findLatestByTemplateAndApplication.mockResolvedValue({
        document_instance_id: 'inst-draft-1',
        template_code: 'FORM_XXII',
        application_id: 'prop-123',
        status: 'DRAFT',
        form_data: {},
      })
      mockInstanceRepo.findById.mockResolvedValue({
        document_instance_id: 'inst-draft-1',
        template_code: 'FORM_XXII',
        application_id: 'prop-123',
        status: 'QUEUED',
      })

      const useCase = new StartDocumentWorkspaceUseCase(
        mockInstanceRepo,
        mockTemplateRepo,
        mockResolverRegistry
      )

      const result = await useCase.execute({
        templateCode: 'FORM_XXII',
        applicationId: 'prop-123',
        tenantId: 'TENANT_A',
      })

      expect(result.isSuccess).toBe(true)
      expect(mockInstanceRepo.update).toHaveBeenCalledWith(
        'inst-draft-1',
        expect.objectContaining({ status: 'QUEUED' })
      )
    })
  })

  describe('GenerateDocumentInstanceUseCase', () => {
    it('dispatches generateDocument job with synthesized tenant context when called without active context', async () => {
      expect(getTenantTransactionContext()).toBeUndefined()

      const useCase = new GenerateDocumentInstanceUseCase(
        mockInstanceRepo,
        mockJobDispatcher
      )

      const result = await useCase.execute({
        instanceId: 'inst-claim-1',
        tenantId: 'TEST_TENANT',
        userId: 'test-user',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value?.status).toBe('QUEUED')
      expect(mockJobDispatcher.dispatchTenant).toHaveBeenCalledWith(
        'generateDocument',
        { instanceId: 'inst-claim-1' },
        expect.objectContaining({
          tenant_id: 'TEST_TENANT',
          user_id: 'test-user',
          access_mode: 'worker',
        })
      )
    })

    it('returns Fail when instanceId is missing', async () => {
      const useCase = new GenerateDocumentInstanceUseCase(
        mockInstanceRepo,
        mockJobDispatcher
      )

      const result = await useCase.execute({
        instanceId: '',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('instanceId is required')
    })
  })
})
