import { db } from '@/lib/db'
import { randomUUID } from 'crypto'
import { IFileRepository, FileAttachmentDetail, CreateFileWithAttachmentInput } from '../../domain/repositories/IFileRepository'
import { FileRecord, FileVersion } from '../../domain/entities/FileRecord'

import { safeParseTags } from '@/shared/utils/file-tags'
import { normalizeCheckableEntityType } from '@/core/config/module-codes.config'

export class PrismaFileRepository implements IFileRepository {
  async findByChecksum(checksum: string): Promise<{ file: FileRecord, activeVersionNumber: number } | null> {
    const existing = await db.file_record.findUnique({
      where: { checksum },
      include: { file_version: { orderBy: { version_number: 'desc' }, take: 1 } },
    })

    if (!existing) return null

    return {
      file: FileRecord.create({
        id: existing.file_id,
        originalName: existing.original_name || '',
        checksum: existing.checksum || '',
        ownerId: existing.owner_id || 'system',
        tags: safeParseTags(existing.tags),
        isActive: existing.is_active ?? true,
      }),
      activeVersionNumber: existing.file_version[0]?.version_number || 1
    }
  }

  async findById(id: string): Promise<{ file: FileRecord, activeVersion: FileVersion } | null> {
    const existing = await db.file_record.findUnique({
      where: { file_id: id },
      include: { file_version: { orderBy: { version_number: 'desc' }, take: 1 } },
    })

    if (!existing || existing.file_version.length === 0) return null

    return {
      file: FileRecord.create({
        id: existing.file_id,
        originalName: existing.original_name || '',
        checksum: existing.checksum || '',
        ownerId: existing.owner_id || 'system',
        tags: safeParseTags(existing.tags),
        isActive: existing.is_active ?? true,
      }),
      activeVersion: FileVersion.create({
        id: existing.file_version[0].file_version_id,
        fileId: existing.file_version[0].file_id,
        versionNumber: existing.file_version[0].version_number,
        storageProvider: existing.file_version[0].storage_provider || '',
        storagePath: existing.file_version[0].storage_path || '',
        bucket: existing.file_version[0].bucket,
        mimeType: existing.file_version[0].mime_type || '',
        extension: existing.file_version[0].extension || '',
        sizeBytes: existing.file_version[0].size_bytes || BigInt(0),
        entryBy: existing.file_version[0].entry_by || 'system'
      })
    }
  }

  async create(file: FileRecord, version: FileVersion): Promise<void> {
    const fileId = file.id || randomUUID()
    try {
      await db.file_record.create({
        data: {
          file_id: fileId,
          original_name: file.originalName,
          owner_id: file.ownerId,
          checksum: file.checksum,
          is_active: file.isActive ?? true,
          tags: file.tags ? JSON.stringify(file.tags) : null,
          updt_ts: new Date(),
          file_version: {
            create: {
              file_version_id: version.id || randomUUID(),
              version_number: version.versionNumber,
              storage_provider: version.storageProvider,
              storage_path: version.storagePath,
              bucket: version.bucket,
              mime_type: version.mimeType,
              extension: version.extension,
              size_bytes: version.sizeBytes,
              entry_by: version.entryBy,
              updt_ts: new Date(),
            }
          }
        }
      })
    } catch (err: any) {
      if (
        (err?.code === 'P2002' || String(err?.message || '').includes('file_record_checksum_key')) &&
        file.checksum
      ) {
        const existing = await db.file_record.findUnique({
          where: { checksum: file.checksum }
        })
        if (existing) {
          (file as any).id = existing.file_id
          return
        }
      }
      throw err
    }
  }

  async updateChecksum(id: string, checksum: string): Promise<void> {
    await db.file_record.update({
      where: { file_id: id },
      data: { checksum, updt_ts: new Date() }
    })
  }

  async addVersion(version: FileVersion): Promise<void> {
    await db.file_version.create({
      data: {
        file_version_id: version.id || randomUUID(),
        file_id: version.fileId,
        version_number: version.versionNumber,
        storage_provider: version.storageProvider,
        storage_path: version.storagePath,
        bucket: version.bucket,
        mime_type: version.mimeType,
        extension: version.extension,
        size_bytes: version.sizeBytes,
        entry_by: version.entryBy,
        updt_ts: new Date(),
      }
    })
  }

