import { FileRecord, FileVersion } from '../entities/FileRecord'

export interface FileAttachmentDetail {
  file_attachment_id: string
  file_id: string
  entity_type: string
  entity_id: string
  module: string | null
  attached_by: string | null
  entry_ts: Date
  file_record: {
    file_id: string
    original_name: string
    owner_id: string | null
    tags: string | null
    is_active: boolean | null
    file_version: Array<{
      file_version_id: string
      version_number: number
      storage_provider: string | null
      storage_path: string | null
      mime_type: string | null
      size_bytes: bigint | null
    }>
  }
}

export interface CreateFileWithAttachmentInput {
  fileRecord: {
    fileId: string
    originalName: string
    ownerId: string
    tags: string | null
  }
  fileVersion: {
    versionId: string
    fileId: string
    versionNumber?: number
    storageProvider?: string
    storagePath: string
    mimeType: string
    extension: string
    sizeBytes: bigint
  }
  attachment: {
    attachmentId: string
    fileId: string
    entityType: string
    entityId: string
    module?: string
    attachedBy: string
  }
}

export interface IFileRepository {
  findByChecksum(checksum: string): Promise<{ file: FileRecord, activeVersionNumber: number } | null>
  findById(id: string): Promise<{ file: FileRecord, activeVersion: FileVersion } | null>
  create(file: FileRecord, version: FileVersion): Promise<void>
  updateChecksum(id: string, checksum: string): Promise<void>
  addVersion(version: FileVersion): Promise<void>
  softDelete(id: string): Promise<void>
  findAttachment(fileId: string, entityType: string, entityId: string): Promise<{ id: string, module: string | null } | null>
  createAttachment(params: { fileId: string, entityType: string, entityId: string, module?: string, attachedBy: string }): Promise<void>
  appendAttachmentModule(attachmentId: string, currentModules: string, newModule: string): Promise<void>
  findAttachmentsByEntity(entityType: string, entityId: string): Promise<FileAttachmentDetail[]>
  createAttachmentBatch(attachments: Array<{ fileId: string, entityType: string, entityId: string, module?: string, attachedBy: string }>): Promise<number>
  createFileWithAttachment(params: CreateFileWithAttachmentInput): Promise<{ attachmentId: string; fileId: string; versionId: string }>
  findAttachmentById(attachmentId: string): Promise<{ file_attachment_id: string; entity_type: string; entity_id: string; file_id: string } | null>
  deleteAttachment(attachmentId: string): Promise<void>
  updateTags(fileId: string, tags: string | null, updatedBy?: string): Promise<{ file_id: string; tags: string | null }>
  searchActiveFiles(query?: string, take?: number): Promise<any[]>
}
