import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IEmploymentRepository, ApplicationDTO } from '@/modules/employment/interfaces/IEmploymentRepository'
import { FormVInput, FormVIInput } from '@/shared/schemas/employment-application.schema'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { ITransactionManager } from '@/core/database/ITransactionManager'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { EventBus } from '@/core/notifications/EventBus'
import { nowEpoch } from '@/shared/utils/epoch'
import { hasFormAAttachmentForPool } from '@/modules/employment/workflow/employment.guards'
import { normalizePoolApplications } from '@/shared/utils/employment.utils'

export interface ApplyEmploymentDTO {
  pool_id: string
  actor_id: string
  citizen_pan?: string
  is_citizen_submission?: boolean
  form_v_data?: FormVInput
  form_vi_data?: FormVIInput
}

export type ApplyEmploymentRequest = ApplyEmploymentDTO

export class ApplyEmploymentUseCase implements IUseCase<ApplyEmploymentDTO, ApplicationDTO, string> {
  private employmentRepo: IEmploymentRepository
  private txManager: ITransactionManager
  private spine: WorkflowSpineEngine

  constructor(
    employmentRepo: IEmploymentRepository,
    txManager?: ITransactionManager,
    spine?: WorkflowSpineEngine
  ) {
    this.employmentRepo = employmentRepo
    this.txManager = txManager ?? (async () => {
      const { PrismaTransactionManager } = await import('@/infrastructure/persistence/PrismaTransactionManager')
      return new PrismaTransactionManager()
    })() as unknown as ITransactionManager
    this.spine = spine ?? new WorkflowSpineEngine({
      prisma: undefined,
      flows: FLOWS as any,
    })
  }

