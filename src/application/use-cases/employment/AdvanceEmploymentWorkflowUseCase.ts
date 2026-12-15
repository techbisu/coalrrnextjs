/**
 * src/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase.ts
 *
 * Clean Architecture Use Case: Advance Land Loser Employment Application Workflow Lifecycle (DEC-40).
 * Connects Module 6 (EMPLOYMENT_APP) to WorkflowSpineEngine.
 * Enforces BR-1 "One Job per PAN" lifetime limit and BR-7 atomic job serial allocation.
 * All transitions route through WorkflowSpineEngine.route(..., tx) — Spine owns application.state unconditionally.
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import { RoleHierarchyResolver } from '@/core/authorization/services/RoleHierarchyResolver'
import { isPrivileged } from '@/core/authorization/privilege'
import { nowEpoch } from '@/shared/utils/epoch'
import type { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { ITransactionManager } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { EventBus } from '@/core/notifications/EventBus'
import { ProposalDraftSchema } from '@/shared/schemas/employment-application.schema'
import { AppointNomineeSchema } from '@/shared/schemas/nominee-pool.schema'

export interface AdvanceEmploymentWorkflowRequest {
  applicationId: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: {
    pan?: string
    isPanDuplicate?: boolean
    jobConsumed?: boolean
    projCd?: string
    post_title?: string
    unit_cd?: string
    joining_date?: string
    job_serial_code?: string
    idempotency_key?: string
    [key: string]: any
  }
  processId?: string
}

export class AdvanceEmploymentWorkflowUseCase
  implements IUseCase<AdvanceEmploymentWorkflowRequest, WorkflowActionDTO>
{
  private engine: WorkflowSpineEngine
  private employmentRepository?: IEmploymentRepository
  private txManager: ITransactionManager

  constructor(options?: {
    engine?: WorkflowSpineEngine
    prisma?: any
    employmentRepository?: IEmploymentRepository
    txManager?: ITransactionManager
  }) {
    this.engine =
      options?.engine ??
      new WorkflowSpineEngine({
        prisma: options?.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
        plugins: [...MODULE_PLUGINS],
      })
    this.employmentRepository = options?.employmentRepository
    this.txManager =
      options?.txManager ??
      (options?.prisma
        ? new PrismaTransactionManager(options.prisma)
        : (options?.engine as any)?.transactionManager ?? new PrismaTransactionManager())
  }

  async execute(
    request: AdvanceEmploymentWorkflowRequest
  ): Promise<Result<WorkflowActionDTO>> {
    const { applicationId, action, toState, user, justification, recommendation, meta } =
      request

    // 1. Minimum 20-character justification check (BR-29)
    const trimmedJustification = (justification ?? '').trim()
    if (trimmedJustification.length < 20) {
      return Fail(
        `JUSTIFICATION_TOO_SHORT: Justification must contain at least 20 non-whitespace characters (received ${trimmedJustification.length})`
      )
    }

    // 2. Enforce ACTOR_REQUIRED: valid numeric user ID mandatory
    if (
      !user ||
      user.id === null ||
      user.id === undefined ||
      String(user.id).trim() === '' ||
      isNaN(Number(user.id))
    ) {
      return Fail('ACTOR_REQUIRED: Valid numeric user ID is mandatory to advance workflow')
    }
    const actorId = Number(user.id)
    const actorRoles = user.roles ?? []
    const actorPerms = user.permissions ?? []

    try {
      return await this.txManager.runInTransaction(async (tx) => {
        const client = tx as any

        // 3. Gate BR-1 "One Job per PAN" Lifetime Limit
        if (toState === EMPLOYMENT_STATES.UNIT_VERIFICATION || (toState as string) === 'JOB_CONSUMED') {
          if (meta?.isPanDuplicate === true || meta?.jobConsumed === true) {
            return Fail(
              'DUPLICATE_JOB_REJECTED: Nominee PAN has already consumed lifetime employment appointment across CIL/ECL (BR-1)'
            )
          }
        }

        // 3b. M9 Fix 8: BR-02 XOR — reject ACCEPTED / legacy THRESHOLD_MET if share already took monetary-in-lieu-of-employment
        if (toState === EMPLOYMENT_STATES.ACCEPTED || (toState as string) === 'THRESHOLD_MET') {
          const app =
            typeof client?.application?.findUnique === 'function'
              ? await client.application.findUnique({
                  where: { application_id: applicationId },
                  select: { nominee_pan_hash: true, proj_cd: true },
                })
              : null
          if (app?.nominee_pan_hash) {
            const exhaustedClaim = await client.form_i_claim.findFirst({
              where: {
                citizen_id_hash: app.nominee_pan_hash,
                opted_monetary_in_lieu_of_employment: true,
              },
              select: { id: true, claimant_name: true },
            })
            if (exhaustedClaim) {
              return Fail(
                `AREA_EXHAUSTED_MONETARY: Nominee ${exhaustedClaim.claimant_name} has already opted for cash-in-lieu-of-employment (BR-02 XOR). THRESHOLD_MET blocked.`
              )
            }
          }
          // DP mode discrimination: no statutory employment entitlement for Direct Purchase
          if (app?.proj_cd && meta?.acq_mode_id != null) {
            const acqMode = Number(meta.acq_mode_id)
            const ACQ_MODE_ID = (await import('@/core/config/module-codes.config')).ACQ_MODE_ID
            if (acqMode === ACQ_MODE_ID.DIRECT_PURCHASE) {
              return Fail(
                'ERR_DP_NO_STATUTORY_EMPLOYMENT: Direct Purchase (Mode 6) has no statutory employment entitlement under R&R policy — M9 employment track not applicable.'
              )
            }
          }
        }

        // 4. DRAFT_PROPOSAL: validate advisory ProposalDraftSchema and persist proposal_details before route
        if (action === 'DRAFT_PROPOSAL' || toState === EMPLOYMENT_STATES.PROPOSAL_DRAFTED) {
          const proposalPayload = meta?.proposal_details || meta
          const parsed = ProposalDraftSchema.safeParse(proposalPayload)
          if (!parsed.success) {
            return Fail(
              `PROPOSAL_DRAFT_INVALID: ${parsed.error.issues.map((i) => i.message).join('; ')}`
            )
          }
          const recommendedUnitCd =
            parsed.data.recommended_unit_cd ||
            (await this.employmentRepository?.getPrimaryMineCodeForProject(meta?.projCd || '', tx)) ||
            ''
          const recommendedPostTitle =
            parsed.data.recommended_post_title || employmentConfig.defaultPostTitle
          await this.employmentRepository?.updateProposalDetails(
            applicationId,
            {
              recommended_unit_cd: recommendedUnitCd,
              recommended_post_title: recommendedPostTitle,
              proposal_notes: parsed.data.proposal_notes || null,
            },
            String(actorId),
            tx
          )
        }

        // 5. APPOINT: validate AppointNomineeSchema — metadata forwarded to Spine route
        if (action === 'APPOINT' || toState === EMPLOYMENT_STATES.APPOINTED) {
          const parsed = AppointNomineeSchema.safeParse(meta)
          if (!parsed.success) {
            return Fail(
              `APPOINT_SCHEMA_INVALID: ${parsed.error.issues.map((i) => i.message).join('; ')}`
            )
          }
          // Role enforcement handled by Spine route (GM_LRE), guards (eightGatesPass, boardSanctionsCleared)
          // and atomic handleEmploymentTransition (appoint_nominee inside ctx.tx)
        }

        // 6. Enforce application-level signed copy gate before advancing beyond FORM_V_SUBMITTED
        let currentAppState: string | null = null
        if (typeof client?.application?.findUnique === 'function') {
          const currentApp = await client.application.findUnique({
            where: { application_id: applicationId },
            select: { state: true },
          })
          currentAppState = currentApp?.state ?? null
          if (
            currentAppState === employmentConfig.appStates.SIGNED_COPY_PENDING &&
            toState !== EMPLOYMENT_STATES.FORM_V_SUBMITTED &&
            toState !== EMPLOYMENT_STATES.REJECTED
          ) {
            return Fail(
              'SIGNED_COPY_UPLOAD_PENDING: Nominee must upload signed Form-V and Form-VI copies before the application can enter the workflow.'
            )
          }
        }

        // 7. Locate or create Process in WorkflowSpineEngine
        let processId = request.processId
        if (!processId) {
          const procResult = await this.engine.getProcessByEntity(
            MODULE_CODES.EMPLOYMENT_APP,
            applicationId,
            'EMPLOYMENT_APP'
          )

          if (procResult.isSuccess) {
            processId = procResult.value.id
          } else {
            const createResult = await this.engine.createProcess({
              entityType: MODULE_CODES.EMPLOYMENT_APP,
              entityId: applicationId,
              flowCode: 'EMPLOYMENT_APP',
              initialState:
                currentAppState === EMPLOYMENT_STATES.SIGNED_COPY_PENDING
                  ? EMPLOYMENT_STATES.SIGNED_COPY_PENDING
                  : (currentAppState || EMPLOYMENT_STATES.FORM_V_SUBMITTED),
            }, tx)
            if (createResult.isFailure) {
              return Fail(createResult.error)
            }
            processId = createResult.value.id
          }
        }

        // 7. Execute transition route via single-writer spine (Spine owns application.state unconditionally)
        const enrichedMeta = {
          ...meta,
          ...(action === 'APPOINT' || toState === EMPLOYMENT_STATES.APPOINTED
            ? {
                post_title: meta?.post_title,
                unit_cd: meta?.unit_cd,
                joining_date: meta?.joining_date,
                idempotency_key: meta?.idempotency_key,
              }
            : {}),
        }

        const routeResult = await this.engine.route({
          processId,
          action,
          toState,
          actorId,
          actorRoles,
          actorPermissions: actorPerms,
          justification: trimmedJustification,
          recommendation,
          meta: enrichedMeta,
        }, tx)

        if (routeResult.isFailure) {
          return Fail(routeResult.error)
        }

        // Emit EMPLOYMENT_APPOINTED event when transitioning to APPOINTED terminal state
        if (toState === EMPLOYMENT_STATES.APPOINTED) {
          try {
            const eventPayload = {
              event_name: employmentConfig.eventTypes.APPOINTED,
              module: 'employment',
              user_id: String(actorId),
              entity_id: applicationId,
              data: {
                application_id: applicationId,
                nominee_name: meta?.nominee_name || meta?.candidate_name || 'Nominee',
                appointment_order_no: meta?.job_serial_code || `APT-${applicationId}`,
                job_serial_code: meta?.job_serial_code,
              },
            }
            await EventBus.publish(eventPayload, tx)
          } catch {
            // Non-blocking event publish
          }
        }

        return Ok(routeResult.value)
      })
    } catch (err: any) {
      return Fail(`ADVANCE_EMPLOYMENT_FAILED: ${err.message}`)
    }
  }
}