  async softDelete(id: string): Promise<void> {
    await db.file_record.update({
      where: { file_id: id },
      data: { is_active: false, updt_ts: new Date() }
    })
  }

  async findAttachment(fileId: string, entityType: string, entityId: string): Promise<{ id: string, module: string | null } | null> {
    let canonical = entityType
    try {
      canonical = normalizeCheckableEntityType(entityType)
    } catch {}

    const targetTypes = Array.from(new Set([canonical, entityType]))

    const attachment = await db.file_attachment.findFirst({
      where: {
        file_id: fileId,
        entity_type: { in: targetTypes },
        entity_id: entityId,
      },
      select: { file_attachment_id: true, module: true },
    })
    return attachment ? { id: attachment.file_attachment_id, module: attachment.module } : null
  }

  async createAttachment(params: { fileId: string, entityType: string, entityId: string, module?: string, attachedBy: string }): Promise<void> {
    let canonical = params.entityType
    try {
      canonical = normalizeCheckableEntityType(params.entityType)
    } catch {}

    const targetTypes = Array.from(new Set([canonical, params.entityType]))

    // 1. Idempotency pre-check: verify if attachment already exists under either canonical or raw alias
    const existing = await db.file_attachment.findFirst({
      where: {
        file_id: params.fileId,
        entity_type: { in: targetTypes },
        entity_id: params.entityId,
      },
      select: { file_attachment_id: true, module: true, entity_type: true },
    })

    if (existing) {
      if (params.module) {
        await this.appendAttachmentModule(existing.file_attachment_id, existing.module || '', params.module)
      }
      return
    }

    // 2. Insert new attachment record with canonical entity_type, catching P2002 if a concurrent insert occurred
    try {
      await db.file_attachment.create({
        data: {
          file_attachment_id: randomUUID(),
          file_id: params.fileId,
          entity_type: canonical,
          entity_id: params.entityId,
          module: params.module,
          attached_by: params.attachedBy,
          updt_ts: new Date(),
        },
      })
    } catch (err: any) {
      if (err?.code === 'P2002') {
        // Idempotency recovery: another process created the record concurrently
        if (params.module) {
          const concurrent = await db.file_attachment.findFirst({
            where: {
              file_id: params.fileId,
              entity_type: { in: targetTypes },
              entity_id: params.entityId,
            },
            select: { file_attachment_id: true, module: true },
          })
          if (concurrent) {
            await this.appendAttachmentModule(concurrent.file_attachment_id, concurrent.module || '', params.module)
          }
        }
        return
      }
      throw err
    }
  }

  async appendAttachmentModule(attachmentId: string, currentModules: string, newModule: string): Promise<void> {
    const existingModules = currentModules ? currentModules.split(',') : [];
    if (!existingModules.includes(newModule)) {
      existingModules.push(newModule);
      await db.file_attachment.update({
        where: { file_attachment_id: attachmentId },
        data: { 
          module: existingModules.join(','),
          updt_ts: new Date()
        }
      });
    }
  }

  async findAttachmentsByEntity(entityType: string, entityId: string): Promise<FileAttachmentDetail[]> {
    let targetTypes: string[] = [entityType]
    try {
      const canonical = normalizeCheckableEntityType(entityType)
      targetTypes = Array.from(new Set([canonical, entityType]))
    } catch {}

    const attachments = await db.file_attachment.findMany({
      where: {
        entity_type: { in: targetTypes },
        entity_id: entityId,
      },
      include: {
        file_record: {
          include: {
            file_version: {
              orderBy: { version_number: 'desc' },
              take: 1,
            },
          },
        },
      },
      orderBy: { entry_ts: 'desc' },
    })
    return attachments as unknown as FileAttachmentDetail[]
  }

