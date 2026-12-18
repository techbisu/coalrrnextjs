import { ok, badRequest, forbidden, serverError, unauthorized, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { db } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES, normalizeCheckableEntityType } from '@/core/config/module-codes.config'
import { employmentConfig } from '@/core/config/employment.config'
import { employmentRepository } from '@/infrastructure/di/modules/employment.di'
import { workflowFreezeService } from '@/core/workflow/services/WorkflowFreezeService'

function parseOptionalDate(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  const parsed = new Date(String(value))
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

// Allowed milestone codes per entity type
const ALLOWED_MILESTONES: Record<string, string[]> = {
  [CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION]: [
    'SCREENING_COMMITTEE_CLEARANCE',
    'MEDICAL_FITNESS_CERTIFICATE',
    'POLICE_VERIFICATION_CLEARANCE',
    'GAZETTE_PUBLICATION',
    'DIRECTOR_PERSONNEL_SANCTION',
    'CMD_SANCTION',
    'BOARD_RESOLUTION',
    'APPOINTMENT_ISSUED',
    'FORM_A_EXECUTED',
  ],
  [CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE]: [
    'SECTION_4_NOTIFICATION',
    'SECTION_7_NOTIFICATION',
    'SECTION_9_NOTIFICATION',
    'SECTION_11_NOTIFICATION',
    'MUTATION_COMPLETED',
    'FORM_XXII_ISSUE',
    'CMD_SANCTION',
    'POSSESSION_TAKEN',
  ],
  [CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL]: [
    'AWARD_PUBLICATION',
    'CMD_SANCTION',
    'BOARD_SANCTION',
    'MUTATION_COMPLETED',
  ],
  [CHECKABLE_ENTITY_TYPES.RNR_PAYROLL]: [
    'RNR_AWARD_APPROVAL',
    'DIRECTOR_CONSENT',
    'CMD_SANCTION',
    'BOARD_RESOLUTION',
  ],
  [CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT]: [
    'ALLOTMENT_ORDER_ISSUED',
    'POSSESSION_HANDOVER',
  ],
  [CHECKABLE_ENTITY_TYPES.PAF_FAMILY]: [
    'PAF_CENSUS_LOCKED',
    'PAF_CARD_GENERATED',
  ],
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ entityType: string; entityId: string }> }
) {
  try {
    const { entityType, entityId } = await params
    const auth = await authorizeApi(['milestone.record', 'milestone.view'])
    if (!auth.success) return auth.response

    const body = await readJson<{
      milestone_code?: string
      milestone_type?: string
      outcome: 'COMPLETED' | 'PENDING' | 'REJECTED'
      reference_no?: string
      document_id?: string
      remarks?: string
      authority?: string
      dispatch_date?: string
      received_at?: string
      received_date?: string
    }>(req)

    const milestoneCode = body?.milestone_code || body?.milestone_type
    const authority = body?.authority

    if (!milestoneCode) {
      return badRequest('milestone_code is required')
    }

    if (!['COMPLETED', 'PENDING', 'REJECTED'].includes(body.outcome)) {
      return badRequest('outcome must be COMPLETED, PENDING, or REJECTED')
    }

    // Validate entity type
    const canonicalEntityType = normalizeCheckableEntityType(entityType)
    if (!ALLOWED_MILESTONES[canonicalEntityType]?.includes(milestoneCode)) {
      return badRequest(
        `Milestone code '${milestoneCode}' not allowed for entity type '${canonicalEntityType}'. ` +
          `Allowed: ${ALLOWED_MILESTONES[canonicalEntityType]?.join(', ') || 'none'}`
      )
    }

    // Verify entity exists
    const entityExists = await checkEntityExists(canonicalEntityType, entityId)
    if (!entityExists) {
      return badRequest(`Entity '${entityId}' not found for type '${canonicalEntityType}'`)
    }

    // Enforce generic workflow freeze lock
    const freezeCheck = await workflowFreezeService.assertEntityUnfrozen(canonicalEntityType, entityId)
    if (freezeCheck.isFailure) {
      return forbidden(freezeCheck.error)
    }

    const repo = employmentRepository
    const existing = await repo.findMilestoneByType(canonicalEntityType, entityId, milestoneCode)
    const sentAt = parseOptionalDate(body.dispatch_date)
    const receivedAt = parseOptionalDate(body.received_at ?? body.received_date)

    let milestone
    if (existing) {
      // Update existing
      milestone = await repo.updateMilestone(existing.id, {
        outcome: body.outcome,
        reference_no: body.reference_no ?? existing.reference_no,
        document_id: body.document_id ?? existing.document_id,
        remarks: body.remarks ?? existing.remarks,
        authority_name: authority ?? existing.authority_name,
        ...(sentAt !== undefined ? { sent_at: sentAt } : {}),
        ...(receivedAt !== undefined ? { received_at: receivedAt } : {}),
        updt_ts: new Date(),
        updt_by: auth.user.id.toString(),
      })
    } else {
      // Create new
      milestone = await repo.createMilestone({
        entity_type: canonicalEntityType,
        entity_id: entityId,
        milestone_type: milestoneCode,
        outcome: body.outcome,
        reference_no: body.reference_no ?? null,
        document_id: body.document_id ?? null,
        remarks: body.remarks ?? null,
        authority_name: authority ?? null,
        sent_at: sentAt ?? null,
        received_at: receivedAt ?? null,
        entry_by: auth.user.id.toString(),
        updt_by: auth.user.id.toString(),
      })
    }

    // Audit log
    await db.activity_log.create({
      data: {
        activity: 'MILESTONE_RECORDED',
        action_by: auth.user.id,
        table_name: canonicalEntityType,
      },
    })

    // Auto-sync police_clearance_verified on completed police verification milestone
    if (
      canonicalEntityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION &&
      milestone.milestone_type === 'POLICE_VERIFICATION_CLEARANCE' &&
      milestone.outcome === 'COMPLETED'
    ) {
      try {
        await repo.syncEmploymentPoliceClearance(entityId, auth.user.id.toString())
      } catch (e) {
        console.warn('Failed to sync police_clearance_verified:', e)
      }
    }

    // Sync medical_fitness_verified when MEDICAL_FITNESS_CERTIFICATE is recorded
    if (
      canonicalEntityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION &&
      milestone.milestone_type === employmentConfig.milestoneCodes.MEDICAL_FITNESS &&
      (milestone.outcome === 'COMPLETED' || milestone.outcome === 'REJECTED')
    ) {
      const isCompleted = milestone.outcome === 'COMPLETED'
      await repo.syncEmploymentMedicalVerification(
        entityId,
        isCompleted,
        auth.user.id.toString(),
        isCompleted ? employmentConfig.medicalBoard.statuses.FIT : employmentConfig.medicalBoard.statuses.UNFIT
      )
    }

    return ok({
      success: true,
      milestone: {
        id: milestone.id,
        entity_type: milestone.entity_type,
        entity_id: milestone.entity_id,
        milestone_code: milestone.milestone_type,
        outcome: milestone.outcome,
        reference_no: milestone.reference_no,
        document_id: milestone.document_id,
        remarks: milestone.remarks,
        entry_by: milestone.entry_by,
        entry_ts: milestone.entry_ts,
        updt_ts: milestone.updt_ts,
      },
    })
  } catch (e) {
    return serverError('Failed to record milestone', e instanceof Error ? e.message : String(e))
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ entityType: string; entityId: string }> }
) {
  try {
    const { entityType, entityId } = await params
    const auth = await authorizeApi('milestone.view')
    if (!auth.success) return auth.response

    const canonicalEntityType = normalizeCheckableEntityType(entityType)

    const milestones = await db.manual_milestone.findMany({
      where: {
        entity_type: canonicalEntityType,
        entity_id: entityId,
      },
      orderBy: { entry_ts: 'desc' },
    })

    return ok({
      milestones: milestones.map(m => ({
        id: m.id,
        entity_type: m.entity_type,
        entity_id: m.entity_id,
        milestone_type: m.milestone_type,
        milestone_code: m.milestone_type,
        authority_name: m.authority_name,
        outcome: m.outcome,
        reference_no: m.reference_no,
        document_id: m.document_id,
        remarks: m.remarks,
        entry_by: m.entry_by,
        entry_ts: m.entry_ts,
        updt_ts: m.updt_ts,
      }))
    })
  } catch (e) {
    return serverError('Failed to fetch milestones', e instanceof Error ? e.message : String(e))
  }
}

async function checkEntityExists(entityType: string, entityId: string): Promise<boolean> {
  try {
    switch (entityType) {
      case CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION:
        return !!(await db.application.findUnique({ where: { application_id: entityId }, select: { application_id: true } }))
      case CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE:
        return !!(await db.acq_proposal.findUnique({ where: { proposal_id: entityId }, select: { proposal_id: true } }))
      case CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL:
        return !!(await db.compensation_payroll.findUnique({ where: { id: entityId }, select: { id: true } }))
      case CHECKABLE_ENTITY_TYPES.RNR_PAYROLL:
        return !!(await db.payroll.findUnique({ where: { id: entityId }, select: { id: true } }))
      case CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT:
        return !!(await db.plot_allotment.findUnique({ where: { allotment_id: entityId }, select: { allotment_id: true } }))
      case CHECKABLE_ENTITY_TYPES.PAF_FAMILY:
        return !!(await db.paf_family.findUnique({ where: { paf_id: entityId }, select: { paf_id: true } }))
      case CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE:
        return !!(await db.acq_proposal.findUnique({ where: { proposal_id: entityId }, select: { proposal_id: true } }))
      default:
        return false
    }
  } catch {
    return false
  }
}