import type { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import type { IFileRepository } from '@/modules/file-management/domain/repositories/IFileRepository'
import type { StorageProvider } from '@/modules/file-management/storage/StorageProvider'
import type {
  IMissingFileRecoveryService,
  RecoveredFileDownload,
} from '@/modules/file-management/application/services/IMissingFileRecoveryService'
import type {
  DocumentFileMetadata,
  IDocumentFileMetadataLookup,
} from '@/modules/file-management/application/services/IDocumentFileMetadataLookup'

export class DocumentFileRecoveryService implements
  IMissingFileRecoveryService,
  IDocumentFileMetadataLookup
{
  constructor(
    private readonly documentInstanceRepository: Pick<IDocumentInstanceRepository, 'findByFileId'>,
    private readonly fileRepository: IFileRepository,
    private readonly storage: StorageProvider
  ) {}

  async findByFileId(fileId: string): Promise<DocumentFileMetadata | null> {
    const instance = await this.documentInstanceRepository.findByFileId(fileId)
    if (!instance) return null

    return {
      pdf_file_id: instance.pdf_file_id,
      generated_pdf_id: instance.generated_pdf_id,
      generated_pdf_path: instance.generated_pdf_path,
      status: instance.status,
      resolver_version: instance.resolver_version,
    }
  }

  async recoverMissingFile(fileId: string): Promise<RecoveredFileDownload | null> {
    try {
      const instance = await this.documentInstanceRepository.findByFileId(fileId)
      if (!instance) return null

      const isGeneratedPdf =
        instance.generated_pdf_id === fileId || instance.pdf_file_id === fileId
      const isGeneratedDocx =
        instance.generated_docx_id === fileId || instance.generated_docx_path === fileId
      if (!isGeneratedPdf && !isGeneratedDocx) return null

      const { runLeasedDocumentGenerationUseCase } = await import('@/infrastructure/di/modules/document-engine.di')
      const genResult = await runLeasedDocumentGenerationUseCase.execute({
        instanceId: instance.document_instance_id,
        allowRegeneration: true,
      })

      if (genResult.isFailure) {
        throw new Error(String(genResult.error))
      }
      if (genResult.value.status === 'BUSY') {
        throw new Error(`Document generation is already in progress for ${instance.document_instance_id}`)
      }
      if (genResult.value.status !== 'COMPLETED') return null

      const regeneratedFileId = isGeneratedPdf
        ? genResult.value.pdfFileId
        : genResult.value.fileId
      if (!regeneratedFileId) return null

      const freshFile = await this.fileRepository.findById(regeneratedFileId)
      if (!freshFile) return null

      const buffer = await this.storage.download(
        freshFile.activeVersion.storagePath,
        freshFile.activeVersion.bucket || undefined
      )

      return {
        buffer,
        mimeType: freshFile.activeVersion.mimeType,
        originalName: freshFile.file.originalName,
      }
    } catch (error) {
      console.error('Auto-regeneration of missing physical file failed:', error)
      throw error
    }
  }
}