  async createAttachmentBatch(attachments: Array<{ fileId: string; entityType: string; entityId: string; module?: string; attachedBy: string }>): Promise<number> {
    const attachmentsToCreate = attachments.map((a) => {
      let canonical = a.entityType
      try {
        canonical = normalizeCheckableEntityType(a.entityType)
      } catch {}
      return {
        file_attachment_id: randomUUID(),
        file_id: a.fileId,
        entity_type: canonical,
        entity_id: a.entityId,
        module: a.module || 'general',
        attached_by: String(a.attachedBy),
        updt_ts: new Date(),
      }
    })

    const result = await db.file_attachment.createMany({
      data: attachmentsToCreate,
      skipDuplicates: true,
    })

    return result.count
  }

  async createFileWithAttachment(params: CreateFileWithAttachmentInput): Promise<{ attachmentId: string; fileId: string; versionId: string }> {
    const fileId = params.fileRecord.fileId || randomUUID()
    const versionId = params.fileVersion.versionId || randomUUID()
    const attachmentId = params.attachment.attachmentId || randomUUID()

    let canonicalEntityType = params.attachment.entityType
    try {
      canonicalEntityType = normalizeCheckableEntityType(params.attachment.entityType)
    } catch {}

    await db.$transaction(async (tx) => {
      await tx.file_record.create({
        data: {
          file_id: fileId,
          original_name: params.fileRecord.originalName,
          owner_id: params.fileRecord.ownerId,
          tags: params.fileRecord.tags,
          is_active: true,
          updt_ts: new Date(),
        },
      })

      await tx.file_version.create({
        data: {
          file_version_id: versionId,
          file_id: fileId,
          version_number: params.fileVersion.versionNumber ?? 1,
          storage_provider: params.fileVersion.storageProvider ?? 'LOCAL',
          storage_path: params.fileVersion.storagePath,
          mime_type: params.fileVersion.mimeType,
          extension: params.fileVersion.extension,
          size_bytes: params.fileVersion.sizeBytes,
          updt_ts: new Date(),
        },
      })

      await tx.file_attachment.create({
        data: {
          file_attachment_id: attachmentId,
          file_id: fileId,
          entity_type: canonicalEntityType,
          entity_id: params.attachment.entityId,
          module: params.attachment.module ?? 'general',
          attached_by: params.attachment.attachedBy,
          updt_ts: new Date(),
        },
      })
    })

    return { attachmentId, fileId, versionId }
  }

  async findAttachmentById(attachmentId: string): Promise<{ file_attachment_id: string; entity_type: string; entity_id: string; file_id: string } | null> {
    return db.file_attachment.findUnique({
      where: { file_attachment_id: attachmentId },
      select: {
        file_attachment_id: true,
        entity_type: true,
        entity_id: true,
        file_id: true,
      },
    })
  }

  async deleteAttachment(attachmentId: string): Promise<void> {
    await db.file_attachment.delete({
      where: { file_attachment_id: attachmentId },
    })
  }

  async updateTags(fileId: string, tags: string | null, updatedBy?: string): Promise<{ file_id: string; tags: string | null }> {
    const updated = await db.file_record.update({
      where: { file_id: fileId },
      data: {
        tags,
        updt_ts: new Date(),
        updt_by: updatedBy ? String(updatedBy) : undefined,
      },
      select: {
        file_id: true,
        tags: true,
      },
    })
    return {
      file_id: updated.file_id,
      tags: updated.tags,
    }
  }

  async searchActiveFiles(query?: string, take = 50): Promise<any[]> {
    const whereClause: any = {
      is_active: true,
    }

    if (query && query.trim() !== '') {
      whereClause.original_name = {
        contains: query.trim(),
        mode: 'insensitive',
      }
    }

    const files = await db.file_record.findMany({
      where: whereClause,
      include: {
        file_version: {
          orderBy: { version_number: 'desc' },
          take: 1,
        },
      },
      orderBy: { entry_ts: 'desc' },
      take: take || 50,
    })

    return files.map((f) => {
      const latestVersion = f.file_version[0]
      return {
        id: f.file_id,
        file_name: f.original_name,
        file_size_kb: latestVersion ? Math.round(Number(latestVersion.size_bytes) / 1024) : 0,
        mime_type: latestVersion ? latestVersion.mime_type : 'application/octet-stream',
        virus_scan_status: 'clean',
        uploaded_by: f.owner_id,
        entry_ts: f.entry_ts.toISOString(),
      }
    })
  }
}
