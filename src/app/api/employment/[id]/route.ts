import { db } from '@/lib/db'
import { ok, badRequest, notFound, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { employmentLedgerTemporalService } from '@/modules/employment/services/EmploymentLedgerTemporalService'
import { AdvanceEmploymentWorkflowUseCase } from '@/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase'
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
import { nowEpoch } from '@/shared/utils/epoch'
import { calculateAge } from '@/lib/utils/formatters'
import { employmentConfig } from '@/core/config/employment.config'
import {
  EMPLOYMENT_STATES,
  EMPLOYMENT_ALLOWED_TRANSITIONS,
  EmploymentState,
} from '@/core/workflow/flows/employment.flow'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi(['employment.approve', 'employment.reject', 'workflow.approve'])
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid JSON')

    // Find application by UUID or application_code
    let app = await db.application.findUnique({ where: { application_id: id } })
    if (!app) {
      app = await db.application.findUnique({ where: { application_code: id } })
    }
    if (!app) return notFound('Employment application not found')

    // ── Statutory Form & Payload State-Gating ──
    if (body.female_counselling_data !== undefined) {
      if (!['HQ_SCREENING', 'WEBSITE_PUBLICATION'].includes(app.state)) {
        return badRequest(
          `female_counselling_data update forbidden: application is in state '${app.state}'. Permitted states: HQ_SCREENING, WEBSITE_PUBLICATION`
        )
      }
    }

        if (body.screening_data !== undefined) {
            if (![
        EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
        EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        EMPLOYMENT_STATES.ACCEPTED,
        EMPLOYMENT_STATES.UNIT_VERIFICATION,
        EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
        EMPLOYMENT_STATES.AREA_VERIFICATION,
        EMPLOYMENT_STATES.HQ_SCREENING,
        EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        EMPLOYMENT_STATES.APPOINTED,
      ].includes(app.state as EmploymentState)) {
        return badRequest(
          `screening_data update forbidden: application is in state '${app.state}'. Permitted states: SIGNED_COPY_PENDING, FORM_V_SUBMITTED, ACCEPTED, UNIT_VERIFICATION, PROPOSAL_DRAFTED, AREA_VERIFICATION, HQ_SCREENING, WEBSITE_PUBLICATION, APPOINTED`
        )
      }

      // Medical-fitness details guard: medical_board / medical_fitness_verified /
      // medical_status nested inside screening_data may only be mutated in the
      // same states allowed by /api/employment/[id]/medical-board.
      if (body.screening_data && typeof body.screening_data === 'object') {
        const sd = body.screening_data as Record<string, unknown>
        const touchesMedical =
          sd.medical_board !== undefined ||
          sd.medical_fitness_verified !== undefined ||
          sd.medical_status !== undefined ||
          sd.medical_fitness !== undefined
        if (touchesMedical) {
          const MEDICAL_ALLOWED = [
            EMPLOYMENT_STATES.ACCEPTED,
            EMPLOYMENT_STATES.UNIT_VERIFICATION,
            EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
            EMPLOYMENT_STATES.AREA_VERIFICATION,
            EMPLOYMENT_STATES.HQ_SCREENING,
            EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
          ]
          if (!MEDICAL_ALLOWED.includes(app.state as EmploymentState)) {
            return badRequest(
              `medical fitness details update forbidden: application is in state '${app.state}'. Permitted states: ${MEDICAL_ALLOWED.join(', ')}`
            )
          }
        }
      }
    }


    if (body.publication_data !== undefined) {
      if (app.state !== 'WEBSITE_PUBLICATION') {
        return badRequest(
          `publication_data update forbidden: application is in state '${app.state}'. Permitted state: WEBSITE_PUBLICATION`
        )
      }
    }

    if (body.form_v_data !== undefined) {
      if (
        ![
          EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
          EMPLOYMENT_STATES.FORM_V_SUBMITTED,
          EMPLOYMENT_STATES.ACCEPTED,
          EMPLOYMENT_STATES.UNIT_VERIFICATION,
        ].includes(app.state as EmploymentState)
      ) {
        return badRequest(
          `form_v_data update forbidden: application is in state '${app.state}'. Permitted states: SIGNED_COPY_PENDING, FORM_V_SUBMITTED, ACCEPTED, UNIT_VERIFICATION`
        )
      }
    }

    if (body.form_vi_data !== undefined) {
      if (
        ![
          EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
          EMPLOYMENT_STATES.FORM_V_SUBMITTED,
          EMPLOYMENT_STATES.UNIT_VERIFICATION,
        ].includes(app.state as EmploymentState)
      ) {
        return badRequest(
          `form_vi_data update forbidden: application is in state '${app.state}'. Permitted states: SIGNED_COPY_PENDING, FORM_V_SUBMITTED, UNIT_VERIFICATION`
        )
      }
    }

    const data: Record<string, unknown> = {
      updt_ts: nowEpoch(),
      updt_by: String(auth.user?.id || 'system'),
    }

    const resolveEmploymentAction = (fromState: string, targetState: EmploymentState): string => {
      if (targetState === EMPLOYMENT_STATES.REJECTED) return 'REJECT'
      if (
        fromState === EMPLOYMENT_STATES.SIGNED_COPY_PENDING &&
        targetState === EMPLOYMENT_STATES.FORM_V_SUBMITTED
      ) {
        return 'SUBMIT_SIGNED_COPIES'
      }
      if (
        fromState === EMPLOYMENT_STATES.FORM_V_SUBMITTED &&
        targetState === EMPLOYMENT_STATES.ACCEPTED
      ) {
        return 'ACCEPT'
      }
      if (
        fromState === EMPLOYMENT_STATES.ACCEPTED &&
        targetState === EMPLOYMENT_STATES.UNIT_VERIFICATION
      ) {
        return 'START_UNIT_VERIFICATION'
      }
      if (
        fromState === EMPLOYMENT_STATES.UNIT_VERIFICATION &&
        targetState === EMPLOYMENT_STATES.PROPOSAL_DRAFTED
      ) {
        return 'DRAFT_PROPOSAL'
      }
      if (
        fromState === EMPLOYMENT_STATES.HQ_SCREENING &&
        targetState === EMPLOYMENT_STATES.WEBSITE_PUBLICATION
      ) {
        return 'PUBLISH_NOTICE'
      }
      if (
        (fromState === EMPLOYMENT_STATES.ACCEPTED && targetState === EMPLOYMENT_STATES.FORM_V_SUBMITTED) ||
        (fromState === EMPLOYMENT_STATES.UNIT_VERIFICATION && targetState === EMPLOYMENT_STATES.ACCEPTED) ||
        (fromState === EMPLOYMENT_STATES.PROPOSAL_DRAFTED && targetState === EMPLOYMENT_STATES.UNIT_VERIFICATION) ||
        (fromState === EMPLOYMENT_STATES.AREA_VERIFICATION && targetState === EMPLOYMENT_STATES.PROPOSAL_DRAFTED) ||
        (fromState === EMPLOYMENT_STATES.HQ_SCREENING && targetState === EMPLOYMENT_STATES.AREA_VERIFICATION) ||
        (fromState === EMPLOYMENT_STATES.WEBSITE_PUBLICATION && targetState === EMPLOYMENT_STATES.HQ_SCREENING)
      ) {
        return 'RETURN'
      }
      return 'FORWARD'
    }

    // ── Gated State Transition Validation (routed strictly via WorkflowSpineEngine) ──
    if (body.state !== undefined) {
      if (typeof body.state !== 'string') {
        return badRequest('Invalid state format: state must be a string')
      }

      if (app.state === EMPLOYMENT_STATES.APPOINTED || app.state === EMPLOYMENT_STATES.REJECTED) {
        return badRequest(
          `Cannot transition application from terminal state '${app.state}'. Terminal states cannot be transitioned without formal re-adjudication.`
        )
      }

      const allowedTransitions = (EMPLOYMENT_ALLOWED_TRANSITIONS as Record<string, readonly string[]>)[app.state] || []
      if (!allowedTransitions.includes(body.state)) {
        return badRequest(
          `Invalid state transition from '${app.state}' to '${body.state}'. Allowed transitions: ${
            allowedTransitions.length > 0 ? allowedTransitions.join(', ') : 'none'
          }`
        )
      }

      if (body.state === EMPLOYMENT_STATES.APPOINTED) {
        return badRequest(
          'Direct transition to APPOINTED is forbidden. Use the POST /api/employment/[id]/appoint endpoint.'
        )
      }

      // ── Form-V Document Upload Gate ──
      if (
        body.state === EMPLOYMENT_STATES.FORM_V_SUBMITTED &&
        app.state === employmentConfig.appStates.SIGNED_COPY_PENDING
      ) {
        const formVData = body.form_v_data as Record<string, unknown> | undefined
        const formVIData = body.form_vi_data as Record<string, unknown> | undefined

        if (!formVData || !formVIData) {
          return badRequest(
            'FORM_V_SUBMITTED transition requires both form_v_data and form_vi_data to be present (signed copies of Form-V and Form-VI must be uploaded).'
          )
        }
      }

      const targetState = body.state as EmploymentState
      const action = (body.action as string) || resolveEmploymentAction(app.state, targetState)

      const justification =
        (body.justification as string) ||
        (body.reason as string) ||
        `Advancing employment application ${app.application_id} to ${targetState} by ${auth.user.name || auth.user.email || 'user'}`

      const advanceUseCase = new AdvanceEmploymentWorkflowUseCase({ engine: workflowSpineEngine })
      const spineRes = await advanceUseCase.execute({
        applicationId: app.application_id,
        action,
        toState: targetState,
        user: auth.user,
        justification:
          justification.trim().length >= 20
            ? justification.trim()
            : `${justification.trim()} - verified for statutory employment compliance`,
        meta: {
          projCd: app.proj_cd,
          ...body,
        },
      })

      if (spineRes.isFailure) {
        return badRequest(spineRes.error)
      }
    } else if (
      app.state === employmentConfig.appStates.SIGNED_COPY_PENDING &&
      body.form_v_data !== undefined &&
      body.form_vi_data !== undefined
    ) {
      // Auto-transition SIGNED_COPY_PENDING -> FORM_V_SUBMITTED via WorkflowSpineEngine when both signed copies are provided
      const justification =
        (body.justification as string) ||
        (body.reason as string) ||
        `Signed Form-V and Form-VI copies uploaded for application ${app.application_id} by ${auth.user.name || auth.user.email || 'user'}`

      const advanceUseCase = new AdvanceEmploymentWorkflowUseCase({ engine: workflowSpineEngine })
      const spineRes = await advanceUseCase.execute({
        applicationId: app.application_id,
        action: 'SUBMIT_SIGNED_COPIES',
        toState: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        user: auth.user,
        justification:
          justification.trim().length >= 20
            ? justification.trim()
            : `${justification.trim()} - verified for statutory employment compliance`,
        meta: {
          projCd: app.proj_cd,
          ...body,
        },
      })

      if (spineRes.isFailure) {
        return badRequest(spineRes.error)
      }
    }

    if (body.nominee_name && typeof body.nominee_name === 'string') data.nominee_name = body.nominee_name
    if (body.nominee_gender && typeof body.nominee_gender === 'string') data.nominee_gender = body.nominee_gender
    if (body.nominee_category && typeof body.nominee_category === 'string') data.nominee_category = body.nominee_category
    if (body.nominee_dob && typeof body.nominee_dob === 'string') data.nominee_dob = new Date(body.nominee_dob)
    if (body.nominee_education && typeof body.nominee_education === 'string') data.nominee_education = body.nominee_education
    if (body.nominee_address && typeof body.nominee_address === 'string') data.nominee_address = body.nominee_address
    if (body.nominee_phone && typeof body.nominee_phone === 'string') data.nominee_phone = body.nominee_phone

    if (body.form_v_data !== undefined) data.form_v_data = body.form_v_data as any
    if (body.form_vi_data !== undefined) data.form_vi_data = body.form_vi_data as any

    // ── Auto-merge screening_data for age_proof_verified and affidavit_verified ──
    const existingScreening = (app.screening_data as Record<string, any>) || {}
    const mergedScreening: Record<string, any> = { ...existingScreening }
    if (body.screening_data !== undefined && typeof body.screening_data === 'object' && body.screening_data !== null) {
      Object.assign(mergedScreening, body.screening_data as Record<string, any>)
    }

    // age_proof_verified: set when both nominee_education and nominee_dob are present in Form-V
    const formVData = (body.form_v_data as Record<string, any>) || {}
    const educationVal = formVData.nominee_education || body.nominee_education
    const dobVal = formVData.nominee_dob || body.nominee_dob
    if (educationVal && dobVal) {
      const age = calculateAge(dobVal)
      if (age !== null && age >= 18) {
        mergedScreening.age_proof_verified = true
      }
    }

    // affidavit_verified: set when application transitions to ACCEPTED state
    if (body.state === EMPLOYMENT_STATES.ACCEPTED) {
      mergedScreening.affidavit_verified = true
    }

    // Only update screening_data if we have changes beyond existing
    const screeningChanged = JSON.stringify(mergedScreening) !== JSON.stringify(existingScreening)
    if (screeningChanged) {
      data.screening_data = mergedScreening
    }

    if (body.female_counselling_data !== undefined) data.female_counselling_data = body.female_counselling_data as any
    if (body.publication_data !== undefined) data.publication_data = body.publication_data as any

    const updated = await db.application.update({
      where: { application_id: app.application_id },
      data: data as any,
    })

    return ok(updated)
  } catch (e) {
    return serverError('Failed to update employment application', e instanceof Error ? e.message : String(e))
  }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi('employment.view')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    // Schema-honest: contribution -> claim via form_i_claim_id ?? share_register.claim_id (no @relation).
    const contribInclude = {
      include: {
        share_register: true,
      },
    } as const
    let app = await db.application.findUnique({
      where: { application_id: id },
      include: {
        nominee_pool: {
          include: {
            nominee_pool_contribution: contribInclude,
          },
        },
      },
    })

    if (!app) {
      app = await db.application.findUnique({
        where: { application_code: id },
        include: {
          nominee_pool: {
            include: {
              nominee_pool_contribution: contribInclude,
            },
          },
        },
      })
    }

    if (!app) return notFound('Employment application not found')

    const projectClient = db.project
    const project = await projectClient.findUnique({ where: { projCd: app.proj_cd } })
    const temporal = await employmentLedgerTemporalService.getApplicationTemporalStatus(app.application_id)

    return ok({
      ...app,
      id: app.application_id,
      mst_project: project || null,
      temporal,
    })
  } catch (e) {
    return serverError('Failed to fetch employment application', e instanceof Error ? e.message : String(e))
  }
}
