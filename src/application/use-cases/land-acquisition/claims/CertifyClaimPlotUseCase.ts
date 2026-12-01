import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import { SyncVerifiedLandOwnerUseCase } from '@/application/use-cases/land-acquisition/claims/SyncVerifiedLandOwnerUseCase'
import { WORKFLOW_STAGE, dbValueToWorkflowStage } from '@/core/config/workflow-stages'

export interface CertifyClaimPlotDTO {
  claimId: string
  plotIds: string[]
  titleApprovalStatus: string
  scrutinyRemarks?: string
  legalSearchingDocId?: string
  actor: string
}

export interface CertifyClaimPlotResult {
  success: boolean
  count: number
  allPlotsApproved: boolean
  landOwnerSynced: boolean
}

export class CertifyClaimPlotUseCase implements IUseCase<CertifyClaimPlotDTO, CertifyClaimPlotResult> {
  constructor(
    private claimRepo: IClaimRepository,
    private syncVerifiedLandOwnerUseCase: SyncVerifiedLandOwnerUseCase
  ) {}

  async execute(dto: CertifyClaimPlotDTO): Promise<Result<CertifyClaimPlotResult>> {
    try {
      if (!dto.claimId) return Fail('Claim ID is required')
      if (!dto.plotIds || dto.plotIds.length === 0) {
        return Fail('At least one plot ID is required')
      }
      if (!dto.titleApprovalStatus) {
        return Fail('title_approval_status (APPROVED | MODIFY_REQUIRED | REJECTED) is required')
      }

      const res = await this.claimRepo.certifyPlots(
        dto.claimId,
        dto.plotIds,
        dto.titleApprovalStatus,
        dto.scrutinyRemarks,
        dto.legalSearchingDocId
      )

      let landOwnerSynced = false
      if (dbValueToWorkflowStage(dto.titleApprovalStatus) === WORKFLOW_STAGE.APPROVED && res.allPlotsApproved) {
        const syncRes = await this.syncVerifiedLandOwnerUseCase.execute({
          claimId: dto.claimId,
          actor: dto.actor || 'system',
        })
        landOwnerSynced = syncRes.isSuccess
      }

      return Ok({
        success: true,
        count: res.updatedCount,
        allPlotsApproved: res.allPlotsApproved,
        landOwnerSynced,
      })
    } catch (err: any) {
      console.error('[CertifyClaimPlotUseCase] Failed:', err)
      return Fail(err.message || 'Failed to certify plot')
    }
  }
}
