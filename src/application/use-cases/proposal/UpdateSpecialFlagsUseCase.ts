/**
 * Update Special Land Flags Use Case
 * Allows manual override of special land classification flags when auto-detection fails
 */
import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository'
import { SpecialLandFlagsSchema, SpecialLandFlagsInput } from '@/shared/schemas/proposal.schema'

export interface UpdateSpecialFlagsRequest extends SpecialLandFlagsInput {
  proposalId: string
  actor: string
}

export interface UpdateSpecialFlagsResponse {
  proposalId: string
  updatedFlags: Record<string, boolean>
}

export class UpdateSpecialFlagsUseCase
  implements IUseCase<UpdateSpecialFlagsRequest, UpdateSpecialFlagsResponse> {
  constructor(private readonly proposalRepository: IProposalRepository) {}

  async execute(request: UpdateSpecialFlagsRequest): Promise<Result<UpdateSpecialFlagsResponse>> {
    try {
      if (!request.actor) {
        return Fail('validation.required_user')
      }

      const { actor, proposalId, ...flagsData } = request

      // Validate at least one flag is provided
      const hasAnyFlag = Object.values(flagsData).some(v => v !== undefined)
      if (!hasAnyFlag) {
        return Fail('At least one flag must be provided')
      }

      const parseResult = SpecialLandFlagsSchema.safeParse(flagsData)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const proposal = await this.proposalRepository.findById(proposalId)
      if (!proposal) {
        return Fail(`Proposal not found: ${proposalId}`)
      }

      // Update only the provided flags
      const updatedFlags: Record<string, boolean> = {}
      for (const [key, value] of Object.entries(parseResult.data)) {
        if (value !== undefined) {
          ;(proposal as any)[key] = value
          updatedFlags[key] = value
        }
      }

      await this.proposalRepository.save(proposal)

      return Ok({
        proposalId,
        updatedFlags,
      })
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}