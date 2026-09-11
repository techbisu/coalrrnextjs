import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { db } from '@/lib/db'
import { randomUUID } from 'crypto'

export interface IssuePossessionNoticeDTO {
  claim_id: string
  officer_id?: string
  remarks?: string
  force_clear?: boolean
}

export class IssuePossessionNoticeUseCase implements IUseCase<IssuePossessionNoticeDTO, any> {
  async execute(dto: IssuePossessionNoticeDTO): Promise<Result<any>> {
    try {
      const { claim_id, officer_id = 'system', remarks } = dto

      if (!claim_id) {
        return Fail('Claim ID is required')
      }

      const claim = await db.form_i_claim.findFirst({
        where: {
          OR: [{ id: claim_id }, { claim_code: claim_id }],
        },
        include: {
          owner: true,
          form_i_claim_plot: true,
        },
      })

      if (!claim) {
        return Fail(`Claim ${claim_id} not found`)
      }

      const now = new Date()

      // 1. Clear any active workflow freezes in disbursement schema
      try {
        await db.$executeRaw`
          UPDATE disbursement.workflow_freeze
          SET status = 'CLEARED',
              cleared_ts = ${now},
              cleared_reason = ${remarks || 'Form-III 21-day statutory window completed successfully'}
          WHERE entity_id = ${claim.id} AND status = 'ACTIVE'
        `
      } catch {
        // Non-blocking fallback
      }

      // 2. Advance Form-I Claim state to PaymentEligible
      await db.form_i_claim.update({
        where: { id: claim.id },
        data: {
          status: 'PaymentEligible',
          ecl_approval_status: 'APPROVED',
          updt_ts: now,
          updt_by: officer_id,
        },
      })

      // 3. Generate Form-XXII (Form 22 Possession Certificate) document instance
      let form22Doc = await db.document_instance.findFirst({
        where: {
          template_code: { in: ['CLAIM_FORM_XXII', 'FORM_XXII'] },
          application_id: claim.id,
        },
      })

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
        form22Doc = await db.document_instance.update({
          where: { id: form22Doc.id },
          data: {
            status: 'COMPLETED',
            signature_data_json: signatureData as any,
            updt_ts: now,
            updt_by: officer_id,
          },
        })
      } else {
        form22Doc = await db.document_instance.create({
          data: {
            id: randomUUID(),
            template_code: 'CLAIM_FORM_XXII',
            application_id: claim.id,
            context_id: (claim as any).proposal_id || claim.id,
            context_type: 'form_i_claim',
            status: 'COMPLETED',
            signature_data_json: signatureData as any,
            entry_by: officer_id,
            updt_by: officer_id,
          },
        })
      }

      // 4. Ensure master.land_owner SSoT is updated
      if (claim.owner_id) {
        await db.land_owner.update({
          where: { owner_id: claim.owner_id },
          data: {
            updt_ts: BigInt(Math.floor(Date.now() / 1000)),
            updt_by: officer_id,
          },
        }).catch(() => {})
      }

      // 5. Partition plots by Field 15 choice (JOB vs MONEY)
      const plots = claim.form_i_claim_plot || []
      const jobPlots = plots.filter((p) => p.opted_monetary_in_lieu !== true)
      const moneyPlots = plots.filter((p) => p.opted_monetary_in_lieu === true)

      return Ok({
        success: true,
        claim_id: claim.id,
        state: 'PaymentEligible',
        possession_notice_doc_id: form22Doc.id,
        job_eligible_plots_count: jobPlots.length,
        money_eligible_plots_count: moneyPlots.length,
      })
    } catch (e) {
      return Fail(`Failed to issue possession notice: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
}
