import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, notFound, serverError, readJson } from '../../../_lib'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { nowEpoch } from '@/shared/utils/epoch'
import { Container } from '@/infrastructure/di/Container'
import { MedicalBoardPatchSchema } from '@/shared/schemas/employment-application.schema'

const ALLOWED_STATES_FOR_EDIT = [
  EMPLOYMENT_STATES.ACCEPTED,
  EMPLOYMENT_STATES.UNIT_VERIFICATION,
  EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
  EMPLOYMENT_STATES.AREA_VERIFICATION,
  EMPLOYMENT_STATES.HQ_SCREENING,
  EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
]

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

    // Validate application exists
    const app = await db.application.findUnique({
      where: { application_id: id },
      select: { state: true, screening_data: true, pool_id: true, application_id: true },
    })

    if (!app) {
      return notFound('EMPLOYMENT_APPLICATION_NOT_FOUND: Application not found')
    }

    // Check if current state allows medical board updates
    const isEditableState = ALLOWED_STATES_FOR_EDIT.includes(
      app.state as (typeof ALLOWED_STATES_FOR_EDIT)[number]
    )
    if (!isEditableState) {
      return badRequest(
        `MEDICAL_BOARD_EDIT_FORBIDDEN: Cannot update medical board in state '${app.state}'. ` +
        `Allowed states: ${ALLOWED_STATES_FOR_EDIT.join(', ')}`
      )
    }

    // Deep merge with existing screening_data (JSONB requires numeric epoch seconds, not BigInt)
    const existingScreeningData = (app.screening_data as Record<string, unknown>) || {}
    const existingMedicalBoard =
      (existingScreeningData.medical_board as Record<string, unknown>) || {}
    const tsSeconds = Number(nowEpoch())
    const effectiveFormODocId =
      updates.form_o_doc_id ?? (existingMedicalBoard.form_o_doc_id as string | undefined)

    const mergedMedicalBoard: Record<string, unknown> = {
      ...existingMedicalBoard,
      ...updates,
      ...(updates.medical_status ? { status_updated_ts: tsSeconds } : {}),
      ...(updates.medical_status === 'FIT' && effectiveFormODocId
        ? {
            completed_ts: tsSeconds,
            completed_by: String(auth.user?.id || 'system'),
          }
        : {}),
    }

    // Update application with merged screening_data
    const updatedApp = await db.application.update({
      where: { application_id: id },
      data: {
        screening_data: {
          ...existingScreeningData,
          medical_board: mergedMedicalBoard,
          // Auto-set medical_fitness_verified when status is FIT and form_o_doc_id exists
          medical_fitness_verified:
            updates.medical_status === 'FIT' && Boolean(effectiveFormODocId)
              ? true
              : Boolean(existingScreeningData.medical_fitness_verified ?? false),
        } as object,
        updt_ts: nowEpoch(),
        updt_by: String(auth.user?.id || 'system'),
      },
      select: { application_id: true, state: true, screening_data: true },
    })

    // Audit log via canonical Container.auditService
    await Container.auditService.logCustomAction({
      activity: 'MEDICAL_BOARD_UPDATED',
      userId: String(auth.user?.id || 'system'),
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

    // Auto-create milestone if FIT + Form-O uploaded
    if (updates.medical_status === 'FIT' && effectiveFormODocId) {
      try {
        const existingMilestone = await db.manual_milestone.findFirst({
          where: {
            entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            entity_id: id,
            milestone_type: employmentConfig.milestoneCodes.MEDICAL_FITNESS,
          },
        })

        if (!existingMilestone) {
          await db.manual_milestone.create({
            data: {
              entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
              entity_id: id,
              milestone_type: employmentConfig.milestoneCodes.MEDICAL_FITNESS,
              outcome: 'COMPLETED',
              reference_no: `FORM-O-${String(effectiveFormODocId).slice(0, 8)}`,
              document_id: String(effectiveFormODocId),
              entry_by: String(auth.user?.id || 'system'),
            },
          })
        }
      } catch (e) {
        console.warn('Failed to auto-create medical fitness milestone:', e)
      }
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

    const app = await db.application.findUnique({
      where: { application_id: id },
      select: {
        application_id: true,
        state: true,
        screening_data: true,
        nominee_name: true,
        application_code: true,
      },
    })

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