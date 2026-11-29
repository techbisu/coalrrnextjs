import { describe, it, expect, vi, afterEach } from 'vitest'
import { DocumentAttestationService } from '@/modules/document-engine/application/services/DocumentAttestationService'

describe('DocumentAttestationService', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })
  it('returns allSigned: true when no pending document instances exist', async () => {
    const mockPrisma = {
      document_instance: {
        findMany: vi.fn(async () => []),
      },
    }

    const service = new DocumentAttestationService(mockPrisma)
    const result = await service.verifyRequiredSignatures('app-101')

    expect(result.allSigned).toBe(true)
    expect(result.unsignedCount).toBe(0)
    expect(result.pendingDocuments).toEqual([])
    expect(mockPrisma.document_instance.findMany).toHaveBeenCalledWith({
      where: {
        application_id: 'app-101',
        status: { in: ['DRAFT', 'PENDING_SIGNATURE'] },
      },
      select: {
        document_instance_id: true,
        template_code: true,
        status: true,
        document_template: {
          select: {
            template_name: true,
          },
        },
      },
    })
  })

  it('selects document_instance_id and maps template_name when available', async () => {
    const mockPrisma = {
      document_instance: {
        findMany: vi.fn(async () => [
          {
            document_instance_id: 'doc-inst-1',
            template_code: 'FORM_IV_POSSESSION_CERT',
            status: 'PENDING_SIGNATURE',
            document_template: {
              template_name: 'Form-IV Possession Certificate',
            },
          },
        ]),
      },
    }

    const service = new DocumentAttestationService(mockPrisma)
    const result = await service.verifyRequiredSignatures('app-101')

    expect(result.allSigned).toBe(false)
    expect(result.unsignedCount).toBe(1)
    expect(result.pendingDocuments).toEqual(['Form-IV Possession Certificate'])
    expect(result.metadata).toEqual({ unsignedCount: 1 })
  })

  it('falls back to template_code when template_name is not present', async () => {
    const mockPrisma = {
      document_instance: {
        findMany: vi.fn(async () => [
          {
            document_instance_id: 'doc-inst-2',
            template_code: 'OFFER_OF_APPOINTMENT',
            status: 'DRAFT',
            document_template: null,
          },
        ]),
      },
    }

    const service = new DocumentAttestationService(mockPrisma)
    const result = await service.verifyRequiredSignatures('app-102')

    expect(result.allSigned).toBe(false)
    expect(result.unsignedCount).toBe(1)
    expect(result.pendingDocuments).toEqual(['OFFER_OF_APPOINTMENT'])
  })

  it('falls back to document_instance_id when template_code is empty', async () => {
    const mockPrisma = {
      document_instance: {
        findMany: vi.fn(async () => [
          {
            document_instance_id: 'inst-custom-uuid-333',
            template_code: '',
            status: 'DRAFT',
            document_template: null,
          },
        ]),
      },
    }

    const service = new DocumentAttestationService(mockPrisma)
    const result = await service.verifyRequiredSignatures('app-103')

    expect(result.allSigned).toBe(false)
    expect(result.unsignedCount).toBe(1)
    expect(result.pendingDocuments).toEqual(['inst-custom-uuid-333'])
  })

  it('supports transactional client tx passed into verifyRequiredSignatures', async () => {
    const mockTx = {
      document_instance: {
        findMany: vi.fn(async () => [
          {
            document_instance_id: 'doc-tx-1',
            template_code: 'FORM_XXII',
            status: 'PENDING_SIGNATURE',
            document_template: { template_name: 'Form-XXII Notice' },
          },
        ]),
      },
    }

    const service = new DocumentAttestationService()
    const result = await service.verifyRequiredSignatures('app-tx-99', 'NextStage', mockTx)

    expect(result.allSigned).toBe(false)
    expect(result.unsignedCount).toBe(1)
    expect(result.pendingDocuments).toEqual(['Form-XXII Notice'])
    expect(mockTx.document_instance.findMany).toHaveBeenCalled()
  })

  it('provides hasPendingAttestation helper returning boolean', async () => {
    const mockPrismaPending = {
      document_instance: {
        findMany: vi.fn(async () => [
          {
            document_instance_id: 'doc-1',
            template_code: 'DOC_1',
            status: 'DRAFT',
          },
        ]),
      },
    }
    const service1 = new DocumentAttestationService(mockPrismaPending)
    const hasPending = await service1.hasPendingAttestation('app-1')
    expect(hasPending).toBe(true)

    const mockPrismaClear = {
      document_instance: {
        findMany: vi.fn(async () => []),
      },
    }
    const service2 = new DocumentAttestationService(mockPrismaClear)
    const hasNoPending = await service2.hasPendingAttestation('app-2')
    expect(hasNoPending).toBe(false)
  })

  it('provides checkDocumentAttestation alias returning DocumentAttestationResult', async () => {
    const mockPrisma = {
      document_instance: {
        findMany: vi.fn(async () => [
          {
            document_instance_id: 'doc-alias-1',
            template_code: 'DOC_ALIAS',
            status: 'DRAFT',
            document_template: { template_name: 'Document Alias Form' },
          },
        ]),
      },
    }
    const service = new DocumentAttestationService(mockPrisma)
    const result = await service.checkDocumentAttestation('app-alias')

    expect(result.allSigned).toBe(false)
    expect(result.unsignedCount).toBe(1)
    expect(result.pendingDocuments).toEqual(['Document Alias Form'])
  })

  it('handles database errors gracefully and returns descriptive error reason', async () => {
    const mockPrisma = {
      document_instance: {
        findMany: vi.fn(async () => {
          throw new Error('Connection lost')
        }),
      },
    }

    const service = new DocumentAttestationService(mockPrisma)
    const result = await service.verifyRequiredSignatures('app-err')

    expect(result.allSigned).toBe(false)
    expect(result.unsignedCount).toBe(1)
    expect(result.pendingDocuments[0]).toContain('Document attestation error: Connection lost')
  })

  it('fails closed in production when edge signatures are required and document_instance is missing (M2-5)', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const service = new DocumentAttestationService({})
    const result = await service.verifyRequiredSignatures('app-prod-1', [
      { templateCode: 'FORM_XXI', stage: 'AreaVetting' },
    ])

    expect(result.allSigned).toBe(false)
    expect(result.unsignedCount).toBe(1)
    expect(result.pendingDocuments).toEqual(['DOCUMENT_REPOSITORY_UNAVAILABLE'])
    expect(result.reason).toContain('DOCUMENT_REPOSITORY_UNAVAILABLE')
  })

  it('fails closed in staging (APP_ENV=staging) when fallback document_instance is missing (M2-5)', async () => {
    vi.stubEnv('APP_ENV', 'staging')
    const service = new DocumentAttestationService({})
    const result = await service.verifyRequiredSignatures('app-stage-1')

    expect(result.allSigned).toBe(false)
    expect(result.unsignedCount).toBe(1)
    expect(result.pendingDocuments).toEqual(['DOCUMENT_REPOSITORY_UNAVAILABLE'])
    expect(result.reason).toContain('DOCUMENT_REPOSITORY_UNAVAILABLE')
  })

  it('allows mock fallback only in development/test when document_instance is absent (M2-5)', async () => {
    vi.stubEnv('NODE_ENV', 'test')
    vi.stubEnv('APP_ENV', '')
    const service = new DocumentAttestationService({})
    const result = await service.verifyRequiredSignatures('app-test-1', [
      { templateCode: 'FORM_XXI', stage: 'AreaVetting' },
    ])

    expect(result.allSigned).toBe(true)
    expect(result.unsignedCount).toBe(0)
    expect(result.pendingDocuments).toEqual([])
  })
})
