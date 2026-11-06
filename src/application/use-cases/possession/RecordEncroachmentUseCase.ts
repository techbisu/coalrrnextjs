import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  RecordEncroachmentSchema,
  RecordEncroachmentInput,
} from '@/shared/schemas/encroachment.schema'
import {
  IEncroachmentRepository,
  EncroachmentRecord,
} from '@/modules/possession/interfaces/IEncroachmentRepository'
import { IPossessionRepository } from '@/modules/possession/interfaces/IPossessionRepository'

export interface DomainError {
  code: string
  message: string
  details?: unknown
}

export class RecordEncroachmentUseCase
  implements IUseCase<RecordEncroachmentInput, EncroachmentRecord, DomainError>
{
  constructor(
    private readonly encroachmentRepo: IEncroachmentRepository,
    private readonly possessionRepo?: IPossessionRepository
  ) {}

  async execute(
    request: RecordEncroachmentInput
  ): Promise<Result<EncroachmentRecord, DomainError>> {
    try {
      const parsed = RecordEncroachmentSchema.safeParse(request)
      if (!parsed.success) {
        return Fail({
          code: 'VALIDATION_FAILED',
          message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', '),
          details: parsed.error.format(),
        })
      }

      const input = parsed.data

      // Validate plot existence if possession repository is injected
      if (this.possessionRepo && typeof (this.possessionRepo as any).findPlotsByProposalId === 'function') {
        const plots = await (this.possessionRepo as any).findPlotsByProposalId(input.proposal_id)
        if (plots && Array.isArray(plots) && plots.length > 0) {
          const plotExists = plots.some(
            (p: any) =>
              String(p.plot_id || p.id || p.schedule_id) === String(input.plot_id) ||
              String(p.plot_no) === String(input.plot_id)
          )
          if (!plotExists) {
            return Fail({
              code: 'PLOT_NOT_FOUND',
              message: `Plot ${input.plot_id} does not exist under proposal ${input.proposal_id}`,
            })
          }
        }
      }

      // Persist encroachment record in DETECTED status
      const created = await this.encroachmentRepo.create({
        ...input,
        eviction_status: 'DETECTED',
      })

      return Ok(created)
    } catch (error: any) {
      return Fail({
        code: 'INTERNAL_ERROR',
        message: error.message || 'An unexpected error occurred while recording encroachment',
      })
    }
  }
}
