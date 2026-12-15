import { NextRequest } from 'next/server'
import path from 'path'
import { randomUUID } from 'crypto'
import { z } from 'zod'
import { ok, badRequest, unauthorized, forbidden, notFound, serverError, readJson } from '@/app/api/_lib'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { db } from '@/lib/db'
import { uploadFileUseCase } from '@/infrastructure/di/Container'
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
import { AdvanceEmploymentWorkflowUseCase } from '@/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase'
import { DocumentUploadSchema } from '@/shared/schemas/document-upload.schema'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { nowEpoch } from '@/shared/utils/epoch'
import { safeParseTags } from '@/shared/utils/file-tags'

const EMPLOYMENT_ENTITY_TYPES = Array.from(
  new Set([
    CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
    'EMPLOYMENT_APPLICATION',
    'employment_application',
  ])
)

const SIGNED_DOC_TYPE_MAP = {
  FORM_V: { canonical: 'FORM_V', tag: 'SIGNED_FORM_V', appField: 'form_v_data', fallbackName: 'Signed_Form-V.pdf' },
  SIGNED_FORM_V: { canonical: 'FORM_V', tag: 'SIGNED_FORM_V', appField: 'form_v_data', fallbackName: 'Signed_Form-V.pdf' },
  FORM_VI: { canonical: 'FORM_VI', tag: 'SIGNED_FORM_VI', appField: 'form_vi_data', fallbackName: 'Signed_Form-VI.pdf' },
  SIGNED_FORM_VI: { canonical: 'FORM_VI', tag: 'SIGNED_FORM_VI', appField: 'form_vi_data', fallbackName: 'Signed_Form-VI.pdf' },
  AGE_PROOF: { canonical: 'AGE_PROOF', tag: 'AGE_PROOF_MATRIC', appField: null, fallbackName: 'Age_Proof_Matriculation.pdf' },
  AGE_PROOF_MATRIC: { canonical: 'AGE_PROOF', tag: 'AGE_PROOF_MATRIC', appField: null, fallbackName: 'Age_Proof_Matriculation.pdf' },
  AFFIDAVIT: { canonical: 'AFFIDAVIT', tag: 'LAND_LOSER_AFFIDAVIT', appField: null, fallbackName: 'Land_Loser_Affidavit.pdf' },
  LAND_LOSER_AFFIDAVIT: { canonical: 'AFFIDAVIT', tag: 'LAND_LOSER_AFFIDAVIT', appField: null, fallbackName: 'Land_Loser_Affidavit.pdf' },
} as const

type CanonicalSlotKey = 'FORM_V' | 'FORM_VI' | 'AGE_PROOF' | 'AFFIDAVIT'
type SignedDocTypeKey = keyof typeof SIGNED_DOC_TYPE_MAP

const LOCKED_ALL_STATES: ReadonlySet<string> = new Set([
  EMPLOYMENT_STATES.ACCEPTED,
  EMPLOYMENT_STATES.UNIT_VERIFICATION,
  EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
  EMPLOYMENT_STATES.AREA_VERIFICATION,
  EMPLOYMENT_STATES.HQ_SCREENING,
  EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
  EMPLOYMENT_STATES.APPOINTED,
  EMPLOYMENT_STATES.REJECTED,
])

const SIGNED_DOC_TYPE_VALUES = Object.keys(SIGNED_DOC_TYPE_MAP) as [
  SignedDocTypeKey,
  ...SignedDocTypeKey[],
]

const SignedDocTypeSchema = z
  .string({ message: 'validation.required' })
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.enum(SIGNED_DOC_TYPE_VALUES, { message: 'validation.invalid_document_type' }))

const GetSignedDocsQuerySchema = z
  .object({
    application_id: z.string().trim().uuid({ message: 'validation.invalid_uuid' }).optional(),
    pool_id: z.string().trim().uuid({ message: 'validation.invalid_uuid' }).optional(),
  })
  .strict()
  .refine((d) => Boolean(d.application_id || d.pool_id), {
    message: 'validation.required',
    path: ['application_id'],
  })

const UploadSignedBaseSchema = z
  .object({
    application_id: z.string().trim().uuid({ message: 'validation.invalid_uuid' }).optional(),
    pool_id: z.string().trim().uuid({ message: 'validation.invalid_uuid' }).optional(),
    document_type: SignedDocTypeSchema,
    remarks: z.string().trim().max(500, { message: 'validation.max_length' }).optional(),
  })
  .strict()

