import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrepareFileDownloadUseCase } from '@/modules/file-management/application/use-cases/PrepareFileDownloadUseCase'
import { GeneratedDocumentChecklistAdapter } from '@/core/checklist/services/GeneratedDocumentChecklistAdapter'
import { DocumentFingerprintService } from '@/modules/document-engine/domain/services/DocumentFingerprintService'
import { PdfService } from '@/lib/engines'
import { Ok } from '@/core/result/Result'

vi.mock('@/core/document-requirement/DocumentSignatureRequirementResolver', () => ({
  documentSignatureRequirementResolver: {
    resolve: vi.fn().mockResolvedValue({
      allCurrentStageSatisfied: true,
      hasSignatureRules: false,
      completedCount: 0,
      totalRequired: 0,
      fullyCompleted: true,
    }),
  },
}))

describe('Document Workspace Generation & Preview Fix Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('PrepareFileDownloadUseCase — pdf_file_id Reuse Gate', () => {
    it('serves pre-baked PDF via docInstance.pdf_file_id without calling PdfService.convertToPdf', async () => {
      const mockDownloadUseCase = {
        execute: vi.fn().mockImplementation(async ({ fileId }) => {
          if (fileId === 'docx-123') {
            return Ok({
              buffer: Buffer.from('fake-docx-buffer'),
              mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              originalName: 'FORM_II_app-1.docx',
            })
          }
          if (fileId === 'pdf-456') {
            return Ok({
              buffer: Buffer.from('prebaked-pdf-buffer'),
              mimeType: 'application/pdf',
              originalName: 'FORM_II_app-1.pdf',
            })
          }
          return Ok({ buffer: Buffer.from(''), mimeType: 'text/plain', originalName: 'unknown' })
        }),
      }

      const mockDocInstanceRepo = {
        findByFileId: vi.fn().mockResolvedValue({
          document_instance_id: 'inst-1',
          generated_docx_path: 'docx-123',
          pdf_file_id: 'pdf-456',
          status: 'COMPLETED',
        }),
      }

      const convertSpy = vi.spyOn(PdfService, 'convertToPdf')

      const useCase = new PrepareFileDownloadUseCase(mockDownloadUseCase as any, mockDocInstanceRepo as any)

      const result = await useCase.execute({
        fileId: 'docx-123',
        user: { id: 'user-1', name: 'Officer', roles: ['admin'], permissions: ['*'] },
        isPreview: true,
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.mimeType).toBe('application/pdf')
      expect(result.value!.buffer.toString()).toBe('prebaked-pdf-buffer')
      expect(convertSpy).not.toHaveBeenCalled()
    })
  })

  describe('GeneratedDocumentChecklistAdapter — READY and COMPLETED Status Gates', () => {
    it('evaluates READY pdf_status as complete with matching fingerprint', async () => {
      const mockDocRepo = {
        findLatestByTemplateAndApplication: vi.fn().mockResolvedValue({
          document_instance_id: 'inst-ready',
          template_code: 'FORM_VII',
          application_id: 'app-777',
          generated_docx_path: 'docx-file-777',
          pdf_file_id: 'pdf-file-777',
          pdf_status: 'READY',
          status: 'COMPLETED',
          final_fields_json: { Colliery: 'Colliery A' },
          resolver_tables_json: {},
          pdf_fingerprint: '',
        }),
      }

      const storedFp = DocumentFingerprintService.computeFingerprint({
        templateCode: 'FORM_VII',
        templateVerHash: '',
        formData: undefined,
        signatureData: undefined,
        reviewData: undefined,
        status: 'COMPLETED',
        resolverPayloadHash: DocumentFingerprintService.computeResolverPayloadHash({
          fields: { Colliery: 'Colliery A' },
          tables: {},
        }),
      })

      mockDocRepo.findLatestByTemplateAndApplication.mockResolvedValueOnce({
        document_instance_id: 'inst-ready',
        template_code: 'FORM_VII',
        application_id: 'app-777',
        generated_docx_path: 'docx-file-777',
        pdf_file_id: 'pdf-file-777',
        pdf_status: 'READY',
        status: 'COMPLETED',
        final_fields_json: { Colliery: 'Colliery A' },
        resolver_tables_json: {},
        pdf_fingerprint: storedFp,
      })

      const mockChecklistRepo = {
        findRulesByModule: vi.fn().mockResolvedValue([]),
        findSubmissions: vi.fn().mockResolvedValue([]),
        findSubmission: vi.fn().mockResolvedValue(null),
        upsertSubmission: vi.fn().mockResolvedValue({} as any),
      }

      const adapter = new GeneratedDocumentChecklistAdapter(mockDocRepo as any, mockChecklistRepo as any)

      const rule = {
        id: 'chk_form_vii',
        chk_code: 'FORM_VII',
        input_schema: {
          template_code: 'FORM_VII',
          completion_steps: ['GENERATE'],
          auto_complete_on_final: true,
        },
      }

      const statusResult = await adapter.resolveStatus(
        rule,
        'acq_land_schedule',
        'app-777',
        null,
        ['*'],
        'Drafting'
      )

      expect(statusResult.status).toBe('complete')
      expect(statusResult.generatedDocInfo.status).toBe('COMPLETED')
      expect(statusResult.newlySubmitted).toBe(true)
    })
  })
})
