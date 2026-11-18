import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IFileRepository } from '../../domain/repositories/IFileRepository'
import { FileRecord } from '../../domain/entities/FileRecord'
import { normalizeCheckableEntityType } from '@/core/config/module-codes.config'
import { safeParseTags } from '@/shared/utils/file-tags'

export interface LinkFileRequest {
  fileId: string
  entityType: string
  entityId: string
  module?: string
  ownerId: string
  tags?: string[] | string | null
  tag?: string
  attachmentType?: string
}

export class LinkFileUseCase implements IUseCase<LinkFileRequest, FileRecord> {
  constructor(private readonly repo: IFileRepository) {}

  async execute(request: LinkFileRequest): Promise<Result<FileRecord>> {
    const existing = await this.repo.findById(request.fileId)
    
    if (!existing) {
      return Fail('File not found')
    }

    let canonicalEntityType = request.entityType
    try {
      canonicalEntityType = normalizeCheckableEntityType(request.entityType)
    } catch {}

    const existingAttachment = await this.repo.findAttachment(request.fileId, canonicalEntityType, request.entityId)

    if (!existingAttachment) {
      await this.repo.createAttachment({
        fileId: request.fileId,
        entityType: canonicalEntityType,
        entityId: request.entityId,
        module: request.module,
        attachedBy: request.ownerId
      })
    } else if (request.module) {
      await this.repo.appendAttachmentModule(existingAttachment.id, existingAttachment.module || '', request.module)
    }

    // Merge/update tags if tag, tags, or attachmentType are provided
    const rawNewTags = request.tags ?? request.tag ?? request.attachmentType
    if (rawNewTags) {
      const parsedNewTags = safeParseTags(rawNewTags)
      if (parsedNewTags && parsedNewTags.length > 0) {
        const currentTags = existing.file.tags || []
        const merged = Array.from(new Set([...currentTags, ...parsedNewTags]))
        await this.repo.updateTags(request.fileId, JSON.stringify(merged), request.ownerId)
      }
    }

    const { EventBus } = await import('@/core/notifications/EventBus')
    await EventBus.publish({
      event_name: 'FILE_ASSIGNED',
      module: request.module || 'file-management',
      user_id: request.ownerId,
      entity_id: request.entityId,
      data: {
        fileId: request.fileId,
        fileName: existing.file.originalName,
        entityType: canonicalEntityType,
      }
    })

    return Ok(existing.file)
  }
}