const UploadSignedJsonSchema = UploadSignedBaseSchema.extend({
  file_id: z.string({ message: 'validation.required' }).trim().min(1, { message: 'validation.required' }),
})
  .strict()
  .refine((d) => Boolean(d.application_id || d.pool_id), {
    message: 'validation.required',
    path: ['application_id'],
  })

const UploadSignedMultipartSchema = UploadSignedBaseSchema.refine(
  (d) => Boolean(d.application_id || d.pool_id),
  {
    message: 'validation.required',
    path: ['application_id'],
  }
)

interface HydratedSlotDoc {
  file_id: string
  file_name: string
  file_size_kb: number
  mime_type: string
  uploaded_at: string | null
}

function resolveMimeType(file: File): string {
  if (file.type) return file.type
  const ext = path.extname(file.name).toLowerCase()
  switch (ext) {
    case '.pdf':
      return 'application/pdf'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.png':
      return 'image/png'
    case '.docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    default:
      return ''
  }
}

function parseJsonObject(val: unknown): Record<string, unknown> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {}
  return { ...(val as Record<string, unknown>) }
}

function hasTagToken(rawTags: unknown, targetTag: string): boolean {
  const parsed = safeParseTags(rawTags)
  if (!parsed) return false
  const upperTarget = targetTag.toUpperCase()
  return parsed.some((item) =>
    item
      .toUpperCase()
      .split(/\s+/)
      .filter(Boolean)
      .includes(upperTarget)
  )
}

function extractFileMetadata(
  fileId: string,
  fileRecord: any,
  fallbackName: string,
  uploadedAt?: unknown
): HydratedSlotDoc {
  const latestVersion = Array.isArray(fileRecord?.file_version) ? fileRecord.file_version[0] : undefined
  const rawSizeBytes = latestVersion?.size_bytes ?? fileRecord?.size_bytes ?? 0
  const sizeBytesNum = Number(rawSizeBytes)
  const fileSizeKb = Number.isFinite(sizeBytesNum) && sizeBytesNum > 0 ? Math.round(sizeBytesNum / 1024) : 0
  const mimeType = String(latestVersion?.mime_type ?? fileRecord?.mime_type ?? '').trim() || 'application/pdf'
  const fileName = String(fileRecord?.original_name ?? '').trim() || fallbackName
  const isoUploadedAt =
    uploadedAt instanceof Date
      ? uploadedAt.toISOString()
      : typeof uploadedAt === 'string' && uploadedAt.trim()
        ? uploadedAt.trim()
        : null

  return {
    file_id: fileId,
    file_name: fileName,
    file_size_kb: fileSizeKb,
    mime_type: mimeType,
    uploaded_at: isoUploadedAt,
  }
}

async function resolveOwnedApplication(
  citizen: any,
  applicationIdInput?: string,
  poolIdInput?: string
): Promise<{ app: any; errorResponse?: never } | { app?: never; errorResponse: Response }> {
  let app: any = null
  if (applicationIdInput) {
    app = await db.application.findUnique({
      where: { application_id: applicationIdInput },
    })
    if (app && poolIdInput && app.pool_id !== poolIdInput) {
      return { errorResponse: badRequest('Application does not belong to the specified nominee pool') }
    }
  } else if (poolIdInput) {
    app = await db.application.findFirst({
      where: {
        pool_id: poolIdInput,
        state: { not: EMPLOYMENT_STATES.REJECTED },
      },
      orderBy: { entry_ts: 'desc' },
    })
  }

  if (!app) {
    return { errorResponse: notFound('Employment application not found') }
  }

  const allowedPanHashes = new Set<string>()
  if (citizen.pan_hash) allowedPanHashes.add(String(citizen.pan_hash).toLowerCase().trim())
  if (citizen.pan_number) {
    const computed = IdentityCryptoService.hashPAN(citizen.pan_number)
    if (computed) allowedPanHashes.add(computed.toLowerCase().trim())
  }

  const appPanHash = String(app.nominee_pan_hash || '').toLowerCase().trim()
  const panMatches = Boolean(appPanHash && allowedPanHashes.has(appPanHash))

  const ownerMatches = Boolean(
    app.nominee_owner_id &&
      ((citizen.owner_id && String(app.nominee_owner_id).toLowerCase() === String(citizen.owner_id).toLowerCase()) ||
        String(app.nominee_owner_id).toLowerCase() === String(citizen.id).toLowerCase())
  )

  if (!panMatches && !ownerMatches) {
    return {
      errorResponse: forbidden(
        'Unauthorized: You can only access or upload signed documents for your own employment application'
      ),
    }
  }

  return { app }
}

