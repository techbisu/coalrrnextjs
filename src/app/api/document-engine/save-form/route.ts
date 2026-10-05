import { NextResponse, NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError, badRequest } from '@/app/api/_lib'
import { saveDocumentFormUseCase } from '@/infrastructure/di/Container'
import { db } from '@/lib/db'
import { createDynamicZodSchema } from '@/modules/document-engine/application/utils/validation'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi([
    'document.edit',
    'proposal.edit',
    'acquisition.edit',
    'proposal.view',
    'acquisition.view',
    'project.view',
    'claim.view',
    'claim.create',
    'dashboard.view',
    '*',
  ])
  if (!auth.success) {
    return auth.response
  }

  try {
    const body = await req.json()
    const { instanceId, formData } = body

    if (!instanceId || !formData) {
      return badRequest('instanceId and formData are required')
    }

    // 1. Fetch instance and template
    const instance = await db.document_instance.findUnique({ where: { document_instance_id: instanceId } })
    if (!instance) return badRequest("Instance not found")

    // 2. Fetch template fields from document_template_field table
    const fields = await db.document_template_field.findMany({
      where: { template_code: instance.template_code, is_active: true }
    })

    // 3. Build dynamic Zod schema with passthrough
    let parsedData = formData
    if (fields.length > 0) {
      const schema = createDynamicZodSchema(fields.map((f: any) => ({
        field_key: f.field_key,
        label: f.label,
        field_type: f.field_type,
        is_required: f.is_required,
        show_if: f.show_if ? f.show_if : undefined
      }))).passthrough()

      const parseResult = schema.safeParse(formData)
      if (parseResult.success) {
        parsedData = parseResult.data
      }
    }

    // 4. Content Version Invalidation: Check if form data changed after reviews/signatures
    const oldFormDataStr = JSON.stringify(instance.form_data || {})
    const newFormDataStr = JSON.stringify(parsedData || {})
    const contentChanged = oldFormDataStr !== newFormDataStr

    let updatedReviews = (instance as any).review_data_json
    const existingSigs = Array.isArray(instance.signature_data_json)
      ? (instance.signature_data_json as any[])
      : []

    if (contentChanged) {
      // Invalidate review approvals if form content changed after approval
      const existingReviews = Array.isArray((instance as any).review_data_json)
        ? ((instance as any).review_data_json as any[])
        : []

      if (existingReviews.length > 0) {
        updatedReviews = existingReviews.map((r: any) => ({
          ...r,
          decision: 'INVALIDATED_DUE_TO_CONTENT_CHANGE',
          reason: 'CONTENT_MUTATION_POST_SIGNATURE',
          invalidatedAt: new Date().toISOString()
        }))
      }

      if (existingSigs.length > 0) {
        console.warn(`[save-form] Content mutation detected for instance ${instanceId}. Invalidating ${existingSigs.length} prior signatures per BR-27.`)
      }
    }

    const result = await saveDocumentFormUseCase.execute({ 
      instanceId, 
      formData: parsedData,
      userId: auth.user.id
    })

    if (result.isFailure) {
      return serverError(result.error as string)
    }

<<<<<<< HEAD
    if (contentChanged && updatedReviews !== (instance as any).review_data_json) {
      await (db as any).document_instance.update({
        where: { document_instance_id: instanceId },
        data: { review_data_json: updatedReviews }
      })
=======
    if (contentChanged) {
      const updateData: any = {}

      // SECURITY INVARIANT (BR-27): Content modification invalidates prior digital attestations
      if (existingSigs.length > 0) {
        updateData.signature_data_json = []
        updateData.status = 'DRAFT'
        updateData.pdf_status = 'STALE'
      }

      if (updatedReviews !== (instance as any).review_data_json) {
        updateData.review_data_json = updatedReviews
      }

      if (Object.keys(updateData).length > 0) {
        await db.document_instance.update({
          where: { document_instance_id: instanceId },
          data: updateData
        })
      }
>>>>>>> origin/biswajit
    }

    return ok({ success: true, contentChanged, signaturesInvalidated: contentChanged && existingSigs.length > 0 })
  } catch (error: any) {
    console.error('Error saving form data:', error)
    return serverError('Failed to save form data', error.message)
  }
}