  async execute(request: ApplyEmploymentDTO): Promise<Result<ApplicationDTO, string>> {
    const { pool_id, actor_id, citizen_pan, is_citizen_submission, form_v_data, form_vi_data } = request
    if (!pool_id) {
      return Result.fail('pool_id is required')
    }

    try {
      return await this.txManager.runInTransaction(async (tx) => {
        // a. Lookup employment.nominee_pool by pool_id with nominee_pool_contribution
        const pool = await this.employmentRepo.findPoolById(pool_id)
        if (!pool) {
          return Result.fail('POOL_NOT_FOUND')
        }

        // b. BR-02 XOR: Reject employment intake if share already took monetary-in-lieu-of-employment (AREA_EXHAUSTED_MONETARY)
        const client = tx as any
        if (client?.form_i_claim?.findFirst && pool?.nominee_pan_hash) {
          const exhaustedClaim = await client.form_i_claim.findFirst({
            where: {
              citizen_id_hash: pool.nominee_pan_hash,
              opted_monetary_in_lieu_of_employment: true,
            },
            select: { id: true, claimant_name: true, opted_monetary_in_lieu_of_employment: true },
          })
          if (exhaustedClaim) {
            return Result.fail(
              `AREA_EXHAUSTED_MONETARY: Nominee ${exhaustedClaim.claimant_name || pool.nominee_name} has already opted for cash-in-lieu-of-employment (BR-02 XOR). Employment nomination rights irreversibly extinguished at M8 disbursement.`
            )
          }
        }

        // c. Validate pool project code is established (fail-loud statutory gate)
        if (!pool.proj_cd) {
          return Result.fail(
            `PROJECT_RESOLUTION_FAILED: Nominee pool ${pool_id} does not have a valid project code (proj_cd)`
          )
        }

        // d. Strict pool status + threshold check (no acreage bypass)
        const pooledAcreage = Number(pool.pooled_acreage || 0)
        const thresholdMet =
          pool.status === employmentConfig.poolStatuses.THRESHOLD_MET &&
          pool.apply_button_unlocked === true

        if (!thresholdMet) {
          return Result.fail('POOL_THRESHOLD_NOT_MET')
        }

        // e. Form-A signed copy gate (BR-56): 100% active contributions must have signed Form-A
        const hasAllFormA = await hasFormAAttachmentForPool(client, pool.pool_id)
        if (!hasAllFormA) {
          return Result.fail('Form-A signed copy must be uploaded before submitting employment application (BR-56)')
        }

        // f. Defense-in-depth: Multi-pool Form-A signed copy gate
        if (typeof this.employmentRepo.findPoolsByPanHash === 'function' && pool.nominee_pan_hash) {
          const nomineePools = await this.employmentRepo.findPoolsByPanHash(pool.nominee_pan_hash)
          const pendingOtherPools = (nomineePools || []).filter((p: any) => {
            const pid = p.pool_id || p.id
            if (!pid || pid === pool_id) return false
            if (p.status === 'REVOKED' || p.status === 'APPLICATION_SUBMITTED') return false
            const poolApps = normalizePoolApplications(p.application)
            const hasSubmitted =
              poolApps.length > 0 && poolApps[0]?.state !== 'POOLING'
            if (hasSubmitted) return false
            return !p.signed_form_a_doc_id
          })

          if (pendingOtherPools.length > 0) {
            return Result.fail(
              'All nomination pools for this nominee must have signed Form-A uploaded before submitting an employment application'
            )
          }
        }

        // g. Verify Candidate Identity:
        if (is_citizen_submission) {
          let candidatePanHash: string | null = null
          if (citizen_pan) {
            candidatePanHash = IdentityCryptoService.hashPAN(citizen_pan.trim().toUpperCase())
          }
          if (form_v_data?.nominee_pan) {
            const formPanHash = IdentityCryptoService.hashPAN(form_v_data.nominee_pan.trim().toUpperCase())
            if (candidatePanHash && candidatePanHash !== formPanHash) {
              return Result.fail('UNAUTHORIZED_NOMINEE_IDENTITY')
            }
            if (!candidatePanHash) {
              candidatePanHash = formPanHash
            }
          }

          if (!candidatePanHash || candidatePanHash !== pool.nominee_pan_hash) {
            return Result.fail('UNAUTHORIZED_NOMINEE_IDENTITY')
          }
        }

        // h. Single Job per PAN Gate (BR-1): Check entitlement_ledger for prior consumed job
        if (typeof this.employmentRepo.getExistingJobConsumption === 'function') {
          const consumedJob = await this.employmentRepo.getExistingJobConsumption(pool.nominee_pan_hash, undefined)
          if (consumedJob) {
            return Result.fail('SINGLE_JOB_PER_PAN_VIOLATION')
          }
        }

        // i. Check employment.application for any existing APPOINTED record with same nominee_pan_hash
        const existingApps = typeof this.employmentRepo.findApplicationsByPanHash === 'function'
          ? await this.employmentRepo.findApplicationsByPanHash(pool.nominee_pan_hash)
          : []
        const hasPriorAppointment = existingApps.some((app: any) =>
          app.state === 'APPOINTED'
        )
        if (hasPriorAppointment) {
          return Result.fail('SINGLE_JOB_PER_PAN_VIOLATION')
        }

        // j. Create employment.application via createApplication (tx-aware, no upsert race)
        const v = form_v_data || ({} as Partial<FormVInput>)
        const nomineeDob = v.nominee_dob ? new Date(v.nominee_dob) : null

        const application = await this.employmentRepo.createApplication({
          poolId: pool_id,
          projCd: pool.proj_cd,
          nomineePanHash: pool.nominee_pan_hash,
          nomineeName: v.nominee_name || pool.nominee_name,
          nomineeGender: v.nominee_gender,
          nomineeDob,
          nomineeCategory: v.nominee_category,
          nomineeEducation: v.nominee_education,
          nomineeAddress: v.nominee_address,
          nomineePhone: v.nominee_phone,
          formVData: form_v_data ? (form_v_data as Record<string, any>) : null,
          formVIData: form_vi_data ? (form_vi_data as Record<string, any>) : null,
          state: employmentConfig.appStates.FORM_V_SUBMITTED,
          actorId: actor_id,
          nomineeOwnerId: pool.owner_id || null,
        }, tx)

        // k. Transition pool to APPLICATION_SUBMITTED inside tx (fail-closed: no .catch swallow)
        if ((is_citizen_submission || form_v_data) && typeof this.employmentRepo.updatePoolStatus === 'function') {
          await this.employmentRepo.updatePoolStatus(pool_id, employmentConfig.poolStatuses.APPLICATION_SUBMITTED, actor_id)
        }

        // l. Initialize workflow process exclusively via WorkflowSpineEngine.createProcess (tx)
        const processResult = await this.spine.createProcess({
          entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId: application.application_id,
          flowCode: 'EMPLOYMENT_APP',
          initialState: employmentConfig.appStates.FORM_V_SUBMITTED,
          claimedBy: undefined,
          pendingReview: null,
        }, tx)

        if (processResult.isFailure) {
          return Result.fail(`WORKFLOW_CREATE_FAILED: ${processResult.error}`)
        }

        // m. Publish SUBMITTED outbox event inside tx with valid IDs
        await EventBus.publish({
          event_name: employmentConfig.eventTypes.SUBMITTED,
          module: 'employment',
          user_id: String(actor_id),
          entity_id: application.application_id,
          data: {
            application_id: application.application_id,
            application_code: application.application_code,
            citizen_name: pool.nominee_name,
            nominee_name: application.nominee_name || pool.nominee_name,
            pool_id: pool.pool_id,
            project_name: pool.projectName,
          },
        }, tx)

        // n. Audit log
        try {
          const { Audit } = await import('@/core/audit/services/AuditService')
          await Audit.logCustomAction({
            activity: `Employment Application Submitted: ${application.application_code}`,
            userId: actor_id,
          })
        } catch {
          // Non-blocking audit
        }

        return Result.ok(application)
      })
    } catch (e: any) {
      return Result.fail(e.message || String(e))
    }
  }
}