async function fetchApplicationAttachments(applicationId: string) {
  if (typeof db.file_attachment?.findMany !== 'function') return []
  const rows = await db.file_attachment.findMany({
    where: {
      entity_type: { in: EMPLOYMENT_ENTITY_TYPES },
      entity_id: applicationId,
    },
    select: {
      file_id: true,
      entry_ts: true,
      file_record: {
        select: {
          file_id: true,
          original_name: true,
          tags: true,
          is_active: true,
          file_version: {
            orderBy: { version_number: 'desc' },
            take: 1,
            select: {
              size_bytes: true,
              mime_type: true,
            },
          },
        },
      },
    },
    orderBy: { entry_ts: 'desc' },
  })
  return (Array.isArray(rows) ? rows : []).filter((att) => att?.file_record?.is_active !== false)
}

/**
 * GET /api/citizen/documents/upload-signed
 * Hydrates uploaded signed employment documents (FORM_V, FORM_VI, AGE_PROOF, AFFIDAVIT)
 * and live application state for the authenticated citizen nominee.
 */
export async function GET(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    if (!citizen) {
      return unauthorized('Citizen authentication required')
    }

    const searchParams = new URL(req.url).searchParams
    const rawAppId = (searchParams.get('application_id') ?? '').trim()
    const rawPoolId = (searchParams.get('pool_id') ?? '').trim()

    const parsed = GetSignedDocsQuerySchema.safeParse({
      ...(rawAppId ? { application_id: rawAppId } : {}),
      ...(rawPoolId ? { pool_id: rawPoolId } : {}),
    })
    if (!parsed.success) {
      return badRequest('Validation failed', parsed.error.issues)
    }

    const resolved = await resolveOwnedApplication(
      citizen,
      parsed.data.application_id,
      parsed.data.pool_id
    )
    if (resolved.errorResponse) return resolved.errorResponse
    const app = resolved.app

    const attachments = await fetchApplicationAttachments(app.application_id)

    const slots: Record<CanonicalSlotKey, HydratedSlotDoc | null> = {
      FORM_V: null,
      FORM_VI: null,
      AGE_PROOF: null,
      AFFIDAVIT: null,
    }

    const slotTagPairs: Array<[CanonicalSlotKey, string, string]> = [
      ['FORM_V', 'SIGNED_FORM_V', SIGNED_DOC_TYPE_MAP.FORM_V.fallbackName],
      ['FORM_VI', 'SIGNED_FORM_VI', SIGNED_DOC_TYPE_MAP.FORM_VI.fallbackName],
      ['AGE_PROOF', 'AGE_PROOF_MATRIC', SIGNED_DOC_TYPE_MAP.AGE_PROOF.fallbackName],
      ['AFFIDAVIT', 'LAND_LOSER_AFFIDAVIT', SIGNED_DOC_TYPE_MAP.AFFIDAVIT.fallbackName],
    ]

    for (const att of attachments) {
      if (!att?.file_id) continue
      const tags = att.file_record?.tags
      for (const [slotKey, targetTag, fallbackName] of slotTagPairs) {
        if (!slots[slotKey] && hasTagToken(tags, targetTag)) {
          slots[slotKey] = extractFileMetadata(att.file_id, att.file_record, fallbackName, att.entry_ts)
        }
      }
    }

    // Fallback to form_v_data.signed_file_id / form_vi_data.signed_file_id
    const formVData = parseJsonObject(app.form_v_data)
    const formVIData = parseJsonObject(app.form_vi_data)

    const fallbackSlots: Array<{
      slotKey: 'FORM_V' | 'FORM_VI'
      data: Record<string, unknown>
      fallbackName: string
    }> = [
      { slotKey: 'FORM_V', data: formVData, fallbackName: SIGNED_DOC_TYPE_MAP.FORM_V.fallbackName },
      { slotKey: 'FORM_VI', data: formVIData, fallbackName: SIGNED_DOC_TYPE_MAP.FORM_VI.fallbackName },
    ]

    for (const { slotKey, data, fallbackName } of fallbackSlots) {
      const signedFileId = typeof data.signed_file_id === 'string' ? data.signed_file_id.trim() : ''
      if (!slots[slotKey] && signedFileId) {
        let fileRec: any = null
        if (typeof db.file_record?.findUnique === 'function') {
          fileRec = await db.file_record.findUnique({
            where: { file_id: signedFileId },
            select: {
              file_id: true,
              original_name: true,
              tags: true,
              is_active: true,
              file_version: {
                orderBy: { version_number: 'desc' },
                take: 1,
                select: { size_bytes: true, mime_type: true },
              },
            },
          })
        }
        if (fileRec?.is_active !== false) {
          slots[slotKey] = extractFileMetadata(signedFileId, fileRec, fallbackName, data.uploaded_at)
        }
      }
    }

    return ok({
      success: true,
      application_id: app.application_id,
      pool_id: app.pool_id,
      state: app.state,
      slots,
    })
  } catch (e: any) {
    return serverError('Failed to fetch signed documents', e instanceof Error ? e.message : String(e))
  }
}

