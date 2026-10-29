import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import { IDocumentTemplateRepository } from '../../domain/IDocumentTemplateRepository'
import { buildDynamicFormSchema } from '@/shared/schemas/dynamic-form.schema'

export interface SaveDocumentFormDTO {
  instanceId: string
  formData: Record<string, any>
  userId?: string
}

export interface SaveDocumentFormResult {
  instance: any
  contentChanged: boolean
  signaturesInvalidated: boolean
}

export class SaveDocumentFormUseCase implements IUseCase<SaveDocumentFormDTO, SaveDocumentFormResult> {
  constructor(
    private readonly instanceRepository: IDocumentInstanceRepository,
    private readonly templateRepository: IDocumentTemplateRepository
  ) {}

  async execute(request: SaveDocumentFormDTO): Promise<Result<SaveDocumentFormResult>> {
    try {
      const { instanceId, formData, userId = 'system' } = request

      if (!instanceId || !formData) {
        return Fail('validation.required')
      }

      // 1. Fetch document instance
      const instance = await this.instanceRepository.findById(instanceId)
      if (!instance) {
        return Fail('error.instance_not_found')
      }

      // 2. Fetch template with fields for runtime dynamic validation
      const template = await this.templateRepository.findByCode(instance.template_code)
      let parsedData = formData

      if (template?.fields && template.fields.length > 0) {
        const schema = buildDynamicFormSchema(
          template.fields.map((f: any) => ({
            field_key: f.field_key,
            label: f.label,
            field_type: f.field_type,
            is_required: f.is_required,
            show_if: f.show_if ? f.show_if : undefined,
            options: f.options,
          })),
          formData
        ).passthrough()

        const parseResult = schema.safeParse(formData)
        if (!parseResult.success) {
          const issues = parseResult.error.issues || (parseResult.error as any).errors || []
          const errMsg = issues
            .map((e: any) => `${e.path.join('.')}: ${e.message}`)
            .join(', ')
          return Fail(errMsg)
        }
        parsedData = parseResult.data
      }

      // 3. Content Version Invalidation: Check if form data changed after reviews/signatures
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
            invalidatedAt: new Date().toISOString(),
          }))
        }

        if (existingSigs.length > 0) {
          console.warn(
            `[SaveDocumentFormUseCase] Content mutation detected for instance ${instanceId}. Invalidating ${existingSigs.length} prior signatures per BR-27.`
          )
        }
      }

      // 4. Update payload construction
      const updateData: any = {
        form_data: parsedData,
      }

      // SECURITY INVARIANT (BR-27): Content modification invalidates prior digital attestations
      if (contentChanged) {
        updateData.pdf_status = 'STALE'

        if (existingSigs.length > 0) {
          updateData.signature_data_json = []
          updateData.status = 'DRAFT'
        }

        if (updatedReviews !== (instance as any).review_data_json) {
          updateData.review_data_json = updatedReviews
        }
      }

      const updatedInstance = await this.instanceRepository.update(instanceId, updateData)

      // 5. Audit Log
      await this.instanceRepository.addAuditLog({
        document_instance_id: instanceId,
        action: 'FORM_SAVED',
        user_id: userId,
        user_name: 'System',
        role: null,
        ip_address: null,
        browser: null,
      })

      const signaturesInvalidated = contentChanged && existingSigs.length > 0

      return Ok({
        instance: updatedInstance,
        contentChanged,
        signaturesInvalidated,
      })
    } catch (error: any) {
      console.error('[SaveDocumentFormUseCase] Error:', error)
      return Fail(error.message || 'error.failed_to_save_form')
    }
  }
}
