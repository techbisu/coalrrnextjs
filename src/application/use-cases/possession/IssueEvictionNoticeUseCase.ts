import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IssueEvictionNoticeSchema,
  IssueEvictionNoticeInput,
} from '@/shared/schemas/encroachment.schema'
import {
  IEncroachmentRepository,
  EncroachmentRecord,
} from '@/modules/possession/interfaces/IEncroachmentRepository'
import { DomainError } from './RecordEncroachmentUseCase'
import { nowEpoch } from '@/shared/utils/epoch'

export interface IssueEvictionNoticeRequest extends IssueEvictionNoticeInput {
  encroachment_id: string
}

export class IssueEvictionNoticeUseCase
  implements IUseCase<IssueEvictionNoticeRequest, EncroachmentRecord, DomainError>
{
  constructor(private readonly encroachmentRepo: IEncroachmentRepository) {}

  async execute(
    request: IssueEvictionNoticeRequest
  ): Promise<Result<EncroachmentRecord, DomainError>> {
    try {
      if (!request || !request.encroachment_id) {
        return Fail({
          code: 'INVALID_INPUT',
          message: 'encroachment_id is required',
        })
      }

      const parsed = IssueEvictionNoticeSchema.safeParse(request)
      if (!parsed.success) {
        return Fail({
          code: 'VALIDATION_FAILED',
          message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', '),
          details: parsed.error.format(),
        })
      }

      const input = parsed.data
      const existing = await this.encroachmentRepo.findById(request.encroachment_id)
      if (!existing) {
        return Fail({
          code: 'ENCROACHMENT_NOT_FOUND',
          message: `Encroachment with ID ${request.encroachment_id} not found`,
        })
      }

      // Check lifecycle transition
      const currentStatus = existing.eviction_status

      if (currentStatus === 'CLOSED' || currentStatus === 'DEMOLISHED_VACATED') {
        return Fail({
          code: 'INVALID_TRANSITION',
          message: `Cannot issue notice for an encroachment that is already resolved (${currentStatus})`,
        })
      }

      if (input.notice_stage === 'PP_ACT_NOTICE_1_SERVED') {
        if (currentStatus !== 'DETECTED' && currentStatus !== 'PP_ACT_NOTICE_1_SERVED') {
          return Fail({
            code: 'INVALID_TRANSITION',
            message: `Cannot serve PP Act Notice 1 when status is ${currentStatus}`,
          })
        }
      } else if (input.notice_stage === 'EVICTION_ORDERED') {
        if (currentStatus !== 'PP_ACT_NOTICE_1_SERVED' && currentStatus !== 'EVICTION_ORDERED') {
          return Fail({
            code: 'INVALID_TRANSITION',
            message: `Eviction order requires prior service of PP Act Notice 1 (current status: ${currentStatus})`,
          })
        }
      }

      const updated = await this.encroachmentRepo.update(request.encroachment_id, {
        eviction_status: input.notice_stage,
        notice_reference_no: input.notice_reference_no,
        notice_stage: input.notice_stage,
        hearing_date: input.hearing_date ?? null,
        notice_remarks: input.remarks ?? null,
        notice_issued_ts: nowEpoch(),
      })

      return Ok(updated)
    } catch (error: any) {
      return Fail({
        code: 'INTERNAL_ERROR',
        message: error.message || 'An unexpected error occurred while issuing eviction notice',
      })
    }
  }
}
