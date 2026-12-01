import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Ok } from '@/core/result/Result'
import type { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import type { IFileRepository } from '@/modules/file-management/domain/repositories/IFileRepository'
import type { StorageProvider } from '@/modules/file-management/storage/StorageProvider'

const { runLeasedGeneration } = vi.hoisted(() => ({
  runLeasedGeneration: vi.fn(),
}))

vi.mock('@/infrastructure/di/modules/document-engine.di', () => ({
  runLeasedDocumentGenerationUseCase: { execute: runLeasedGeneration },
}))

import { DocumentFileRecoveryService } from '@/infrastructure/services/DocumentFileRecoveryService'

describe('DocumentFileRecoveryService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    runLeasedGeneration.mockResolvedValue(Ok({
      status: 'COMPLETED',
      fileId: 'new-docx',
      pdfFileId: 'new-pdf',
    }))
  })

  it.each([
    {
      fileId: 'legacy-pdf',
      regeneratedFileId: 'new-pdf',
      generated_pdf_id: 'legacy-pdf',
      generated_docx_id: 'legacy-docx',
      pdf_file_id: 'canonical-pdf',
      generated_docx_path: 'canonical-docx',
      mimeType: 'application/pdf',
      storagePath: 'regenerated.pdf',
    },
    {
      fileId: 'legacy-docx',
      regeneratedFileId: 'new-docx',
      generated_pdf_id: 'legacy-pdf',
      generated_docx_id: 'legacy-docx',
      pdf_file_id: 'canonical-pdf',
      generated_docx_path: 'canonical-docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      storagePath: 'regenerated.docx',
    },
    {
      fileId: 'canonical-pdf',
      regeneratedFileId: 'new-pdf',
      generated_pdf_id: 'legacy-pdf',
      generated_docx_id: 'legacy-docx',
      pdf_file_id: 'canonical-pdf',
      generated_docx_path: 'canonical-docx',
      mimeType: 'application/pdf',
      storagePath: 'regenerated.pdf',
    },
    {
      fileId: 'canonical-docx',
      regeneratedFileId: 'new-docx',
      generated_pdf_id: 'legacy-pdf',
      generated_docx_id: 'legacy-docx',
      pdf_file_id: 'canonical-pdf',
      generated_docx_path: 'canonical-docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      storagePath: 'regenerated.docx',
    },
  ])('recovers the matching generated artifact $fileId', async ({
    fileId,
    regeneratedFileId,
    generated_pdf_id,
    generated_docx_id,
    pdf_file_id,
    generated_docx_path,
    mimeType,
    storagePath,
  }) => {
    const documentInstanceRepository = {
      findByFileId: vi.fn().mockResolvedValue({
        document_instance_id: 'instance-1',
        generated_pdf_id,
        generated_docx_id,
        pdf_file_id,
        generated_docx_path,
      }),
    } as unknown as Pick<IDocumentInstanceRepository, 'findByFileId'>
    const fileRepository = {
      findById: vi.fn().mockResolvedValue({
        file: { originalName: 'form' },
        activeVersion: {
          storagePath,
          bucket: null,
          mimeType,
        },
      }),
    } as unknown as IFileRepository
    const storage: StorageProvider = {
      name: 'test',
      upload: vi.fn(),
      download: vi.fn().mockResolvedValue(Buffer.from('regenerated')),
      delete: vi.fn(),
      getSignedUrl: vi.fn(),
    }

    const service = new DocumentFileRecoveryService(documentInstanceRepository, fileRepository, storage)
    const result = await service.recoverMissingFile(fileId)

    expect(result).toEqual({
      buffer: Buffer.from('regenerated'),
      mimeType,
      originalName: 'form',
    })
    expect(runLeasedGeneration).toHaveBeenCalledWith({
      instanceId: 'instance-1',
      allowRegeneration: true,
    })
    expect(fileRepository.findById).toHaveBeenCalledWith(regeneratedFileId)
    expect(storage.download).toHaveBeenCalledWith(storagePath, undefined)
  })

  it('exposes only the document metadata needed for download preparation', async () => {
    const documentInstanceRepository = {
      findByFileId: vi.fn().mockResolvedValue({
        document_instance_id: 'instance-1',
        pdf_file_id: 'pdf-1',
        generated_pdf_id: 'generated-pdf-1',
        generated_pdf_path: 'pdf-path-1',
        status: 'COMPLETED',
        resolver_version: 'resolver-1',
      }),
    } as unknown as Pick<IDocumentInstanceRepository, 'findByFileId'>
    const fileRepository = { findById: vi.fn() } as unknown as IFileRepository
    const storage = {
      name: 'test',
      upload: vi.fn(),
      download: vi.fn(),
      delete: vi.fn(),
      getSignedUrl: vi.fn(),
    } as StorageProvider

    const service = new DocumentFileRecoveryService(documentInstanceRepository, fileRepository, storage)

    await expect(service.findByFileId('pdf-1')).resolves.toEqual({
      pdf_file_id: 'pdf-1',
      generated_pdf_id: 'generated-pdf-1',
      generated_pdf_path: 'pdf-path-1',
      status: 'COMPLETED',
      resolver_version: 'resolver-1',
    })
  })

  it('does not regenerate a file that is not a recorded PDF or DOCX artifact', async () => {
    const documentInstanceRepository = {
      findByFileId: vi.fn().mockResolvedValue({
        document_instance_id: 'instance-1',
        generated_pdf_id: 'another-legacy-pdf',
        generated_docx_id: 'another-legacy-docx',
        pdf_file_id: 'another-canonical-pdf',
        generated_docx_path: 'another-canonical-docx',
      }),
    } as unknown as Pick<IDocumentInstanceRepository, 'findByFileId'>
    const fileRepository = { findById: vi.fn() } as unknown as IFileRepository
    const storage = {
      name: 'test',
      upload: vi.fn(),
      download: vi.fn(),
      delete: vi.fn(),
      getSignedUrl: vi.fn(),
    } as StorageProvider

    const service = new DocumentFileRecoveryService(documentInstanceRepository, fileRepository, storage)
    const result = await service.recoverMissingFile('attachment-1')

    expect(result).toBeNull()
    expect(runLeasedGeneration).not.toHaveBeenCalled()
    expect(fileRepository.findById).not.toHaveBeenCalled()
  })
})
