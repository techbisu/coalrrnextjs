import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { nowEpoch } from '@/shared/utils/epoch'
import type { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'
import { PrismaEmploymentRepository } from '@/infrastructure/persistence/repositories/PrismaEmploymentRepository'
import { db } from '@/lib/db'

export interface GateResult {
  gate_no: number
  code: string
  title: string
  status: 'PASSED' | 'FAILED' | 'NOT_APPLICABLE' | 'PENDING'
  message: string
  details?: Record<string, unknown>
}

export interface CheckApplicationGatesOptions {
  /** Override the expected pre-appointment state (default: WEBSITE_PUBLICATION). */
  expectedState?: string | string[]
}

export interface CheckApplicationGatesResult {
  application_id: string
  application_code: string
  all_gates_passed: boolean
  can_appoint: boolean
  current_state: string
  gates: GateResult[]
  blocking_reasons: string[]
  summary: Record<string, unknown>
}

export type CheckApplicationGatesRequest =
  | string
  | { applicationId: string; tx?: unknown; options?: CheckApplicationGatesOptions }

export class CheckApplicationGatesUseCase implements IUseCase<CheckApplicationGatesRequest, CheckApplicationGatesResult> {
  constructor(
    private readonly employmentRepository: IEmploymentRepository = new PrismaEmploymentRepository()
  ) {}

  async execute(request: CheckApplicationGatesRequest): Promise<Result<CheckApplicationGatesResult>> {
    try {
      const { applicationId, tx, options } =
        typeof request === 'string'
          ? { applicationId: request, tx: undefined, options: undefined }
          : request
      if (!applicationId) return Result.fail('validation.application_id_required')

      const client: any = tx ?? db

      const app = await this.employmentRepository.findApplicationById(applicationId)
      if (!app) {
        return Result.fail(`Application with ID ${applicationId} not found`)
      }

      const pool = app.nominee_pool
      const contributions = pool?.nominee_pool_contribution ?? []
      const project = await this.employmentRepository.getProjectByCode(app.proj_cd)

      // Terminal APPOINTED inspection mode is active ONLY when the caller did not
      // constrain expectedState (e.g. UI/audit view). Pre-appointment guards
      // (eightGatesPass) always pass expectedState explicitly, preserving 100%
      // strict pre-appointment enforcement.
      const isAppointedInspection =
        !options?.expectedState && app.state === EMPLOYMENT_STATES.APPOINTED

      // Resolve expected pre-appointment state (Part B2 predecessor of APPOINTED)
      const expectedStates = options?.expectedState
        ? Array.isArray(options.expectedState)
          ? options.expectedState
          : [options.expectedState]
        : [EMPLOYMENT_STATES.WEBSITE_PUBLICATION]

      const gates: GateResult[] = []
      const blockingReasons: string[] = []

      // ── Gate 1: Pool Threshold Met ──
      // Pre-appointment requires THRESHOLD_MET or APPLICATION_SUBMITTED AND pooled_acreage >= minPoolAcreage.
      // Post-appointment inspection also accepts CONSUMED pool when acreage threshold holds.
      const pooledAcreage = Number(pool?.pooled_acreage ?? 0)
      const poolStatusOk =
        pool?.status === employmentConfig.poolStatuses.THRESHOLD_MET ||
        pool?.status === employmentConfig.poolStatuses.APPLICATION_SUBMITTED ||
        (isAppointedInspection && pool?.status === employmentConfig.poolStatuses.CONSUMED)
      const acreageOk = pooledAcreage >= employmentConfig.minPoolAcreage
      const gate1Passed = poolStatusOk && acreageOk
      gates.push({
        gate_no: employmentConfig.gates.POOL_THRESHOLD,
        code: 'GATE_1_POOL_THRESHOLD',
        title: 'Pool Threshold Met',
        status: gate1Passed ? 'PASSED' : 'FAILED',
        message: gate1Passed
          ? pool?.status === employmentConfig.poolStatuses.CONSUMED
            ? `Pool threshold met: ${pooledAcreage.toFixed(4)} acres pooled (pool status: ${pool?.status} after appointment)`
            : `Pool threshold met: ${pooledAcreage.toFixed(4)} acres pooled (status: ${pool?.status})`
          : `Insufficient acreage or invalid pool status: ${pooledAcreage.toFixed(4)} ac pooled (min required: ${employmentConfig.minPoolAcreage.toFixed(4)} ac, status: ${pool?.status ?? 'NONE'})`,
        details: { pooledAcreage, minRequired: employmentConfig.minPoolAcreage, poolStatus: pool?.status, poolStatusOk, acreageOk },
      })
      if (!gate1Passed) blockingReasons.push('Gate 1: Pool threshold not met (invalid pool status or insufficient acreage)')

      // ── Gate 2: All Contributions Active (or Consumed on Appointed Inspection) ──
      // Fail closed if no contributions, any contribution is REVOKED, or any contribution has an unexpected status.
      const activeContributions = contributions.filter((c) => c.status === employmentConfig.contributionStatuses.ACTIVE)
      const consumedContributions = contributions.filter((c) => c.status === employmentConfig.contributionStatuses.CONSUMED)
      const revokedCount = contributions.filter((c) => c.status === employmentConfig.contributionStatuses.REVOKED).length
      const validContributionCount = isAppointedInspection
        ? activeContributions.length + consumedContributions.length
        : activeContributions.length
      const gate2Passed =
        contributions.length > 0 &&
        revokedCount === 0 &&
        validContributionCount === contributions.length
      gates.push({
        gate_no: employmentConfig.gates.ALL_CONTRIBUTIONS_ACTIVE,
        code: 'GATE_2_CONTRIBUTIONS_ACTIVE',
        title: 'All Contributions Active',
        status: gate2Passed ? 'PASSED' : 'FAILED',
        message: gate2Passed
          ? isAppointedInspection && consumedContributions.length > 0
            ? `All ${contributions.length} contributing family shares verified & CONSUMED upon appointment (${consumedContributions.length} consumed, ${activeContributions.length} active)`
            : `All ${contributions.length} contributing family shares are ACTIVE`
          : `${revokedCount} contribution(s) are REVOKED; ${contributions.length - validContributionCount} contribution(s) not ${isAppointedInspection ? 'ACTIVE or CONSUMED' : 'ACTIVE'}`,
        details: {
          totalContributions: contributions.length,
          activeContributions: activeContributions.length,
          consumedContributions: consumedContributions.length,
          revokedCount,
        },
      })
      if (!gate2Passed) blockingReasons.push('Gate 2: Not all contributions are active')

      // ── Gate 3: Canonical Application State ──
      // Default expected state is WEBSITE_PUBLICATION (Part B2 predecessor of APPOINTED).
      // Terminal APPOINTED inspection passes Gate 3 while keeping can_appoint = false.
      const isStateValid = isAppointedInspection || expectedStates.includes(app.state)
      gates.push({
        gate_no: employmentConfig.gates.APPLICATION_STATE,
        code: 'GATE_3_APPLICATION_STATE',
        title: 'Application State Valid',
        status: isStateValid ? 'PASSED' : 'FAILED',
        message: isAppointedInspection
          ? `Application is in terminal '${app.state}' state (appointment completed)`
          : isStateValid
            ? `Application state '${app.state}' is eligible for appointment`
            : `Current stage '${app.state}'; expected stage(s) ${expectedStates.join(' or ')}`,
        details: { currentState: app.state, expectedStates, isAppointedInspection },
      })
      if (!isStateValid) blockingReasons.push(`Gate 3: Application state '${app.state}' is not eligible for appointment`)

      // ── Gate 4: 21-Day Publication Window Cleared ──
      // Require notice_end_ts <= nowEpoch() AND zero active EMPLOYMENT_FROZEN / WEBSITE_PUBLICATION freezes.
      const activeFreezes = await this.employmentRepository.getActiveFreezesForEntity(
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        applicationId
      )
      const employmentFrozenFreezes = activeFreezes.filter(
        (f) => f.freeze_type === employmentConfig.freezeType || employmentConfig.legacyFreezeAliases.includes(f.freeze_type)
      )
      const nowTs = Number(nowEpoch())
      const pubExpiresTs = app.publication_expires_ts ? Number(app.publication_expires_ts) : null
      const isTimeCleared = pubExpiresTs ? nowTs >= pubExpiresTs : false
      const gate4Passed = employmentFrozenFreezes.length === 0 && isTimeCleared
      gates.push({
        gate_no: employmentConfig.gates.PUBLICATION_WINDOW_CLEARED,
        code: 'GATE_4_PUBLICATION_WINDOW',
        title: '21-Day Statutory Notice Window Cleared',
        status: gate4Passed ? 'PASSED' : 'FAILED',
        message: gate4Passed
          ? '21-day statutory public objection notice window completed and cleared'
          : employmentFrozenFreezes.length > 0
            ? `${employmentFrozenFreezes.length} active EMPLOYMENT_FROZEN freeze(s) still blocking appointment`
            : 'Publication window has not yet completed',
        details: { activeFreezesCount: employmentFrozenFreezes.length, pubExpiresTs, nowTs, isTimeCleared },
      })
      if (!gate4Passed) blockingReasons.push('Gate 4: 21-day publication window not cleared or active freeze exists')

      // ── Gate 5: Female Nominee Counselling ──
      const isFemale = app.nominee_gender === employmentConfig.genders.FEMALE
      const hasCounselling = app.female_counselling_data != null
      let gate5Status: 'PASSED' | 'FAILED' | 'NOT_APPLICABLE' = 'NOT_APPLICABLE'
      let gate5Msg = 'Male/Transgender nominee — Form-XXIII counselling not required'

      if (isFemale) {
        if (hasCounselling) {
          gate5Status = 'PASSED'
          gate5Msg = 'Female nominee Form-XXIII counselling verified and attached'
        } else {
          gate5Status = 'FAILED'
          gate5Msg = 'Female nominee requires mandatory Form-XXIII counselling before appointment'
        }
      }

      gates.push({
        gate_no: employmentConfig.gates.FEMALE_COUNSELLING,
        code: 'GATE_5_FEMALE_COUNSELLING',
        title: 'Female Nominee Counselling (Form-XXIII)',
        status: gate5Status,
        message: gate5Msg,
        details: { isFemale, hasCounsellingData: hasCounselling },
      })
      if (gate5Status === 'FAILED') blockingReasons.push('Gate 5: Female nominee counselling not completed')

      // ── Gate 6: Cross-Project PAN Duplicity Check ──
      const existingJob = await this.employmentRepository.getExistingJobConsumption(
        app.nominee_pan_hash,
        applicationId
      )
      const isPanDuplicate = !!existingJob
      gates.push({
        gate_no: employmentConfig.gates.PAN_NOT_ALREADY_EMPLOYED,
        code: 'GATE_6_PAN_DUPLICITY',
        title: 'Cross-Project Duplicity Check (PAN)',
        status: isPanDuplicate ? 'FAILED' : 'PASSED',
        message: isPanDuplicate
          ? `Nominee PAN has already consumed a job serial in project ${existingJob.proj_cd} (serial ${existingJob.job_serial_code})`
          : 'Nominee PAN has no prior employment records across ECL projects',
        details: { nomineePanHash: app.nominee_pan_hash, duplicateRecord: existingJob?.entry_id },
      })
      if (isPanDuplicate) blockingReasons.push('Gate 6: Nominee PAN already employed in another project')

      // ── Gate 7: Project Employment Quota Remaining ──
      // Fail-closed: missing project or NULL/0 quota defaults to 0 (defaultQuotaFallback).
      const totalSanctioned = Number(project?.totalEmpSanctioned ?? employmentConfig.defaultQuotaFallback)
      const consumedCount = await this.employmentRepository.countConsumedJobsForProject(app.proj_cd)
      const remainingQuota = totalSanctioned - consumedCount
      const gate7Passed = remainingQuota >= 1 || app.state === EMPLOYMENT_STATES.APPOINTED
      gates.push({
        gate_no: employmentConfig.gates.QUOTA_REMAINING,
        code: 'GATE_7_QUOTA_REMAINING',
        title: 'Project Employment Quota Available',
        status: gate7Passed ? 'PASSED' : 'FAILED',
        message: gate7Passed
          ? `Quota available: ${consumedCount} of ${totalSanctioned} consumed (${remainingQuota} remaining)`
          : `Employment quota exhausted: ${consumedCount} of ${totalSanctioned} already consumed`,
        details: { totalSanctioned, consumedCount, remainingQuota },
      })
      if (!gate7Passed) blockingReasons.push('Gate 7: Employment quota exhausted')

      // ── Gate 8: Patta Possession Taken ──
      // Dynamic verification per M40 aligned procedure
      let gate8Passed = true
      let gate8Msg = 'Land possession status verified'
      try {
        const poolId = app.pool_id || (app as any).nominee_pool_id
        if (!poolId) {
          gate8Passed = false
          gate8Msg = 'Patta possession verification failed: Nominee pool ID missing'
        } else {
          const unpossessed = await this.employmentRepository.getUnpossessedPlots(poolId)
          if (unpossessed.length > 0) {
            gate8Passed = false
            gate8Msg = 'Patta plot contribution has not completed physical possession (status != TAKEN)'
          }
        }
      } catch (err: any) {
        // Fail closed per BR-21: possession check error must not silently auto-pass
        gate8Passed = false
        gate8Msg = `Patta possession verification failed: ${err instanceof Error ? err.message : String(err)}`
      }

      gates.push({
        gate_no: employmentConfig.gates.PATTA_POSSESSION,
        code: 'GATE_8_PATTA_POSSESSION',
        title: 'Patta Land Possession Verification',
        status: gate8Passed ? 'PASSED' : 'FAILED',
        message: gate8Passed
          ? 'Physical land possession is taken for contributing plots'
          : gate8Msg,
      })

      // ── Gate 9: Statutory Offline Milestones Cleared ──
      // Verify all mandatory offline clearances are COMPLETED in master.manual_milestone.
      const mandatoryMilestones = [
        employmentConfig.milestoneCodes.SCREENING_COMMITTEE,
        employmentConfig.milestoneCodes.GAZETTE_PUBLICATION,
        employmentConfig.milestoneCodes.MEDICAL_FITNESS,
        employmentConfig.milestoneCodes.POLICE_VERIFICATION,
        employmentConfig.milestoneCodes.DIRECTOR_PERSONNEL,
        employmentConfig.milestoneCodes.CMD_SANCTION,
        employmentConfig.milestoneCodes.BOARD_RESOLUTION,
      ]

      let gate9Passed = true
      let gate9Msg = 'All statutory offline milestones cleared'
      const missingMilestones: string[] = []
      const milestoneDetails: Array<{ code: string; status: string }> = []

      try {
        for (const code of mandatoryMilestones) {
          const milestone = await client.manual_milestone?.findFirst?.({
            where: {
              entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
              entity_id: applicationId,
              milestone_type: code,
              outcome: 'COMPLETED',
            },
          }) ?? null

          const status = milestone ? 'COMPLETED' : 'PENDING'
          milestoneDetails.push({ code, status })

          if (!milestone) {
            gate9Passed = false
            missingMilestones.push(code)
          }
        }

        if (missingMilestones.length === 0) {
          gate9Passed = true
          gate9Msg = 'All statutory offline milestones cleared'
        } else if (isAppointedInspection) {
          gate9Passed = true
          gate9Msg = `Terminal ${EMPLOYMENT_STATES.APPOINTED} record — statutory clearances completed prior to appointment (unbackfilled milestone record(s): ${missingMilestones.join(', ')})`
        } else {
          gate9Passed = false
          gate9Msg = `Missing offline milestone clearances: ${missingMilestones.join(', ')}`
        }
      } catch (err: any) {
        gate9Passed = false
        gate9Msg = `Statutory milestone verification failed: ${err instanceof Error ? err.message : String(err)}`
      }

      gates.push({
        gate_no: employmentConfig.gates.MONETARY_NOT_EXHAUSTED,
        code: 'GATE_9_STATUTORY_MILESTONES',
        title: 'Statutory Offline Milestones Cleared',
        status: gate9Passed ? 'PASSED' : 'FAILED',
        message: gate9Msg,
        details: {
          mandatoryMilestones,
          milestoneDetails,
          missingMilestones,
        },
      })
      if (!gate9Passed) blockingReasons.push(`Gate 9: Missing statutory milestones: ${missingMilestones.join(', ')}`)

      const allGatesPassed = gates.every(
        (g) => g.status === 'PASSED' || g.status === 'NOT_APPLICABLE'
      )

      const canAppoint = allGatesPassed && app.state === EMPLOYMENT_STATES.WEBSITE_PUBLICATION

      const summary: Record<string, unknown> = {
        totalGates: gates.length,
        passedGates: gates.filter((g) => g.status === 'PASSED').length,
        failedGates: gates.filter((g) => g.status === 'FAILED').length,
        notApplicableGates: gates.filter((g) => g.status === 'NOT_APPLICABLE').length,
        blockingReasonCount: blockingReasons.length,
      }

      return Result.ok({
        application_id: app.application_id,
        application_code: app.application_code,
        all_gates_passed: allGatesPassed,
        can_appoint: canAppoint,
        current_state: app.state,
        gates,
        blocking_reasons: blockingReasons,
        summary,
      })
    } catch (error) {
      console.error('[CheckApplicationGatesUseCase] Error evaluating gates:', error)
      return Result.fail(error instanceof Error ? error.message : String(error))
    }
  }
}

export const checkApplicationGatesUseCase = new CheckApplicationGatesUseCase()
