import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { uploadFileUseCase, linkFileUseCase, Container } from '@/infrastructure/di/Container'
import { CHECKABLE_ENTITY_TYPES, normalizeCheckableEntityType } from '@/core/config/module-codes.config'

type Ctx = { params: Promise<{ entityType: string; entityId: string }> }

/**
 * Maps entityType → module-scoped file workspace permission pair.
 * Pattern: <module>.file.workspace.view / <module>.file.workspace.upload
 */
function resolveFilePermissions(entityType: string): { view: string; upload: string } {
  if (entityType.includes('project')) {
    return { view: 'project.file.workspace.view', upload: 'project.file.workspace.upload' }
  }
  const LAND_SCHEDULE_ALIASES = [CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, 'land-schedule']
  if (entityType.includes('acq') || LAND_SCHEDULE_ALIASES.some(alias => entityType.includes(alias))) {
    return { view: 'acquisition.file.workspace.view', upload: 'acquisition.file.workspace.upload' }
  }
  if (entityType.includes('proposal')) {
    return { view: 'proposal.file.workspace.view', upload: 'proposal.file.workspace.upload' }
  }
  if (entityType.includes('payroll') || entityType.includes('compensation')) {
    return { view: 'payroll.file.workspace.view', upload: 'payroll.file.workspace.upload' }
  }
  // Fallback: require global file workspace access
  return { view: 'file.workspace.view', upload: 'file.workspace.upload' }
}

/**
 * GET /api/files/entity/[entityType]/[entityId]
 * Lists all file attachments for a given entity with metadata and tags.
 */
export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { entityType: rawEntityType, entityId } = await ctx.params
    let entityType = rawEntityType
    try {
      entityType = normalizeCheckableEntityType(rawEntityType)
    } catch {}

    const { view } = resolveFilePermissions(entityType)
    const auth = await authorizeApi(view)
    if (!auth.success) return auth.response

    const attachments = await Container.fileRepository.findAttachmentsByEntity(entityType, entityId)

    const mappedFiles = attachments.map((a) => {
      const f = a.file_record
      const latestVersion = f.file_version[0]

      // Parse tags string into array
      let tagArray: string[] = []
      if (f.tags) {
        try {
          tagArray = f.tags.startsWith('[')
            ? JSON.parse(f.tags)
            : f.tags.split(',').map((t) => t.trim()).filter(Boolean)
        } catch {
          tagArray = f.tags.split(',').map((t) => t.trim()).filter(Boolean)
        }
      }

      return {
        attachment_id: a.file_attachment_id,
        file_id: f.file_id,
        file_name: f.original_name,
        file_size_kb: latestVersion ? Math.round(Number(latestVersion.size_bytes) / 1024) : 0,
        mime_type: latestVersion ? latestVersion.mime_type : 'application/octet-stream',
        storage_path: latestVersion ? latestVersion.storage_path : '',
        tags: tagArray,
        status: f.is_active ? 'ACTIVE' : 'inactive',
        uploaded_by: a.attached_by || f.owner_id || 'System',
        module: a.module,
        entry_ts: a.entry_ts.toISOString(),
      }
    })

    return NextResponse.json({ success: true, data: mappedFiles })
  } catch (error: any) {
    console.error('GET /api/files/entity error:', error)
    return NextResponse.json({ error: error.message || 'Failed to fetch entity files' }, { status: 500 })
  }
}

/**
 * POST /api/files/entity/[entityType]/[entityId]
 * A) JSON body { file_ids, module }  → link existing files to entity
 * B) multipart/form-data { file, tags, module } → upload new file + attach
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { entityType: rawEntityType, entityId } = await ctx.params
    let entityType = rawEntityType
    try {
      entityType = normalizeCheckableEntityType(rawEntityType)
    } catch {}

    const { upload } = resolveFilePermissions(entityType)
    const auth = await authorizeApi(upload)
    if (!auth.success) return auth.response

    const contentType = req.headers.get('content-type') || ''

    // ── Option A: Link existing file IDs ─────────────────────────────────────
    if (contentType.includes('application/json')) {
      const body = await req.json()
      const { file_ids, module: moduleCode } = body

      if (!Array.isArray(file_ids) || file_ids.length === 0) {
        return NextResponse.json({ error: 'file_ids array is required' }, { status: 400 })
      }

      let count = 0
      for (const fileId of file_ids) {
        const linkResult = await linkFileUseCase.execute({
          fileId,
          entityType,
          entityId,
          module: moduleCode || 'general',
          ownerId: String(auth.user.id),
        })
        if (linkResult.isSuccess) {
          count++
        }
      }

      return NextResponse.json({ success: true, count })
    }

    // ── Option B: Multipart upload with tags ──────────────────────────────────
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const tagsRaw = formData.get('tags') as string | null
    const moduleCode = (formData.get('module') as string) || 'general'

    if (!file || file.size === 0) {
      return NextResponse.json({ error: 'No file provided or file is empty' }, { status: 400 })
    }

    // Normalise tags
    let tagsList: string[] = []
    if (tagsRaw) {
      try {
        const parsed = JSON.parse(tagsRaw)
        tagsList = Array.isArray(parsed) ? parsed : [String(tagsRaw)]
      } catch {
        tagsList = String(tagsRaw).split(',').map((t) => t.trim()).filter(Boolean)
      }
    }

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    if (buffer.length === 0) {
      return NextResponse.json({ error: 'Cannot upload empty file' }, { status: 400 })
    }

    const uploadResult = await uploadFileUseCase.execute({
      buffer,
      originalName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: buffer.length,
      ownerId: String(auth.user.id),
      tags: tagsList.length > 0 ? tagsList : undefined,
      entityType,
      entityId,
      module: moduleCode,
    })

    if (uploadResult.isFailure) {
      return NextResponse.json({ error: uploadResult.error }, { status: 400 })
    }

    const record = uploadResult.value!

    return NextResponse.json({
      success: true,
      data: {
        file_id: record.id,
        file_name: record.originalName,
        file_size_kb: Math.round(buffer.length / 1024),
        mime_type: file.type,
        tags: record.tags || tagsList,
        uploaded_by: String(auth.user.id),
        entry_ts: new Date().toISOString(),
      },
    })
  } catch (error: any) {
    console.error('POST /api/files/entity upload error:', error)
    return NextResponse.json({ error: error.message || 'Upload failed' }, { status: 500 })
  }
}
