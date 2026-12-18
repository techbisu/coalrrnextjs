import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import { IDocumentTemplateRepository } from '../../domain/IDocumentTemplateRepository'
import { buildDynamicFormSchema } from '@/shared/schemas/dynamic-form.schema'
import {
  WorkflowFreezeService,
  workflowFreezeService,
} from '@/core/workflow/services/WorkflowFreezeService'
import {
  resolveDocumentEntityType,
  safeAssertEntityUnfrozen,
} from '../utils/freezeGate'

export interface SaveDocumentFormDTO {
  instanceId: string
  formData: Record<string, any>
  userId?: string
  entityType?: string
  moduleCode?: string
}

export interface SaveDocumentFormResult {
  instance: any
  contentChanged: boolean
  signaturesInvalidated: boolean
}

export class SaveDocumentFormUseCase implements IUseCase<SaveDocumentFormDTO, SaveDocumentFormResult> {
  private readonly hasCustomFreezeService: boolean
  private readonly freezeService: WorkflowFreezeService

  constructor(
    private readonly instanceRepository: IDocumentInstanceRepository,
    private readonly templateRepository: IDocumentTemplateRepository,
    freezeService?: WorkflowFreezeService
  ) {
    this.hasCustomFreezeService = Boolean(freezeService)
    this.freezeService = freezeService ?? workflowFreezeService
  }

  async execute(request: SaveDocumentFormDTO): Promise<Result<SaveDocumentFormResult>> {
    try {
      const { instanceId, formData, userId = 'system', entityType, moduleCode } = request

      if (!instanceId || !formData) {
        return Fail('validation.required')
      }

      // 1. Fetch document instance
      const instance = await this.instanceRepository.findById(instanceId)
      if (!instance) {
        return Fail('error.instance_not_found')
      }

      // 1b. Hard-block form_data edits if digital signatures exist or status is SIGNED (M2-3)
      const existingSigs = Array.isArray(instance.signature_data_json)
        ? (instance.signature_data_json as any[])
        : []
      if (existingSigs.length > 0 || String(instance.status || '').toUpperCase() === 'SIGNED') {
        return Fail('DOCUMENT_IMMUTABLE')
      }

      // 1c. Hard-block form_data edits once form_submitted_at is recorded (M2-4)
      if ((instance as any).form_submitted_at) {
        return Fail('FORM_ALREADY_SUBMITTED')
      }

      // 2. Fetch template with fields for runtime dynamic validation
      const template = await this.templateRepository.findByCode(instance.template_code)

      // 2b. Generic workflow freeze gate (blocks form_data edits while parent entity is frozen)
      const resolvedEntityType = resolveDocumentEntityType({
        instance,
        template,
        explicitEntityType: entityType,
        explicitModuleCode: moduleCode,
      })
      if (resolvedEntityType && instance.application_id) {
        const freezeGate = await safeAssertEntityUnfrozen(
          this.freezeService,
          this.hasCustomFreezeService,
          resolvedEntityType,
          instance.application_id
        )
        if (freezeGate.isFailure) {
          return Fail(freezeGate.error)
        }
      }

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

      // 3. Content Version Invalidation: Check if form data changed after reviews
      const oldFormDataStr = JSON.stringify(instance.form_data || {})
      const newFormDataStr = JSON.stringify(parsedData || {})
      const contentChanged = oldFormDataStr !== newFormDataStr

      let updatedReviews = (instance as any).review_data_json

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
      }

      // 4. Update payload construction (M2-4: stamp form_submitted_at to lock subsequent edits)
      const submittedAt = new Date()
      const updateData: any = {
        form_data: parsedData,
        form_submitted_at: submittedAt,
      }

      if (contentChanged) {
        updateData.pdf_status = 'STALE'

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

      return Ok({
        instance: updatedInstance,
        contentChanged,
        signaturesInvalidated: false,
      })
    } catch (error: any) {
      console.error('[SaveDocumentFormUseCase] Error:', error)
      return Fail(error.message || 'error.failed_to_save_form')
    }
  }
}
