import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import { Audit } from '@/core/audit/services/AuditService'
import { MODULE_CODES } from '@/core/config/module-codes.config'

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
  constructor(private readonly instanceRepository: IDocumentInstanceRepository) {}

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
          reviewerId: reviewerIdStr
        }
      }

      // 2. Persist review and emit outbox event via repository transaction
      const { reviews } = await this.instanceRepository.recordReview(instanceId, reviewEntry, outboxEvent)

      // 3. Audit Log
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
