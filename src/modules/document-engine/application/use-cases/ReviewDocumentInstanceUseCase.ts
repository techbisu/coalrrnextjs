import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { Audit } from '@/core/audit/services/AuditService'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export interface ReviewDocumentInstanceDTO {
  instanceId: string
  decision: 'APPROVED' | 'REVISION_REQUESTED'
  comment?: string
  reviewer: {
    id: string | number
    name?: string
    email?: string
  }
}

export interface ReviewDocumentInstanceResult {
  decision: string
  reviews: any[]
}

export class ReviewDocumentInstanceUseCase implements IUseCase<ReviewDocumentInstanceDTO, ReviewDocumentInstanceResult> {
  constructor(
    private readonly instanceRepository: IDocumentInstanceRepository,
    private readonly checklistRepository?: IChecklistRepository
  ) {}

  private async getChecklistRepo(): Promise<IChecklistRepository | undefined> {
    if (this.checklistRepository) return this.checklistRepository
    try {
      const { checklistRepository } = await import('@/infrastructure/di/modules/core.di')
      return checklistRepository
    } catch {
      return undefined
    }
  }

  async execute(request: ReviewDocumentInstanceDTO): Promise<Result<ReviewDocumentInstanceResult>> {
    try {
      const { instanceId, decision, comment, reviewer } = request

      if (!instanceId || !decision) {
        return Fail('instanceId and decision are required')
      }

      if (!['APPROVED', 'REVISION_REQUESTED'].includes(decision)) {
        return Fail('decision must be APPROVED or REVISION_REQUESTED')
      }

      // 1. Fetch document instance
      const instance = await this.instanceRepository.findById(instanceId)
      if (!instance) {
        return Fail('Document instance not found')
      }

      const reqPerm = `${instance.template_code.toLowerCase()}.review`
      const reviewerIdStr = String(reviewer.id)
      const reviewerNameStr = reviewer.name || reviewer.email || 'Reviewer'

      const reviewEntry = {
        decision,
        comment: comment || '',
        reviewerId: reviewerIdStr,
        reviewerName: reviewerNameStr,
        permission: reqPerm,
        timestamp: new Date().toISOString()
      }

      const outboxEvent = {
        event_name: decision === 'APPROVED' ? 'DOCUMENT_REVIEWED' : 'DOCUMENT_REVISION_REQUESTED',
        module: MODULE_CODES.DOCUMENT_ENGINE,
        payload: {
          instanceId,
          templateCode: instance.template_code,
          applicationId: instance.application_id,
          decision,
          reviewerId: reviewerIdStr,
          comment: comment || '',
        }
      }

      // 2. Persist review and emit outbox event via repository transaction
      const { reviews } = await this.instanceRepository.recordReview(instanceId, reviewEntry, outboxEvent)

      // 3. Link review ceremony rejection directly to checklist submission status (D7)
      if (decision === 'REVISION_REQUESTED') {
        const repo = await this.getChecklistRepo()
        if (repo) {
          const candidateTypes = [
            CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
            CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
            CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
            'project',
          ]

          for (const cType of candidateTypes) {
            let submissions: any[] = []
            try {
              submissions = await repo.findSubmissions(cType, instance.application_id)
            } catch {
              continue
            }

            for (const sub of submissions) {
              const uInput = (sub.user_input as any) || {}
              const matchesInstance =
                sub.document_id === instance.document_instance_id ||
                uInput.documentInstanceId === instance.document_instance_id ||
                (uInput.templateCode === instance.template_code || uInput.template_code === instance.template_code)

              if (matchesInstance) {
                const chkId = sub.chk_id || sub.requirement_id
                await repo.upsertSubmission({
                  chk_id: chkId,
                  requirement_id: chkId,
                  checkable_type: sub.checkable_type || cType,
                  checkable_id: instance.application_id,
                  status: 'REJECTED',
                  document_id: sub.document_id,
                  user_input: {
                    ...uInput,
                    rejection_reason: comment || '',
                    rejected_by: reviewerIdStr,
                    rejected_at: new Date().toISOString(),
                  },
                  respondent_context: sub.respondent_context,
                  entry_by: reviewerIdStr,
                })
              }
            }
          }
        }
      }

      // 4. Audit Log
      await Audit.logCustomAction({
        activity: `Document ${instance.template_code} review decision: ${decision}`,
        userId: reviewerIdStr,
        ipAddress: undefined,
        userAgent: undefined
      })

      return Ok({
        decision,
        reviews
      })
    } catch (error: any) {
      console.error('[ReviewDocumentInstanceUseCase] Error:', error)
      return Fail(error.message || 'Failed to record document review')
    }
  }
}
