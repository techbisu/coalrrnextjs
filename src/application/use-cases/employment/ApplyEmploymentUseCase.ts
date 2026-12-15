import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { IEmploymentRepository, ApplicationDTO } from '@/modules/employment/interfaces/IEmploymentRepository'
import { FormVInput, FormVIInput } from '@/shared/schemas/employment-application.schema'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { env } from '@/core/config/env'
import { ITransactionManager } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { EventBus } from '@/core/notifications/EventBus'
import { parseTimestamp } from '@/shared/utils/epoch'
import { formatDOB } from '@/lib/utils/formatters'
import { hasFormAAttachmentForPool } from '@/modules/employment/workflow/employment.guards'
import { normalizePoolApplications } from '@/shared/utils/employment.utils'
import type { NomineeAcknowledgmentData } from '@/modules/employment/application/services/NomineeAcknowledgmentPdfService'

export interface ApplyEmploymentDTO {
  pool_id: string
  actor_id: string
  citizen_pan?: string
  is_citizen_submission?: boolean
  form_v_data?: FormVInput
  form_vi_data?: FormVIInput
}

export type ApplyEmploymentRequest = ApplyEmploymentDTO

export interface IAcknowledgmentArchiveService {
  generateAndArchive(params: {
    data: NomineeAcknowledgmentData
    fileName: string
    ownerId: string
    entityId: string
  }): Promise<string | null>
}

export class ApplyEmploymentUseCase implements IUseCase<ApplyEmploymentDTO, ApplicationDTO, string> {
  private employmentRepo: IEmploymentRepository
  private txManager: ITransactionManager
  private spine: WorkflowSpineEngine
  private acknowledgmentService?: IAcknowledgmentArchiveService

  constructor(
    employmentRepo: IEmploymentRepository,
    txManager?: ITransactionManager,
    spine?: WorkflowSpineEngine,
    acknowledgmentService?: IAcknowledgmentArchiveService
  ) {
    this.employmentRepo = employmentRepo
    this.txManager = txManager ?? new PrismaTransactionManager()
    this.spine = spine ?? new WorkflowSpineEngine({
      prisma: undefined,
      flows: FLOWS as any,
    })
    this.acknowledgmentService = acknowledgmentService
  }

