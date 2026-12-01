/**
 * Prisma Convergence Repository Implementation.
 *
 * Implements IConvergenceRepository using Prisma Client for multi-schema lookups
 * across claims, payroll, possession, and paf.
 */

import { db } from '@/lib/db'
import { IConvergenceRepository } from '@/modules/disbursement/interfaces/IConvergenceRepository'
import { ConvergenceCandidateInput } from '@/modules/disbursement/interfaces/IConvergenceService'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { CLAIM_STATES } from '@/core/config/claims.config'

export class PrismaConvergenceRepository implements IConvergenceRepository {
  async getClaimConvergenceData(claimId: string): Promise<ConvergenceCandidateInput | null> {
    const claim = await db.form_i_claim.findUnique({
      where: { id: claimId },
      include: {
        compensation_payroll_line: {
          include: {
            compensation_payroll: true,
          },
        },
      },
    })

    if (!claim) {
      return null
    }

    let acqModeId = claim.acq_mode_id ? Number(claim.acq_mode_id) : undefined
    let deedRegNo: string | null = null
    if (claim.proposal_id) {
      const proposal = await Promise.resolve(
        db.acq_proposal.findUnique({
          where: { proposal_id: claim.proposal_id },
          select: { acq_mode_id: true, deed_reg_no: true },
        })
      ).catch(() => null)
      if (proposal?.acq_mode_id) {
        acqModeId = Number(proposal.acq_mode_id)
      }
      if (proposal?.deed_reg_no) {
        deedRegNo = proposal.deed_reg_no
      }
    }

    const effectiveModeId = acqModeId ?? ACQ_MODE_ID.CBA
    const isDirectPurchase = effectiveModeId === ACQ_MODE_ID.DIRECT_PURCHASE
    const isRfctlarr = effectiveModeId === ACQ_MODE_ID.RFCTLARR

    // Resolve associated disbursement order_type when available
    let orderType: string | null = null
    const linkedOrderLine = await Promise.resolve(
      db.order_line?.findFirst?.({
        where: { claim_id: claimId },
        select: { order: { select: { order_type: true } } },
      })
    ).catch(() => null)
    if (linkedOrderLine?.order?.order_type) {
      orderType = linkedOrderLine.order.order_type
    } else if (claim.proposal_id) {
      const proposalOrder = await Promise.resolve(
        db.order?.findFirst?.({
          where: { proposal_id: claim.proposal_id },
          orderBy: { entry_ts: 'desc' },
          select: { order_type: true },
        })
      ).catch(() => null)
      orderType = proposalOrder?.order_type ?? null
    }

    // 1. Award state
    let awardState: string | null = null
    const firstLine = claim.compensation_payroll_line?.[0]
    if (firstLine?.compensation_payroll?.state) {
      awardState = firstLine.compensation_payroll.state
    } else if (claim.proposal_id) {
      const payroll = await Promise.resolve(
        db.compensation_payroll.findFirst({
          where: { proposal_id: claim.proposal_id },
          orderBy: { entry_ts: 'desc' },
          select: { state: true },
        })
      ).catch(() => null)
      if (payroll) {
        awardState = payroll.state
      }
    }

    // 2. Claim state
    const claimState = claim.state || CLAIM_STATES.DRAFTING

    // 3. Possession status
    let possessionStatus = 'PENDING'
    if (isDirectPurchase) {
      possessionStatus = 'TAKEN' // DP bypasses physical possession per BR-4
    } else if (claim.proposal_id) {
      const lockedPossession = await Promise.resolve(
        db.record.findFirst({
          where: {
            proposal_id: claim.proposal_id,
            status: WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED,
            superseded_by: null,
          },
        })
      ).catch(() => null)
      if (lockedPossession) {
        possessionStatus = 'TAKEN'
      } else {
        const plotSchedule = await Promise.resolve(
          db.plot_schedule.findFirst({
            where: {
              proposal_id: claim.proposal_id,
              poss_status: 'TAKEN',
              del_ts: null,
            },
          })
        ).catch(() => null)
        if (plotSchedule) {
          possessionStatus = 'TAKEN'
        }
      }
    }

    // 4. PAF Census state
    let censusState = 'INTAKE'
    if (claim.proposal_id) {
      const pafFamily = await Promise.resolve(
        db.paf_family.findFirst({
          where: {
            proposal_id: claim.proposal_id,
            ...(claim.owner_id ? { owner_id: claim.owner_id } : {}),
            superseded_by: null,
          },
          select: { census_state: true },
        })
      ).catch(() => null)
      if (pafFamily?.census_state) {
        censusState = pafFamily.census_state
      }
    }

    return {
      claim_id: claim.id,
      payroll_line_id: firstLine?.id ?? null,
      payroll_id: firstLine?.payroll_id ?? null,
      proposal_id: claim.proposal_id,
      plot_id: claim.plot_id ?? null,
      acq_mode_id: effectiveModeId,
      order_type: orderType,
      is_section_38_deposit: isRfctlarr,
      deed_reg_no: deedRegNo,
      award_state: awardState,
      claim_state: claimState,
      match_status: claim.match_status ?? null,
      possession_status: possessionStatus,
      census_state: censusState,
      is_direct_purchase: isDirectPurchase,
    }
  }