/**
 * POST /api/citizen/documents/upload-signed
 * Uploads or syncs signed statutory employment documents (Form-V, Form-VI, Age Proof, Affidavit)
 * for an authenticated citizen nominee, updates application JSON dossier fields, and
 * advances SIGNED_COPY_PENDING -> FORM_V_SUBMITTED via WorkflowSpineEngine once both
 * signed Form-V and signed Form-VI are present.
 */
export async function POST(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    if (!citizen) {
      return unauthorized('Citizen authentication required')
    }

    const contentType = (req.headers.get('content-type') || '').toLowerCase()
    const isMultipart = contentType.includes('multipart/form-data')

    let applicationIdInput: string | undefined
    let poolIdInput: string | undefined
    let docTypeKey: SignedDocTypeKey
    let remarksInput: string | undefined
    let uploadedFile: File | null = null
    let jsonFileId: string | undefined

    if (isMultipart) {
      const formData = await req.formData().catch(() => null)
      if (!formData) {
        return badRequest('Invalid multipart form data')
      }

      const rawAppId = String(formData.get('application_id') ?? '').trim()
      const rawPoolId = String(formData.get('pool_id') ?? '').trim()
      const rawDocType = formData.get('document_type')
      const rawRemarks = String(formData.get('remarks') ?? '').trim()
      uploadedFile = (formData.get('file') || formData.get('document') || formData.get('upload')) as File | null

      const parsed = UploadSignedMultipartSchema.safeParse({
        ...(rawAppId ? { application_id: rawAppId } : {}),
        ...(rawPoolId ? { pool_id: rawPoolId } : {}),
        document_type: typeof rawDocType === 'string' ? rawDocType : '',
        ...(rawRemarks ? { remarks: rawRemarks } : {}),
      })

      if (!parsed.success) {
        return badRequest('Validation failed', parsed.error.issues)
      }

      if (!uploadedFile || typeof uploadedFile.arrayBuffer !== 'function') {
        return badRequest('Signed document file is required')
      }

      const resolvedMime = resolveMimeType(uploadedFile)
      const fileValidation = DocumentUploadSchema.safeParse({
        file: {
          size: uploadedFile.size,
          type: resolvedMime,
        },
      })
      if (!fileValidation.success) {
        const msg = fileValidation.error.issues[0]?.message || 'Invalid file'
        return badRequest(msg, fileValidation.error.issues)
      }

      applicationIdInput = parsed.data.application_id
      poolIdInput = parsed.data.pool_id
      docTypeKey = parsed.data.document_type
      remarksInput = parsed.data.remarks
    } else {
      const body = await readJson<Record<string, unknown>>(req)
      if (!body) {
        return badRequest('Invalid JSON request body')
      }

      const cleanedBody: Record<string, unknown> = { ...body }
      if (cleanedBody.application_id === '' || cleanedBody.application_id === null) {
        delete cleanedBody.application_id
      }
      if (cleanedBody.pool_id === '' || cleanedBody.pool_id === null) {
        delete cleanedBody.pool_id
      }
      if (cleanedBody.remarks === '' || cleanedBody.remarks === null) {
        delete cleanedBody.remarks
      }

      const parsed = UploadSignedJsonSchema.safeParse(cleanedBody)
      if (!parsed.success) {
        return badRequest('Validation failed', parsed.error.issues)
      }

      applicationIdInput = parsed.data.application_id
      poolIdInput = parsed.data.pool_id
      docTypeKey = parsed.data.document_type
      remarksInput = parsed.data.remarks
      jsonFileId = parsed.data.file_id
    }

    const docConfig = SIGNED_DOC_TYPE_MAP[docTypeKey]

    // 1. Resolve application & verify citizen ownership
    const resolved = await resolveOwnedApplication(citizen, applicationIdInput, poolIdInput)
    if (resolved.errorResponse) return resolved.errorResponse
    const app = resolved.app

    // 2. Enforce workflow lock rules
    if (LOCKED_ALL_STATES.has(String(app.state))) {
      return badRequest(`Cannot upload signed documents for application in locked state '${app.state}'`)
    }

    if (app.state === EMPLOYMENT_STATES.FORM_V_SUBMITTED) {
      if (docConfig.canonical === 'FORM_V' || docConfig.canonical === 'FORM_VI') {
        return badRequest('Signed Form-V and Form-VI are locked after submission')
      }
      const existingAttachments = await fetchApplicationAttachments(app.application_id)
      const alreadyUploaded = existingAttachments.some((att) =>
        hasTagToken(att.file_record?.tags, docConfig.tag)
      )
      if (alreadyUploaded) {
        return badRequest(`Supporting document '${docConfig.canonical}' is already uploaded and locked`)
      }
    }

    // 3. Persist file via UploadFileUseCase (multipart) or validate & link existing file_id (JSON sync)
    let fileId: string
    let resolvedFileName: string = docConfig.fallbackName
    let resolvedFileSizeKb = 0
    let resolvedMimeType = 'application/pdf'

    if (uploadedFile) {
      const resolvedMime = resolveMimeType(uploadedFile)
      const originalName = path.basename(uploadedFile.name).replace(/[^a-zA-Z0-9.-]/g, '_')
      const buffer = Buffer.from(await uploadedFile.arrayBuffer())

      const uploadResult = await uploadFileUseCase.execute({
        buffer,
        originalName,
        mimeType: resolvedMime || 'application/octet-stream',
        sizeBytes: uploadedFile.size,
        ownerId: citizen.id,
        entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entityId: app.application_id,
        module: MODULE_CODES.EMPLOYMENT_APP,
        tags: [docConfig.tag, MODULE_CODES.EMPLOYMENT_APP],
      })

      if (uploadResult.isFailure || !uploadResult.value?.id) {
        return badRequest(uploadResult.error || 'Failed to persist signed document')
      }
      fileId = uploadResult.value.id
      resolvedFileName = originalName || docConfig.fallbackName
      resolvedFileSizeKb = uploadedFile.size > 0 ? Math.round(uploadedFile.size / 1024) : 0
      resolvedMimeType = resolvedMime || 'application/octet-stream'
    } else {
      fileId = jsonFileId!
      let existingFile: any = null
      if (typeof db.file_record?.findUnique === 'function') {
        existingFile = await db.file_record.findUnique({
          where: { file_id: fileId },
          select: {
            file_id: true,
            original_name: true,
            tags: true,
            file_version: {
              orderBy: { version_number: 'desc' },
              take: 1,
              select: { size_bytes: true, mime_type: true },
            },
          },
        })
        if (!existingFile) {
          return badRequest('Referenced signed document file_record does not exist')
        }
        const meta = extractFileMetadata(fileId, existingFile, docConfig.fallbackName)
        resolvedFileName = meta.file_name
        resolvedFileSizeKb = meta.file_size_kb
        resolvedMimeType = meta.mime_type

        // Ensure unlinked files get tagged & attached to the application
        if (!hasTagToken(existingFile.tags, docConfig.tag) && typeof db.file_record?.update === 'function') {
          const mergedTags = Array.from(
            new Set([...(safeParseTags(existingFile.tags) ?? []), docConfig.tag, MODULE_CODES.EMPLOYMENT_APP])
          )
          await db.file_record.update({
            where: { file_id: fileId },
            data: {
              tags: JSON.stringify(mergedTags),
              updt_ts: new Date(),
            },
          })
        }
      }

      if (
        typeof db.file_attachment?.findFirst === 'function' &&
        typeof db.file_attachment?.create === 'function'
      ) {
        const existingAttachment = await db.file_attachment.findFirst({
          where: {
            file_id: fileId,
            entity_type: { in: EMPLOYMENT_ENTITY_TYPES },
            entity_id: app.application_id,
          },
          select: { file_attachment_id: true },
        })
        if (!existingAttachment) {
          await db.file_attachment.create({
            data: {
              file_attachment_id: randomUUID(),
              file_id: fileId,
              entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
              entity_id: app.application_id,
              module: MODULE_CODES.EMPLOYMENT_APP,
              attached_by: String(citizen.id).slice(0, 64),
              updt_ts: new Date(),
            },
          })
        }
      }
    }

    // 4. Merge signed document metadata into form_v_data / form_vi_data (never mutating state directly)
    const existingFormV = parseJsonObject(app.form_v_data)
    const existingFormVI = parseJsonObject(app.form_vi_data)

    const signedMeta = {
      signed_file_id: fileId,
      uploaded_at: new Date().toISOString(),
      ...(remarksInput ? { signed_upload_remarks: remarksInput } : {}),
    }

    const nextFormV = docConfig.appField === 'form_v_data' ? { ...existingFormV, ...signedMeta } : existingFormV
    const nextFormVI = docConfig.appField === 'form_vi_data' ? { ...existingFormVI, ...signedMeta } : existingFormVI

    if (docConfig.appField) {
      await db.application.update({
        where: { application_id: app.application_id },
        data: {
          [docConfig.appField]: docConfig.appField === 'form_v_data' ? nextFormV : nextFormVI,
          updt_ts: nowEpoch(),
          updt_by: String(citizen.id).slice(0, 64),
        } as any,
      })
    }

    // 5. Auto-advance SIGNED_COPY_PENDING -> FORM_V_SUBMITTED via WorkflowSpineEngine once both Form-V and Form-VI are uploaded
    let currentState = String(app.state)
    let transitioned = false

    if (app.state === EMPLOYMENT_STATES.SIGNED_COPY_PENDING) {
      let hasSignedFormV = Boolean(nextFormV.signed_file_id)
      let hasSignedFormVI = Boolean(nextFormVI.signed_file_id)

      if (!hasSignedFormV || !hasSignedFormVI) {
        const attachments = await fetchApplicationAttachments(app.application_id)
        for (const att of attachments) {
          const tags = att.file_record?.tags
          if (hasTagToken(tags, 'SIGNED_FORM_V')) hasSignedFormV = true
          if (hasTagToken(tags, 'SIGNED_FORM_VI')) hasSignedFormVI = true
        }
      }

      if (hasSignedFormV && hasSignedFormVI) {
        const systemActor =
          typeof db.user?.findFirst === 'function'
            ? await db.user
                .findFirst({
                  where: { is_active: true },
                  orderBy: { user_id: 'asc' },
                  select: { user_id: true },
                })
                .catch(() => null)
            : null
        const actorUserId = systemActor?.user_id ?? 1

        const advanceUseCase = new AdvanceEmploymentWorkflowUseCase({ engine: workflowSpineEngine })
        const spineRes = await advanceUseCase.execute({
          applicationId: app.application_id,
          action: 'SUBMIT_SIGNED_COPIES',
          toState: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
          user: {
            id: actorUserId,
            roles: [ROLE_NAMES.CITIZEN],
            permissions: [],
            name: citizen.full_name || citizen.name,
          },
          justification: `Citizen uploaded signed Form-V and Form-VI copies for employment application ${app.application_code || app.application_id}`,
          meta: {
            projCd: app.proj_cd,
            citizen_id: citizen.id,
            document_type: docConfig.canonical,
            file_id: fileId,
          },
        })

        if (spineRes.isFailure) {
          return badRequest(spineRes.error)
        }

        currentState = EMPLOYMENT_STATES.FORM_V_SUBMITTED
        transitioned = true
      }
    }

    return ok({
      success: true,
      file_id: fileId,
      file_name: resolvedFileName,
      file_size_kb: resolvedFileSizeKb,
      mime_type: resolvedMimeType,
      document_type: docConfig.canonical,
      application_id: app.application_id,
      state: currentState,
      transitioned,
    })
  } catch (e: any) {
    return serverError('Failed to upload signed document', e instanceof Error ? e.message : String(e))
  }
}
