import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  ResolveEncroachmentSchema,
  ResolveEncroachmentInput,
} from '@/shared/schemas/encroachment.schema'
import {
  IEncroachmentRepository,
  EncroachmentRecord,
} from '@/modules/possession/interfaces/IEncroachmentRepository'
import { DomainError } from './RecordEncroachmentUseCase'
import { nowEpoch } from '@/shared/utils/epoch'

export interface ResolveEncroachmentRequest extends ResolveEncroachmentInput {
  encroachment_id: string
}

export class ResolveEncroachmentUseCase
  implements IUseCase<ResolveEncroachmentRequest, EncroachmentRecord, DomainError>
{
  constructor(private readonly encroachmentRepo: IEncroachmentRepository) {}

  async execute(
    request: ResolveEncroachmentRequest
  ): Promise<Result<EncroachmentRecord, DomainError>> {
    try {
      if (!request || !request.encroachment_id) {
        return Fail({
          code: 'INVALID_INPUT',
          message: 'encroachment_id is required',
        })
      }

      const parsed = ResolveEncroachmentSchema.safeParse(request)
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

      if (existing.eviction_status === 'CLOSED') {
        return Fail({
          code: 'ALREADY_CLOSED',
          message: `Encroachment ${request.encroachment_id} is already CLOSED`,
        })
      }

      const updated = await this.encroachmentRepo.update(request.encroachment_id, {
        eviction_status: 'CLOSED',
        resolution_type: input.resolution_type,
        vacated_date: input.vacated_date,
        certificate_file_id: input.certificate_file_id ?? null,
        resolution_remarks: input.remarks ?? null,
        resolved_ts: nowEpoch(),
      })

      return Ok(updated)
    } catch (error: any) {
      return Fail({
        code: 'INTERNAL_ERROR',
        message: error.message || 'An unexpected error occurred while resolving encroachment',
      })
    }
  }
}