  async getLineConvergenceData(payrollLineId: string): Promise<ConvergenceCandidateInput | null> {
    const line = await db.compensation_payroll_line.findUnique({
      where: { id: payrollLineId },
      include: {
        compensation_payroll: true,
        form_i_claim: true,
      },
    })

    if (!line) {
      return null
    }

    const lineOrder = await Promise.resolve(
      db.order_line?.findUnique?.({
        where: { payroll_line_id: payrollLineId },
        select: { order: { select: { order_type: true } } },
      })
    ).catch(() => null)

    if (line.claim_id) {
      const claimData = await this.getClaimConvergenceData(line.claim_id)
      if (claimData) {
        return {
          ...claimData,
          order_type: lineOrder?.order?.order_type ?? claimData.order_type ?? null,
          is_section_38_deposit:
            (claimData.acq_mode_id != null &&
              Number(claimData.acq_mode_id) === ACQ_MODE_ID.RFCTLARR) ||
            Boolean(claimData.is_section_38_deposit),
          payroll_line_id: line.id,
          payroll_id: line.payroll_id,
        }
      }
    }

    const payroll = line.compensation_payroll
    const acqModeId = payroll?.acq_mode_id ? Number(payroll.acq_mode_id) : ACQ_MODE_ID.CBA
    const isDirectPurchase = acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE
    const isRfctlarr = acqModeId === ACQ_MODE_ID.RFCTLARR

    let lineDeedRegNo: string | null = null
    let possessionStatus = isDirectPurchase ? 'TAKEN' : 'PENDING'
    let censusState = 'INTAKE'

    if (payroll?.proposal_id) {
      const p = await Promise.resolve(
        db.acq_proposal.findUnique({
          where: { proposal_id: payroll.proposal_id },
          select: { deed_reg_no: true },
        })
      ).catch(() => null)
      lineDeedRegNo = p?.deed_reg_no ?? null

      if (!isDirectPurchase) {
        const lockedPossession = await Promise.resolve(
          db.record.findFirst({
            where: {
              proposal_id: payroll.proposal_id,
              status: WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED,
              superseded_by: null,
            },
          })
        ).catch(() => null)
        if (lockedPossession) {
          possessionStatus = 'TAKEN'
        } else {
          const takenPlot = await Promise.resolve(
            db.plot_schedule.findFirst({
              where: {
                proposal_id: payroll.proposal_id,
                poss_status: 'TAKEN',
                del_ts: null,
              },
            })
          ).catch(() => null)
          if (takenPlot) {
            possessionStatus = 'TAKEN'
          }
        }
      }

      const pafFamily = await Promise.resolve(
        db.paf_family.findFirst({
          where: {
            proposal_id: payroll.proposal_id,
            superseded_by: null,
          },
          select: { census_state: true },
        })
      ).catch(() => null)
      if (pafFamily?.census_state) {
        censusState = pafFamily.census_state
      }
    }

    return {
      payroll_line_id: line.id,
      payroll_id: line.payroll_id,
      proposal_id: payroll?.proposal_id ?? null,
      plot_id: line.form_i_claim?.plot_id ?? null,
      acq_mode_id: acqModeId,
      order_type: lineOrder?.order?.order_type ?? null,
      is_section_38_deposit: isRfctlarr,
      deed_reg_no: lineDeedRegNo,
      award_state: payroll?.state ?? null,
      claim_state: line.form_i_claim?.state ?? null,
      match_status: line.form_i_claim?.match_status ?? null,
      possession_status: possessionStatus,
      census_state: censusState,
      is_direct_purchase: isDirectPurchase,
    }
  }

  async getProposalClaimsConvergenceData(proposalId: string): Promise<ConvergenceCandidateInput[]> {
    const claims = await db.form_i_claim.findMany({
      where: { proposal_id: proposalId },
      select: { id: true },
    })

    const results: ConvergenceCandidateInput[] = []
    for (const c of claims) {
      const data = await this.getClaimConvergenceData(c.id)
      if (data) {
        results.push(data)
      }
    }
    return results
  }
}
