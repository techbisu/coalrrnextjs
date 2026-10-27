/**
 * Prisma Convergence Repository Implementation.
 *
 * Implements IConvergenceRepository using Prisma Client for multi-schema lookups
 * across claims, payroll, possession, and paf.
 */

import { db } from '@/lib/db'
import { IConvergenceRepository } from '@/modules/disbursement/interfaces/IConvergenceRepository'
import { ConvergenceCandidateInput } from '@/modules/disbursement/interfaces/IConvergenceService'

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
    if (!acqModeId && claim.proposal_id) {
      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: claim.proposal_id },
        select: { acq_mode_id: true },
      })
      if (proposal?.acq_mode_id) {
        acqModeId = Number(proposal.acq_mode_id)
      }
    }

    const isDirectPurchase = acqModeId === 6

    // 1. Award state
    let awardState: string | null = null
    const firstLine = claim.compensation_payroll_line?.[0]
    if (firstLine?.compensation_payroll?.state) {
      awardState = firstLine.compensation_payroll.state
    } else if (claim.proposal_id) {
      const payroll = await db.compensation_payroll.findFirst({
        where: { proposal_id: claim.proposal_id },
        orderBy: { entry_ts: 'desc' },
        select: { state: true },
      })
      if (payroll) {
        awardState = payroll.state
      }
    }

    // 2. Claim state
    const claimState = claim.state || claim.status || 'Drafting'

    // 3. Possession status
    let possessionStatus = 'PENDING'
    if (isDirectPurchase) {
      possessionStatus = 'TAKEN' // DP bypasses physical possession per BR-4
    } else if (claim.proposal_id) {
      const lockedPossession = await db.record.findFirst({
        where: {
          proposal_id: claim.proposal_id,
          status: 'SIGNED_LOCKED',
        },
      })
      if (lockedPossession) {
        possessionStatus = 'TAKEN'
      } else {
        const plotSchedule = await db.plot_schedule.findFirst({
          where: {
            proposal_id: claim.proposal_id,
            poss_status: 'TAKEN',
            del_ts: null,
          },
        })
        if (plotSchedule) {
          possessionStatus = 'TAKEN'
        }
      }
    }

    // 4. PAF Census state
    let censusState = 'INTAKE'
    if (claim.proposal_id) {
      const pafFamily = await db.paf_family.findFirst({
        where: {
          proposal_id: claim.proposal_id,
          ...(claim.owner_id ? { owner_id: claim.owner_id } : {}),
          superseded_by: null,
        },
        select: { census_state: true },
      })
      if (pafFamily?.census_state) {
        censusState = pafFamily.census_state
      }
    }

    return {
      claim_id: claim.id,
      payroll_line_id: firstLine?.id ?? null,
      payroll_id: firstLine?.payroll_id ?? null,
      proposal_id: claim.proposal_id,
      acq_mode_id: acqModeId ?? 1,
      award_state: awardState,
      claim_state: claimState,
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

    if (line.claim_id) {
      const claimData = await this.getClaimConvergenceData(line.claim_id)
      if (claimData) {
        return {
          ...claimData,
          payroll_line_id: line.id,
          payroll_id: line.payroll_id,
        }
      }
    }

    const payroll = line.compensation_payroll
    const acqModeId = payroll?.acq_mode_id ? Number(payroll.acq_mode_id) : 1
    const isDirectPurchase = acqModeId === 6

    return {
      payroll_line_id: line.id,
      payroll_id: line.payroll_id,
      proposal_id: payroll?.proposal_id ?? null,
      acq_mode_id: acqModeId,
      award_state: payroll?.state ?? null,
      claim_state: line.form_i_claim?.state ?? line.form_i_claim?.status ?? null,
      possession_status: isDirectPurchase ? 'TAKEN' : 'PENDING',
      census_state: 'INTAKE',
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
