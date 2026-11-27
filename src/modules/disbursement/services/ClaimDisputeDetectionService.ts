/**
 * Claim Dispute Detection Service (Module 8 - Task 3).
 *
 * Inspects claims.grievance to automatically detect whether a claimant or claim
 * is under an active dispute (e.g. resolution_type = 'DISPUTED' or grievances indicating
 * title dispute, competing heir claims, or judicial tribunal referrals).
 * Surfaces dispute flags and suggested actions (TRIBUNAL_DEPOSIT).
 */

import { db } from '@/lib/db'

export interface ClaimDisputeInfo {
  is_disputed: boolean
  dispute_reason: string | null
  suggested_action: 'TRIBUNAL_DEPOSIT' | 'PROCEED'
  grievance_id?: string | null
  grievance_code?: string | null
  resolution_type?: string | null
}

export class ClaimDisputeDetectionService {
  constructor(private readonly prismaClient: any = db) {}

  /**
   * Detects active dispute on a given claim or citizen.
   */
  async detectDisputeForClaim(claimId?: string | null, citizenId?: string | null): Promise<ClaimDisputeInfo> {
    if (!claimId && !citizenId) {
      return { is_disputed: false, dispute_reason: null, suggested_action: 'PROCEED' }
    }

    try {
      let grievances: any[] = []

      if (typeof this.prismaClient.grievance?.findMany === 'function') {
        const orConditions: any[] = []
        if (claimId) {
          orConditions.push({ claim_id: claimId }, { related_id: claimId })
        }
        if (citizenId) {
          orConditions.push({ complainant_citizen_id: citizenId })
        }

        grievances = await this.prismaClient.grievance.findMany({
          where: {
            OR: orConditions,
          },
        })
      } else if (typeof this.prismaClient.$queryRaw === 'function') {
        grievances = await this.prismaClient.$queryRaw`
          SELECT id, grievance_code, claim_id, description, capa_status, resolution_type, resolution_note, resolution, resolved_at
          FROM claims.grievance
          WHERE (${claimId ? claimId : null} IS NOT NULL AND (claim_id = ${claimId} OR related_id = ${claimId}))
             OR (${citizenId ? citizenId : null} IS NOT NULL AND complainant_citizen_id = ${citizenId}::uuid)
        `.catch(() => [])
      }

      if (!Array.isArray(grievances) || grievances.length === 0) {
        return { is_disputed: false, dispute_reason: null, suggested_action: 'PROCEED' }
      }

      for (const g of grievances) {
        const resolutionType = String(g.resolution_type || '').toUpperCase()
        const capaStatus = String(g.capa_status || g.status || 'OPEN').toUpperCase()
        const isResolved = Boolean(g.resolved_at) && !['DISPUTED', 'TRIBUNAL'].includes(resolutionType)
        const desc = String(g.description || '').toLowerCase()
        const note = String(g.resolution_note || g.resolution || '').toLowerCase()
        const code = String(g.grievance_code || '').toUpperCase()

        // 1. Explicit DISPUTED or TRIBUNAL resolution_type
        if (resolutionType === 'DISPUTED' || resolutionType === 'TRIBUNAL') {
          return {
            is_disputed: true,
            dispute_reason: g.resolution_note || g.description || 'Statutory dispute marked for Tribunal deposit',
            suggested_action: 'TRIBUNAL_DEPOSIT',
            grievance_id: g.id,
            grievance_code: g.grievance_code,
            resolution_type: resolutionType,
          }
        }

        // 2. Active grievance indicating title dispute / tribunal referral
        const isDisputeKeyword =
          desc.includes('dispute') ||
          desc.includes('title') ||
          desc.includes('tribunal') ||
          desc.includes('court') ||
          desc.includes('ownership') ||
          desc.includes('litigation') ||
          desc.includes('competing') ||
          note.includes('dispute') ||
          note.includes('tribunal') ||
          note.includes('court') ||
          code.includes('DISP') ||
          code.includes('TRIB')

        if (!isResolved && (isDisputeKeyword || ['OPEN', 'UNDER_INVESTIGATION', 'IN_REVIEW', 'SUBMITTED'].includes(capaStatus))) {
          // If the grievance explicitly mentions title/dispute or is unresolved
          if (isDisputeKeyword) {
            return {
              is_disputed: true,
              dispute_reason: g.description || g.resolution_note || 'Active title dispute in claims.grievance',
              suggested_action: 'TRIBUNAL_DEPOSIT',
              grievance_id: g.id,
              grievance_code: g.grievance_code,
              resolution_type: resolutionType || 'DISPUTED',
            }
          }
        }
      }

      return { is_disputed: false, dispute_reason: null, suggested_action: 'PROCEED' }
    } catch (err: any) {
      console.warn('[ClaimDisputeDetectionService] Error evaluating dispute:', err?.message)
      return { is_disputed: false, dispute_reason: null, suggested_action: 'PROCEED' }
    }
  }

  /**
   * Evaluates an array of order lines for any active disputes.
   */
  async detectDisputeForLines(
    lines: Array<{ claim_id?: string | null; paf_id?: string | null }>,
    citizenId?: string | null
  ): Promise<ClaimDisputeInfo> {
    if (!Array.isArray(lines) || lines.length === 0) {
      return { is_disputed: false, dispute_reason: null, suggested_action: 'PROCEED' }
    }

    for (const line of lines) {
      if (line.claim_id) {
        const res = await this.detectDisputeForClaim(line.claim_id, citizenId)
        if (res.is_disputed) {
          return res
        }
      }
    }

    if (citizenId) {
      return this.detectDisputeForClaim(null, citizenId)
    }

    return { is_disputed: false, dispute_reason: null, suggested_action: 'PROCEED' }
  }
}

export const claimDisputeDetectionService = new ClaimDisputeDetectionService()
