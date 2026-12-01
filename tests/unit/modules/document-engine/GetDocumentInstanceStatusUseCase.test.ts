import { describe, expect, it, vi } from 'vitest'
import { GetDocumentInstanceStatusUseCase } from '@/modules/document-engine/application/use-cases/GetDocumentInstanceStatusUseCase'

describe('GetDocumentInstanceStatusUseCase', () => {
  it('returns a status record by a trimmed instance ID', async () => {
    const status = {
      document_instance_id: 'inst-1',
      template_code: 'FORM_XVI',
      status: 'GENERATING',
      generated_docx_path: null,
      pdf_file_id: null,
      pdf_status: 'PENDING',
      signature_data_json: [],
      form_submitted_at: null,
    }
    const repository = { findStatusById: vi.fn().mockResolvedValue(status) }
    const useCase = new GetDocumentInstanceStatusUseCase(repository)

    const result = await useCase.execute({ document_instance_id: ' inst-1 ', application_id: ' app-1 ' })

    expect(repository.findStatusById).toHaveBeenCalledWith('inst-1', 'app-1')
    expect(result.isSuccess).toBe(true)
    if (result.isSuccess) {
      expect(result.value).toEqual(status)
    }
  })

  it('returns a not-found failure for unknown instances', async () => {
    const repository = { findStatusById: vi.fn().mockResolvedValue(null) }
    const useCase = new GetDocumentInstanceStatusUseCase(repository)

    const result = await useCase.execute({ document_instance_id: 'unknown', application_id: 'app-1' })

    expect(result.isFailure).toBe(true)
    if (result.isFailure) {
      expect(result.error).toBe('error.document_instance_not_found')
    }
  })
})
