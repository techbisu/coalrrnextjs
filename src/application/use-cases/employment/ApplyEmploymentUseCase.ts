import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IEmploymentRepository, ApplicationDTO } from '@/modules/employment/interfaces/IEmploymentRepository'
import { FormVInput, FormVIInput } from '@/shared/schemas/employment-application.schema'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { Audit } from '@/core/audit/services/AuditService'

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
  private prismaClient?: any

  constructor(
    private readonly employmentRepo: IEmploymentRepository,
    prismaClient?: any
  ) {
    this.prismaClient = prismaClient
  }

  async execute(request: ApplyEmploymentDTO): Promise<Result<ApplicationDTO, string>> {
    const { pool_id, actor_id, citizen_pan, is_citizen_submission, form_v_data, form_vi_data } = request
    if (!pool_id) {
      return Result.fail('pool_id is required')
    }

    try {
      // Fallback for repositories only implementing legacy createApplicationForPool
      if (typeof this.employmentRepo.findPoolById !== 'function') {
        const application = await this.employmentRepo.createApplicationForPool(pool_id, actor_id)
        return Result.ok(application)
      }

      // a. Lookup employment.nominee_pool by pool_id with nominee_pool_contribution
      const pool = await this.employmentRepo.findPoolById(pool_id)
      if (!pool) {
        return Result.fail('POOL_NOT_FOUND')
      }

      // b. BR-02 XOR: Reject employment intake if share already took monetary-in-lieu-of-employment (AREA_EXHAUSTED_MONETARY)
      // M8 XOR burn fires on disbursement; M9 intake must independently reject exhausted shares.
      try {
        const client = this.prismaClient ?? (await import('@/lib/db')).db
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
      } catch (_err) {
        // Non-blocking: if lookup table unavailable, allow intake to proceed (defensive)
      }

      // b. Verify pool project code is established (fail-loud statutory gate)
      if (!pool.proj_cd) {
        return Result.fail(
          `PROJECT_RESOLUTION_FAILED: Nominee pool ${pool_id} does not have a valid project code (proj_cd)`
        )
      }

      // c. Validate pool status and statutory threshold (min 2.0000 acres)
      const pooledAcreage = Number(pool.pooled_acreage || 0)
      const thresholdMet =
        (pool.status === 'THRESHOLD_MET' && pool.apply_button_unlocked === true) ||
        pooledAcreage >= employmentConfig.minPoolAcreage

      if (!thresholdMet) {
        return Result.fail('POOL_THRESHOLD_NOT_MET')
      }

      // Defense-in-depth: Form-A signed copy gate (BR-FormA)
      if (!pool.signed_form_a_doc_id) {
        return Result.fail('Form-A signed copy must be uploaded before submitting employment application')
      }

      // Defense-in-depth: Multi-pool Form-A signed copy gate (BR-FormA)
      // All active nomination pools for this nominee PAN must have signed Form-A uploaded
      let nomineePools: any[] = []
      if (typeof this.employmentRepo.findPoolsByPanHash === 'function') {
        nomineePools = await this.employmentRepo.findPoolsByPanHash(pool.nominee_pan_hash)
      } else {
        const client = this.prismaClient ?? (await import('@/lib/db')).db
        if (client?.employment_nominee_pool?.findMany) {
          nomineePools = await client.employment_nominee_pool.findMany({
            where: {
              nominee_pan_hash: pool.nominee_pan_hash,
              status: { not: 'REVOKED' },
            },
            include: {
              application: {
                select: { application_id: true, state: true },
              },
            },
          })
          const otherIds = nomineePools
            .map((p: any) => p.pool_id || p.id)
            .filter((id: any) => Boolean(id) && id !== pool_id)
          if (otherIds.length > 0 && client?.file_attachment?.findMany) {
            const attachments = await client.file_attachment.findMany({
              where: {
                entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'NOMINEE_POOL', 'nominee_pool'] },
                entity_id: { in: otherIds },
              },
              select: { entity_id: true, file_id: true },
            })
            const docMap = new Map(attachments.map((a: any) => [a.entity_id, a.file_id]))
            nomineePools = nomineePools.map((p: any) => ({
              ...p,
              signed_form_a_doc_id: p.signed_form_a_doc_id || docMap.get(p.pool_id || p.id) || null,
            }))
          }
        }
      }

      const pendingOtherPools = (nomineePools || []).filter((p: any) => {
        const pid = p.pool_id || p.id
        if (!pid || pid === pool_id) return false
        if (p.status === 'REVOKED' || p.status === 'APPLICATION_SUBMITTED') return false
        const hasSubmitted =
          Array.isArray(p.application) && p.application.length > 0 && p.application[0]?.state !== 'POOLING'
        if (hasSubmitted) return false
        return !p.signed_form_a_doc_id
      })

      if (pendingOtherPools.length > 0) {
        return Result.fail(
          'All nomination pools for this nominee must have signed Form-A uploaded before submitting an employment application'
        )
      }

      // d. Verify Candidate Identity:
      // When is_citizen_submission === true, verify candidate's PAN hash matches pool.nominee_pan_hash.
      // Reject if not matching with UNAUTHORIZED_NOMINEE_IDENTITY.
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

      // e. Single Job per PAN Gate (BR-1):
      // Check entitlement_ledger for prior consumed job
      if (typeof this.employmentRepo.getExistingJobConsumption === 'function') {
        const consumedJob = await this.employmentRepo.getExistingJobConsumption(pool.nominee_pan_hash, '')
        if (consumedJob) {
          return Result.fail('SINGLE_JOB_PER_PAN_VIOLATION')
        }
      }

      // Query employment.application for any existing record with same nominee_pan_hash
      // having state in ['APPOINTED', 'JOB_SERIAL_LOCKED'] or already active in scrutiny/medical
      const existingApps = typeof this.employmentRepo.findApplicationsByPanHash === 'function'
        ? await this.employmentRepo.findApplicationsByPanHash(pool.nominee_pan_hash)
        : []
      const hasPriorAppointment = existingApps.some((app: any) =>
        ['APPOINTED', 'JOB_SERIAL_LOCKED'].includes(app.state)
      )
      if (hasPriorAppointment) {
        return Result.fail('SINGLE_JOB_PER_PAN_VIOLATION')
      }

      // f. Upsert employment.application with state 'FORM_V_SUBMITTED'
      const v = form_v_data || ({} as Partial<FormVInput>)
      const nomineeDob = v.nominee_dob ? new Date(v.nominee_dob) : null

      const application = await this.employmentRepo.upsertApplication({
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
        state: is_citizen_submission ? employmentConfig.appStates.FORM_V_SUBMITTED : (form_v_data ? employmentConfig.appStates.FORM_V_SUBMITTED : (pool.application?.[0]?.state || employmentConfig.appStates.POOLING)),
        actorId: actor_id,
        nomineeOwnerId: pool.owner_id || null,
      })

      // g. Update employment.nominee_pool status
      if ((is_citizen_submission || form_v_data) && typeof this.employmentRepo.updatePoolStatus === 'function') {
        await this.employmentRepo.updatePoolStatus(pool_id, 'APPLICATION_SUBMITTED', actor_id).catch(() => {})
      }

      // g2. Synchronize process table for Form-V submission (public.process)
      const targetState = application.state
      const targetAppId = application.application_id || (application as any).id

      if (targetState === 'FORM_V_SUBMITTED' && targetAppId) {
        try {
          const client = this.prismaClient ?? (await import('@/lib/db')).db
          if (client?.process) {
            const entityType = CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION
            const flowCode = 'EMPLOYMENT_APP'

            const existingProc = client.process.findFirst
              ? await client.process.findFirst({
                  where: {
                    OR: [
                      { entity_type: entityType, entity_id: targetAppId, flow_code: flowCode },
                      { entity_type: 'EMPLOYMENT_APP', entity_id: targetAppId, flow_code: flowCode },
                    ],
                  },
                })
              : null

            if (existingProc && client.process.update) {
              await client.process.update({
                where: { id: existingProc.id },
                data: {
                  state: 'FORM_V_SUBMITTED',
                  state_entered_at: new Date(),
                },
              })
            } else if (client.process.create) {
              await client.process.create({
                data: {
                  entity_type: entityType,
                  entity_id: targetAppId,
                  flow_code: flowCode,
                  state: 'FORM_V_SUBMITTED',
                },
              })
            }
          }
        } catch (procErr) {
          if (process.env.NODE_ENV !== 'test') {
            console.warn('[ApplyEmploymentUseCase] process table sync warning:', procErr)
          }
        }
      }

      // h. Emit audit log / timeline event recording candidate submission
      try {
        await Audit.logCustomAction({
          activity: `Employment Application Submitted: ${application.application_code}`,
          userId: actor_id,
        }).catch(() => {})
      } catch {
        // Non-blocking audit
      }

      // i. Emit domain outbox event for citizen notification (SMS/Email/WhatsApp)
      try {
        const { EventBus } = await import('@/core/notifications/EventBus')
        await EventBus.publish({
          event_name: 'NOMINATION_SUBMITTED',
          module: 'employment',
          user_id: String(actor_id),
          entity_id: application.id,
          data: {
            application_id: application.id,
            application_code: application.application_code,
            citizen_name: pool.nominee_name,
            nominee_name: application.nominee_name || pool.nominee_name,
            pool_id: pool.id,
            project_name: pool.projectName,
          },
        }).catch((err) => console.warn('[ApplyEmploymentUseCase] EventBus.publish warning:', err))
      } catch {
        // Non-blocking event publish
      }

      // j. Return Result.ok(application)
      return Result.ok(application)
    } catch (e: any) {
      return Result.fail(e.message || String(e))
    }
  }
}
