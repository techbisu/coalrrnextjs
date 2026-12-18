import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, notFound, forbidden, serverError, readJson } from '../../../_lib'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { nowEpoch } from '@/shared/utils/epoch'
import { Audit } from '@/core/audit/services/AuditService'
import { employmentRepository } from '@/infrastructure/di/modules/employment.di'
import { MedicalBoardPatchSchema } from '@/shared/schemas/employment-application.schema'
import { workflowFreezeService } from '@/core/workflow/services/WorkflowFreezeService'

const MB = employmentConfig.medicalBoard
const ALLOWED_STATES_FOR_EDIT = MB.editableStates

function parseReceivedAt(examDate: unknown): Date {
  if (typeof examDate === 'string' && examDate.trim()) {
    const parsed = new Date(examDate)
    if (!Number.isNaN(parsed.getTime())) return parsed
  }
  return new Date()
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authorizeApi(['employment.approve', 'employment.view', '*'])
    if (!auth.success) return auth.response

    const { id } = await params
    const rawBody = await readJson<unknown>(req)
    if (!rawBody || typeof rawBody !== 'object') {
      return badRequest('Invalid JSON payload')
    }

    const parsed = MedicalBoardPatchSchema.safeParse(rawBody)
    if (!parsed.success) {
      return badRequest('Invalid medical board payload', parsed.error.flatten())
    }
    const updates = parsed.data
    const repo = employmentRepository

    const app = await repo.findMedicalBoardApplication(id)
    if (!app) {
      return notFound('EMPLOYMENT_APPLICATION_NOT_FOUND: Application not found')
    }

    const freezeCheck = await workflowFreezeService.assertEntityUnfrozen(
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      app.application_id
    )
    if (freezeCheck.isFailure) {
      return forbidden(freezeCheck.error)
    }

    const isEditableState = (ALLOWED_STATES_FOR_EDIT as readonly string[]).includes(app.state)
    if (!isEditableState) {
      return badRequest(
        `MEDICAL_BOARD_EDIT_FORBIDDEN: Cannot update medical board in state '${app.state}'. ` +
        `Allowed states: ${ALLOWED_STATES_FOR_EDIT.join(', ')}`
      )
    }

    const actorId = String(auth.user?.id || 'system')
    const existingScreeningData = (app.screening_data as Record<string, unknown>) || {}
    const existingMedicalBoard =
      (existingScreeningData.medical_board as Record<string, unknown>) || {}
    const tsSeconds = Number(nowEpoch())

    const effectiveCertificateId =
      updates.form_o_doc_id !== undefined
        ? updates.form_o_doc_id || undefined
        : (existingMedicalBoard.form_o_doc_id as string | undefined)

    const effectiveStatus =
      updates.medical_status ??
      (existingMedicalBoard.medical_status as string | undefined)

    const mergedMedicalBoard: Record<string, unknown> = {
      ...existingMedicalBoard,
      ...updates,
      ...(updates.medical_status ? { status_updated_ts: tsSeconds } : {}),
    }

    if (updates.form_o_doc_id === null) {
      delete mergedMedicalBoard.form_o_doc_id
    }

    if (updates.medical_status) {
      if (effectiveStatus === MB.statuses.FIT) {
        mergedMedicalBoard.completed_ts = tsSeconds
        mergedMedicalBoard.completed_by = actorId
      } else {
        delete mergedMedicalBoard.completed_ts
        delete mergedMedicalBoard.completed_by
      }
    }

    const medicalFitnessVerified = updates.medical_status
      ? effectiveStatus === MB.statuses.FIT
      : Boolean(existingScreeningData.medical_fitness_verified ?? false)

    const updatedApp = await repo.updateMedicalBoardApplication(id, {
      screening_data: {
        ...existingScreeningData,
        medical_board: mergedMedicalBoard,
        medical_fitness_verified: medicalFitnessVerified,
      },
      actorId,
    })

    await Audit.logCustomAction({
      activity: 'MEDICAL_BOARD_UPDATED',
      userId: actorId,
      metadata: {
        module: MODULE_CODES.EMPLOYMENT_APP,
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: id,
        updated_fields: Object.keys(updates),
        previous_medical_status: existingMedicalBoard.medical_status,
        new_medical_status: updates.medical_status,
        application_state: app.state,
      },
    })

    // Store the medical report clearly in one MEDICAL_FITNESS_CERTIFICATE milestone.
    // COMPLETED = Fit, REJECTED = Unfit, PENDING = Deferred/Scheduled.
    const milestoneCode = employmentConfig.milestoneCodes.MEDICAL_FITNESS
    let existingMilestone: Record<string, any> | null = null
    if (updates.medical_status || updates.form_o_doc_id !== undefined) {
      existingMilestone = await repo.findMilestoneByType(
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        id,
        milestoneCode
      )
    }

    const certificateDocId = effectiveCertificateId
      ? String(effectiveCertificateId)
      : (existingMilestone?.document_id ?? null)

    const boardMembers = Array.isArray(mergedMedicalBoard.board_members)
      ? (mergedMedicalBoard.board_members as string[]).filter(Boolean).join(', ')
      : null

    const referenceNo = String(
      mergedMedicalBoard.slip_ref_no ||
        existingMilestone?.reference_no ||
        `${MB.milestoneReferencePrefix}-${String(certificateDocId ?? id).slice(0, 8)}`
    )

    if (
      updates.medical_status &&
      (effectiveStatus === MB.statuses.FIT || effectiveStatus === MB.statuses.UNFIT)
    ) {
      const outcome = effectiveStatus === MB.statuses.FIT ? 'COMPLETED' : 'REJECTED'
      const receivedAt = parseReceivedAt(mergedMedicalBoard.exam_date)
      const milestoneData = {
        outcome,
        reference_no: referenceNo,
        document_id: certificateDocId,
        authority_name: boardMembers || existingMilestone?.authority_name || null,
        received_at: receivedAt,
        remarks: (mergedMedicalBoard.restrictions as string | undefined) || null,
      }

      if (existingMilestone) {
        await repo.updateMilestone(existingMilestone.id, {
          ...milestoneData,
          updt_ts: new Date(),
          updt_by: actorId,
        })
      } else {
        await repo.createMilestone({
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: id,
          milestone_type: milestoneCode,
          ...milestoneData,
          entry_by: actorId,
          updt_by: actorId,
        })
      }
    } else if (
      updates.medical_status &&
      existingMilestone &&
      (effectiveStatus === MB.statuses.DEFERRED ||
        effectiveStatus === MB.statuses.SCHEDULED ||
        effectiveStatus === MB.statuses.PENDING)
    ) {
      await repo.updateMilestone(existingMilestone.id, {
        outcome: 'PENDING',
        received_at: null,
        updt_ts: new Date(),
        updt_by: actorId,
      })
    } else if (existingMilestone && updates.form_o_doc_id !== undefined && certificateDocId) {
      await repo.updateMilestone(existingMilestone.id, {
        document_id: certificateDocId,
        updt_ts: new Date(),
        updt_by: actorId,
      })
    }

    return ok({
      success: true,
      data: {
        application_id: updatedApp.application_id,
        state: updatedApp.state,
        screening_data: updatedApp.screening_data,
      },
    })
  } catch (e: unknown) {
    console.error('[PATCH /api/employment/[id]/medical-board] Error:', e)
    return serverError(e instanceof Error ? e.message : 'Failed to update medical board')
  }
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authorizeApi(['employment.view', 'employment.approve', '*'])
    if (!auth.success) return auth.response

    const { id } = await params
    const app = await employmentRepository.findMedicalBoardApplication(id)
    if (!app) {
      return notFound('Application not found')
    }

    const screeningData = (app.screening_data as Record<string, unknown>) || {}
    const medicalBoard = (screeningData.medical_board as Record<string, unknown>) || {}

    return ok({
      success: true,
      data: {
        application_id: app.application_id,
        application_code: app.application_code,
        nominee_name: app.nominee_name,
        state: app.state,
        medical_board: medicalBoard,
        medical_fitness_verified: Boolean(screeningData.medical_fitness_verified ?? false),
      },
    })
  } catch (e: unknown) {
    console.error('[GET /api/employment/[id]/medical-board] Error:', e)
    return serverError(e instanceof Error ? e.message : 'Failed to fetch medical board')
  }
}
