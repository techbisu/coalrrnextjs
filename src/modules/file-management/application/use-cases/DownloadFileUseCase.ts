import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IFileRepository } from '../../domain/repositories/IFileRepository'
import { StorageProvider } from '../../storage/StorageProvider'
import type { JobDispatcherService } from '@/core/jobs/services/JobDispatcherService'
import type {
  IMissingFileRecoveryService,
  RecoveredFileDownload,
} from '../services/IMissingFileRecoveryService'

export interface DownloadFileRequest {
  fileId: string
  versionNumber?: number
  userId?: string
}

export type DownloadFileResponse = RecoveredFileDownload

export class DownloadFileUseCase implements IUseCase<DownloadFileRequest, DownloadFileResponse> {
  constructor(
    private readonly repo: IFileRepository,
    private readonly storage: StorageProvider,
    private readonly missingFileRecoveryService: IMissingFileRecoveryService,
    private readonly jobDispatcher: Pick<JobDispatcherService, 'dispatch'>
  ) {}

  async execute(request: DownloadFileRequest): Promise<Result<DownloadFileResponse>> {
    const existing = await this.repo.findById(request.fileId)
    
    if (!existing) {
      return Fail('File not found')
    }

    // Determine version
    let version = existing.activeVersion
    
    if (request.versionNumber && request.versionNumber !== version.versionNumber) {
      return Fail('Specific version downloading is not fully supported in this implementation yet')
    }

    try {
      let buffer: Buffer
      try {
        buffer = await this.storage.download(version.storagePath, version.bucket || undefined)
      } catch (err: any) {
        // Self-healing: If physical file missing on disk (ENOENT), auto-regenerate document instance
        if (err?.code === 'ENOENT' || String(err?.message || '').includes('ENOENT')) {
          const fileId = existing.file.id
          if (fileId) {
            const recovered = await this.missingFileRecoveryService.recoverMissingFile(fileId)
            if (recovered) {
              return Ok(recovered)
            }
          }
        }
        throw err
      }
      
      await this.jobDispatcher.dispatch('auditLog', {
        type: 'CUSTOM_ACTIVITY',
        payload: {
          activity: `File downloaded securely: ${existing.file.originalName}`,
          userId: request.userId || 'system'
        }
      })

      return Ok({
        buffer,
        mimeType: version.mimeType,
        originalName: existing.file.originalName
      })
    } catch (e: any) {
      return Fail(e.message)
    }
  }
}
