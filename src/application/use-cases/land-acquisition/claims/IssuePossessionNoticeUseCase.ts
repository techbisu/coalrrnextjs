import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { randomUUID } from 'crypto'
import type { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import { PrismaClaimRepository } from '@/infrastructure/persistence/repositories/PrismaClaimRepository'
import type { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { PrismaDocumentInstanceRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository'
import { CLAIM_STATES } from '@/core/config/claims.config'

export interface IssuePossessionNoticeDTO {
  claim_id: string
  officer_id?: string
  remarks?: string
  force_clear?: boolean
}

export class IssuePossessionNoticeUseCase implements IUseCase<IssuePossessionNoticeDTO, any> {
  constructor(
    private readonly claimRepository: IClaimRepository = new PrismaClaimRepository(),
    private readonly documentInstanceRepository: IDocumentInstanceRepository = new PrismaDocumentInstanceRepository()
  ) {}

  async execute(dto: IssuePossessionNoticeDTO): Promise<Result<any>> {
    try {
      const { claim_id, officer_id = 'system', remarks } = dto

      if (!claim_id) {
        return Fail('Claim ID is required')
      }

      const claim = await this.claimRepository.findClaimByIdOrCode(claim_id)

      if (!claim) {
        return Fail(`Claim ${claim_id} not found`)
      }

      const now = new Date()

      // 1. Clear any active workflow freezes in disbursement schema
      await this.claimRepository.clearDisbursementFreezesForClaim(claim.id, remarks, now)

      // 2. Advance Form-I Claim state to PaymentEligible
      await this.claimRepository.updateClaimState(claim.id, {
        state: CLAIM_STATES.PAYMENT_ELIGIBLE,
        ecl_approval_status: 'APPROVED',
        updt_ts: now,
        updt_by: officer_id,
      })

      // 3. Generate Form-XXII (Form 22 Possession Certificate) document instance
      let form22Doc = this.documentInstanceRepository.findByTemplatesAndApplication
        ? await this.documentInstanceRepository.findByTemplatesAndApplication(['CLAIM_FORM_XXII', 'FORM_XXII'], claim.id)
        : await this.documentInstanceRepository.findLatestByTemplateAndApplication('CLAIM_FORM_XXII', claim.id)

      const signatureData = [
        {
          signer: officer_id,
          role: 'ESTATE_OFFICER',
          signed_at: now.toISOString(),
          permission: 'claim.issue_possession_xxii',
          remarks: remarks || 'Possession certificate handed over under statutory compliance',
        },
      ]

      if (form22Doc) {
        form22Doc = await this.documentInstanceRepository.update(form22Doc.document_instance_id, {
          status: 'COMPLETED',
          signature_data_json: signatureData as any,
          updt_ts: now,
          updt_by: officer_id,
        })
      } else {
        form22Doc = await this.documentInstanceRepository.create({
          document_instance_id: randomUUID(),
          template_code: 'CLAIM_FORM_XXII',
          application_id: claim.id,
          context_id: (claim as any).proposal_id || claim.id,
          context_type: 'form_i_claim',
          status: 'COMPLETED',
          signature_data_json: signatureData as any,
          entry_by: officer_id,
          updt_by: officer_id,
        })
      }

      // 4. Partition plots by Field 15 choice (JOB vs MONEY)
      const plots = claim.form_i_claim_plot || []
      const jobPlots = plots.filter((p) => (p as any).opted_monetary_in_lieu !== true)
      const moneyPlots = plots.filter((p) => (p as any).opted_monetary_in_lieu === true)

      return Ok({
        success: true,
        claim_id: claim.id,
        state: CLAIM_STATES.PAYMENT_ELIGIBLE,
        possession_notice_doc_id: form22Doc.document_instance_id,
        job_eligible_plots_count: jobPlots.length,
        money_eligible_plots_count: moneyPlots.length,
      })
    } catch (e) {
      return Fail(`Failed to issue possession notice: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
}
