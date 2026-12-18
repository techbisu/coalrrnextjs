import { db } from '@/lib/db'
import { ok, badRequest, notFound, forbidden, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasRole, hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { advanceEmploymentWorkflowUseCase } from '@/infrastructure/di/modules/employment.di'
import { PatchEmploymentApplicationSchema } from '@/shared/schemas/employment-application.schema'
import { ProposalDraftSchema } from '@/shared/schemas/employment-application.schema'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import { documentInstanceRepository } from '@/infrastructure/di/modules/document-engine.di'
import { workflowFreezeService } from '@/core/workflow/services/WorkflowFreezeService'
import { z } from 'zod'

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

    const actorId = String(auth.user?.id || 'system')

    // ── Canonical RBAC: GM_LRE / HQ L&RE + employment permission ──
    if (
      !hasRole(auth.user, 'GM_LRE') &&
      !hasRole(auth.user, 'LAND_OFFICER_LRE') &&
      !hasPermission(auth.user, 'employment.approve') &&
      !hasPermission(auth.user, 'employment.reject')
    ) {
      return badRequest(
        'UNAUTHORIZED_ROLE: GM_LRE, LAND_OFFICER_LRE, employment.approve, or employment.reject required'
      )
    }

    // ── Enforce generic 21-day publication freeze lock (fail closed) ──
    const freezeCheck = await workflowFreezeService.assertEntityUnfrozen(
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      app.application_id
    )
    if (freezeCheck.isFailure) {
      return forbidden(freezeCheck.error)
    }

    // ── Separate data edits from workflow transitions ──
    const { state, action, justification, ...dataFields } = body as Record<string, unknown>

    // ── Data-only edits: validate via PatchEmploymentApplicationSchema ──
    const dataPatch = { ...dataFields }
    delete dataPatch.updt_ts
    delete dataPatch.updt_by

    const parsed = PatchEmploymentApplicationSchema.safeParse(dataPatch)
    if (!parsed.success) {
      return badRequest(
        `VALIDATION_FAILED: ${parsed.error.issues.map((i) => i.message).join('; ')}`
      )
    }

    // ── Nominee bio-data state lock: locked from UNIT_VERIFICATION onwards ──
    const lockedFields = ['nominee_name', 'nominee_pan', 'nominee_pan_hash', 'aadhaar_no', 'nominee_dob', 'nominee_gender']
    const currentState = app.state
    const isLocked = currentState === EMPLOYMENT_STATES.UNIT_VERIFICATION ||
      currentState === EMPLOYMENT_STATES.PROPOSAL_DRAFTED ||
      currentState === EMPLOYMENT_STATES.AREA_VERIFICATION ||
      currentState === EMPLOYMENT_STATES.HQ_SCREENING ||
      currentState === EMPLOYMENT_STATES.WEBSITE_PUBLICATION ||
      currentState === EMPLOYMENT_STATES.APPOINTED ||
      currentState === EMPLOYMENT_STATES.REJECTED

    for (const field of lockedFields) {
      if (parsed.data[field] !== undefined && isLocked) {
        return badRequest(
          `BIO_DATA_LOCKED: ${field} is immutable once application leaves ACCEPTED state (current: ${currentState})`
        )
      }
    }

    // ── Advisory proposal_details: validate via ProposalDraftSchema in UNIT_VERIFICATION / PROPOSAL_DRAFTED ──
    if (parsed.data.proposal_details) {
      if (
        currentState !== EMPLOYMENT_STATES.UNIT_VERIFICATION &&
        currentState !== EMPLOYMENT_STATES.PROPOSAL_DRAFTED
      ) {
        return badRequest(
          `PROPOSAL_DETAILS_LOCKED: advisory proposal_details only editable in UNIT_VERIFICATION or PROPOSAL_DRAFTED (current: ${currentState})`
        )
      }
      const proposalParsed = ProposalDraftSchema.safeParse(parsed.data.proposal_details)
      if (!proposalParsed.success) {
        return badRequest(
          `PROPOSAL_DRAFT_INVALID: ${proposalParsed.error.issues.map((i) => i.message).join('; ')}`
        )
      }
    }

    const updateData: Record<string, unknown> = {
      updt_ts: BigInt(Math.floor(Date.now() / 1000)),
      updt_by: actorId,
      ...parsed.data,
    }

    // ── Workflow transition: route strictly via AdvanceEmploymentWorkflowUseCase ──
    if (state !== undefined) {
      if (typeof state !== 'string') {
        return badRequest('Invalid state format: state must be a string')
      }

      if (app.state === EMPLOYMENT_STATES.APPOINTED || app.state === EMPLOYMENT_STATES.REJECTED) {
        return badRequest(
          `Cannot transition application from terminal state '${app.state}'`
        )
      }

      // BR-29: justification required for transitions
      const trimmedJustification =
        (justification as string) ||
        (body.reason as string) ||
        ''
      if (trimmedJustification.trim().length < 20) {
        return badRequest(
          'JUSTIFICATION_REQUIRED: Justification must contain at least 20 non-whitespace characters (BR-29)'
        )
      }

      const advanceUseCase = advanceEmploymentWorkflowUseCase
      const spineRes = await advanceUseCase.execute({
        applicationId: app.application_id,
        action: (action as string) || 'FORWARD',
        toState: state as string,
        user: auth.user,
        justification: trimmedJustification,
        meta: {
          projCd: app.proj_cd,
        },
      })

      if (spineRes.isFailure) {
        return badRequest(spineRes.error)
      }

      updateData.state = state
    }

    // ── Single atomic update via Spine-owned state (no direct state writes outside Spine) ──
    // Remove 'state' from dataFields if it was handled by Spine above
    const { state: _state, ...restData } = updateData

    const updated = await db.application.update({
      where: { application_id: app.application_id },
      data: restData as any,
    })

    // Audit log field diffs
    try {
      const { Audit } = await import('@/core/audit/services/AuditService')
      await Audit.logCustomAction({
        activity: `Employment application ${id} updated (state: ${state || 'unchanged'})`,
        userId: actorId,
      })
    } catch {
      // Non-blocking audit
    }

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
    const [project, freezeStatus, formXivInstance] = await Promise.all([
      projectClient.findUnique({ where: { projCd: app.proj_cd } }),
      workflowFreezeService.getFreezeStatus(
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        app.application_id,
        {
          windowDays: employmentConfig.publicationWindowDays,
          expiresAtTsOverride: app.publication_expires_ts
            ? Number(app.publication_expires_ts)
            : null,
        }
      ),
      documentInstanceRepository.findLatestByTemplateAndApplication(
        DOCUMENT_TEMPLATES.FORM_XIV,
        app.application_id
      ),
    ])

    const payload = {
      ...app,
      id: app.application_id,
      mst_project: project || null,
      entry_ts: app.entry_ts ? String(app.entry_ts) : null,
      updt_ts: app.updt_ts ? String(app.updt_ts) : null,
      publication_expires_ts: app.publication_expires_ts
        ? String(app.publication_expires_ts)
        : null,
      publication_data: app.publication_data ?? null,
      freezeStatus,
      form_xiv_pdf_file_id: formXivInstance?.pdf_file_id ?? null,
      form_xiv_instance_id: formXivInstance?.document_instance_id ?? null,
    }

    return ok(
      JSON.parse(
        JSON.stringify(payload, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))
      )
    )
  } catch (e) {
    return serverError('Failed to fetch employment application', e instanceof Error ? e.message : String(e))
  }
}