  async execute(request: ApplyEmploymentDTO): Promise<Result<ApplicationDTO, string>> {
    const { pool_id, actor_id, citizen_pan, is_citizen_submission, form_v_data, form_vi_data } = request
    if (!pool_id) {
      return Result.fail('pool_id is required')
    }

    let capturedPool: any = null

    try {
      const txResult = await this.txManager.runInTransaction(async (tx) => {
        // a. Lookup employment.nominee_pool by pool_id with nominee_pool_contribution
        const pool = await this.employmentRepo.findPoolById(pool_id)
        if (!pool) {
          return Result.fail('POOL_NOT_FOUND')
        }
        capturedPool = pool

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
          const otherActivePools = (nomineePools || []).filter((p: any) => {
            const pid = p.pool_id || p.id
            if (!pid || pid === pool_id) return false
            if (
              p.status === 'REVOKED' ||
              p.status === employmentConfig.poolStatuses.CANCELLED ||
              p.status === employmentConfig.poolStatuses.APPLICATION_SUBMITTED ||
              p.status === employmentConfig.poolStatuses.CONSUMED
            ) {
              return false
            }
            const poolApps = normalizePoolApplications(p.application)
            const hasSubmitted =
              poolApps.length > 0 && poolApps[0]?.state !== employmentConfig.appStates.POOLING
            if (hasSubmitted) return false
            return true
          })

          for (const otherPool of otherActivePools) {
            const pid = otherPool.pool_id || otherPool.id
            const otherHasFormA = await hasFormAAttachmentForPool(client, pid)
            if (!otherHasFormA) {
              return Result.fail(
                'All nomination pools for this nominee must have signed Form-A uploaded before submitting an employment application'
              )
            }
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
          state: employmentConfig.appStates.SIGNED_COPY_PENDING,
          actorId: actor_id,
          nomineeOwnerId: pool.owner_id || null,
        }, tx)

        // k. Transition pool to APPLICATION_SUBMITTED inside tx (fail-closed: no .catch swallow)
        if ((is_citizen_submission || form_v_data) && typeof this.employmentRepo.updatePoolStatus === 'function') {
          await this.employmentRepo.updatePoolStatus(pool_id, employmentConfig.poolStatuses.APPLICATION_SUBMITTED, actor_id, tx)
        }

        // l. Defer WorkflowSpineEngine process creation until signed Form-V & Form-VI copies are uploaded
        //    and the application transitions from SIGNED_COPY_PENDING -> FORM_V_SUBMITTED -> ACCEPTED.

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

      if (txResult.isFailure || !txResult.value) {
        return txResult
      }

      const application = txResult.value
      const acknowledgmentFileId = await this.archiveAcknowledgmentPdf(
        application,
        capturedPool,
        request
      )

      return Result.ok(
        acknowledgmentFileId
          ? { ...application, acknowledgment_file_id: acknowledgmentFileId }
          : application
      )
    } catch (e: any) {
      return Result.fail(e.message || String(e))
    }
  }

  private buildAcknowledgmentPayload(
    application: ApplicationDTO,
    pool: any,
    request: ApplyEmploymentDTO
  ): { payload: NomineeAcknowledgmentData; fileName: string; ownerId: string } {
    const formVData = (application?.form_v_data as any) || request.form_v_data || {}
    const formVIData = (application?.form_vi_data as any) || request.form_vi_data || {}
    const candidateName =
      application?.nominee_name || pool?.nominee_name || formVData.nominee_name || 'Nominee Candidate'
    const appCode =
      application?.application_code ||
      (pool?.pool_id ? `POOL-${String(pool.pool_id).slice(0, 8).toUpperCase()}` : request.pool_id)
    const safeCode = appCode.replace(/[^a-zA-Z0-9_-]/g, '_')
    const safeNominee = candidateName.replace(/[^a-zA-Z0-9_-]/g, '_')

    let dobStr = ''
    let ageYears: number | undefined
    let ageMonths: number | undefined
    const rawDob = formVData.nominee_dob || application?.nominee_dob
    if (rawDob) {
      const d = new Date(rawDob)
      if (!isNaN(d.getTime())) {
        dobStr = formatDOB(d, '')
        const now = new Date()
        let years = now.getFullYear() - d.getFullYear()
        let months = now.getMonth() - d.getMonth()
        if (months < 0) {
          years--
          months += 12
        }
        ageYears = Math.max(0, years)
        ageMonths = Math.max(0, months)
      }
    }

    const contributions: any[] = pool?.nominee_pool_contribution || []
    const contributingPlots = contributions.map((c, idx) => ({
      slNo: idx + 1,
      landownerName:
        pool?.land_owner?.full_name || pool?.landowner_name || 'Contributing Landowner',
      mouza: c.share_register?.mouza || 'Acquisition Mouza',
      khatianPlot: c.share_register ? `Plot ${c.share_register.plot_id}` : undefined,
      contributedAcres: Number(c.share_acres || 0),
      shareRegisterRef: c.share_reg_id,
    }))

    const totalPooledAcreage =
      Number(pool?.pooled_acreage || application?.pooled_acreage || 0) ||
      contributions.reduce((acc, c) => acc + Number(c.share_acres || 0), 0)

    const relativeInEcl = Boolean(
      formVData.has_close_relative_in_ecl ||
        formVData.relative_ecl_employee ||
        formVIData.has_close_relative_in_ecl
    )
    const relativeDetails = formVData.relative_name
      ? `${formVData.relative_name} (${formVData.relative_designation || 'Staff'}, ${formVData.relative_mine || 'ECL'})`
      : formVData.relative_ecl_employee?.name
        ? `${formVData.relative_ecl_employee.name} (${formVData.relative_ecl_employee.designation || 'Staff'}, ${formVData.relative_ecl_employee.colliery_or_unit || 'ECL'})`
        : undefined

    const entryMs = parseTimestamp(application?.entry_ts)
    const panHashForMask = application?.nominee_pan_hash || pool?.nominee_pan_hash

    const payload: NomineeAcknowledgmentData = {
      applicationId: application.application_id,
      applicationCode: appCode,
      poolId: pool?.pool_id || application?.pool_id || request.pool_id,
      acknowledgmentNumber: `ACK-${safeCode}`,
      submissionTimestamp: entryMs !== null ? new Date(entryMs) : new Date(),
      status:
        application?.state || pool?.status || employmentConfig.appStates.SIGNED_COPY_PENDING,
      candidate: {
        name: candidateName,
        fatherGuardianName: formVData.nominee_father_name || undefined,
        dob: dobStr || undefined,
        calculatedAgeYears: ageYears,
        calculatedAgeMonths: ageMonths,
        gender:
          application?.nominee_gender ||
          formVData.nominee_gender ||
          employmentConfig.genders.MALE,
        category: application?.nominee_category || formVData.nominee_category || 'General',
        panMasked: panHashForMask ? `•••• ${String(panHashForMask).slice(-4)}` : undefined,
        phoneMasked: application?.nominee_phone || formVData.nominee_phone || undefined,
        address: application?.nominee_address || formVData.nominee_address || undefined,
        education: application?.nominee_education || formVData.nominee_education || undefined,
      },
      pooling: {
        projectName: pool?.project?.projNm || pool?.projectName || 'ECL Colliery Project',
        projCd: application?.proj_cd || pool?.proj_cd,
        areaName: 'Area Land & Revenue Office',
        primaryLandownerName:
          pool?.land_owner?.full_name || pool?.landowner_name || 'Landowner / PAF Head',
        relationshipWithLandloser:
          pool?.relationship_with_landloser || formVIData.relationship_with_landloser || undefined,
        totalPooledAcreage,
        quotaThresholdMet: Boolean(
          pool?.threshold_met || totalPooledAcreage >= employmentConfig.minPoolAcreage
        ),
      },
      contributingPlots,
      relativeDeclaration: {
        hasRelativeInECL: relativeInEcl,
        relativeDetails,
      },
      verificationUrl: `${env.NEXT_PUBLIC_APP_URL}/citizen?app=${safeCode}`,
    }

    return {
      payload,
      fileName: `Nomination_Acknowledgment_${safeNominee}_${safeCode}.pdf`,
      ownerId: application?.nominee_owner_id || pool?.owner_id || String(request.actor_id || 'system'),
    }
  }

  private async archiveAcknowledgmentPdf(
    application: ApplicationDTO,
    pool: any,
    request: ApplyEmploymentDTO
  ): Promise<string | null> {
    if (!application?.application_id) return null

    try {
      const { payload, fileName, ownerId } = this.buildAcknowledgmentPayload(
        application,
        pool,
        request
      )

      if (this.acknowledgmentService) {
        return await this.acknowledgmentService.generateAndArchive({
          data: payload,
          fileName,
          ownerId,
          entityId: application.application_id,
        })
      }

      const [{ NomineeAcknowledgmentPdfService }, { uploadFileUseCase }] = await Promise.all([
        import('@/modules/employment/application/services/NomineeAcknowledgmentPdfService'),
        import('@/infrastructure/di/modules/file.di'),
      ])

      const pdfBuffer = await NomineeAcknowledgmentPdfService.generate(payload)
      const uploadResult = await uploadFileUseCase.execute({
        buffer: pdfBuffer,
        originalName: fileName,
        mimeType: 'application/pdf',
        sizeBytes: pdfBuffer.length,
        ownerId,
        entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entityId: application.application_id,
        module: MODULE_CODES.EMPLOYMENT_APP,
        tags: ['ACKNOWLEDGMENT_RECEIPT'],
      })

      if (uploadResult.isSuccess) {
        return uploadResult.value?.id ?? (uploadResult.value as any)?.file_id ?? null
      }

      console.warn(
        '[ApplyEmploymentUseCase] Non-fatal acknowledgment archive warning:',
        uploadResult.error
      )
      return null
    } catch (archiveErr) {
      console.warn('[ApplyEmploymentUseCase] Non-fatal acknowledgment archive warning:', archiveErr)
      return null
    }
  }
}
