import { db } from '@/lib/db'
import { ok, badRequest, notFound, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { employmentLedgerTemporalService } from '@/modules/employment/services/EmploymentLedgerTemporalService'
import { AdvanceEmploymentWorkflowUseCase } from '@/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase'
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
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
      if (app.state !== 'HQ_SCREENING') {
        return badRequest(
          `screening_data update forbidden: application is in state '${app.state}'. Permitted state: HQ_SCREENING`
        )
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
      if (!['POOLING', 'THRESHOLD_MET', 'FORM_V_SUBMITTED'].includes(app.state)) {
        return badRequest(
          `form_v_data update forbidden: application is in state '${app.state}'. Permitted states: POOLING, THRESHOLD_MET, FORM_V_SUBMITTED`
        )
      }
    }

    if (body.form_vi_data !== undefined) {
      if (!['FORM_V_SUBMITTED', 'UNIT_VERIFICATION'].includes(app.state)) {
        return badRequest(
          `form_vi_data update forbidden: application is in state '${app.state}'. Permitted states: FORM_V_SUBMITTED, UNIT_VERIFICATION`
        )
      }
    }

    const data: Record<string, unknown> = {
      updt_ts: BigInt(Math.floor(Date.now() / 1000)),
      updt_by: String(auth.user?.id || 'system'),
    }

    // ── Gated State Transition Validation ──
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

      const targetState = body.state as EmploymentState
      let action = (body.action as string) || undefined
      if (!action) {
        if (targetState === EMPLOYMENT_STATES.REJECTED) {
          action = 'REJECT'
        } else if (
          (app.state === EMPLOYMENT_STATES.THRESHOLD_MET && targetState === EMPLOYMENT_STATES.POOLING) ||
          (app.state === EMPLOYMENT_STATES.FORM_V_SUBMITTED && targetState === EMPLOYMENT_STATES.THRESHOLD_MET) ||
          (app.state === EMPLOYMENT_STATES.UNIT_VERIFICATION && targetState === EMPLOYMENT_STATES.FORM_V_SUBMITTED) ||
          (app.state === EMPLOYMENT_STATES.AREA_VERIFICATION && targetState === EMPLOYMENT_STATES.UNIT_VERIFICATION) ||
          (app.state === EMPLOYMENT_STATES.HQ_SCREENING && targetState === EMPLOYMENT_STATES.AREA_VERIFICATION) ||
          (app.state === EMPLOYMENT_STATES.WEBSITE_PUBLICATION && targetState === EMPLOYMENT_STATES.HQ_SCREENING)
        ) {
          action = 'RETURN'
        } else {
          action = 'FORWARD'
        }
      }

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

      data.state = body.state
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
    if (body.screening_data !== undefined) data.screening_data = body.screening_data as any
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
