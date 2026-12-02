import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { nowEpoch } from '@/shared/utils/epoch'
import type { IEmploymentRepository } from '@/modules/employment/interfaces/IEmploymentRepository'
import { PrismaEmploymentRepository } from '@/infrastructure/persistence/repositories/PrismaEmploymentRepository'

export interface GateResult {
  gate_no: number
  code: string
  title: string
  status: 'PASSED' | 'FAILED' | 'NOT_APPLICABLE' | 'PENDING'
  message: string
  details?: Record<string, unknown>
}

export interface CheckApplicationGatesResult {
  application_id: string
  application_code: string
  all_gates_passed: boolean
  can_appoint: boolean
  current_state: string
  gates: GateResult[]
}

export class CheckApplicationGatesUseCase implements IUseCase<string, CheckApplicationGatesResult> {
  constructor(
    private readonly employmentRepository: IEmploymentRepository = new PrismaEmploymentRepository()
  ) {}

  async execute(applicationId: string): Promise<Result<CheckApplicationGatesResult>> {
    try {
      const app = await this.employmentRepository.findApplicationById(applicationId)

      if (!app) {
        return Result.fail(`Application with ID ${applicationId} not found`)
      }

      const pool = app.nominee_pool
      const contributions = pool?.nominee_pool_contribution ?? []
      const project = await this.employmentRepository.getProjectByCode(app.proj_cd)

      const gates: GateResult[] = []

      // ── Gate 1: Pool Threshold Met (min 2.00 ac) ──
      const pooledAcreage = Number(pool?.pooled_acreage ?? 0)
      const thresholdMet = pool?.status === 'THRESHOLD_MET' || pooledAcreage >= employmentConfig.minPoolAcreage
      gates.push({
        gate_no: employmentConfig.gates.POOL_THRESHOLD,
        code: 'GATE_1_POOL_THRESHOLD',
        title: 'Pool Threshold (>= 2.00 Acres)',
        status: thresholdMet ? 'PASSED' : 'FAILED',
        message: thresholdMet
          ? `Pool threshold met: ${pooledAcreage.toFixed(4)} acres pooled (status: ${pool?.status})`
          : `Insufficient acreage: ${pooledAcreage.toFixed(4)} ac pooled (min required: ${employmentConfig.minPoolAcreage.toFixed(4)} ac)`,
        details: { pooledAcreage, minRequired: employmentConfig.minPoolAcreage, poolStatus: pool?.status },
      })

      // ── Gate 2: No Revoked Contributions ──
      const revokedCount = contributions.filter((c) => c.status === 'REVOKED').length
      const gate2Passed = revokedCount === 0 && contributions.length > 0
      gates.push({
        gate_no: employmentConfig.gates.ALL_CONTRIBUTIONS_ACTIVE,
        code: 'GATE_2_CONTRIBUTIONS_ACTIVE',
        title: 'All Contributions Active',
        status: gate2Passed ? 'PASSED' : 'FAILED',
        message: gate2Passed
          ? `All ${contributions.length} contributing family shares are ACTIVE`
          : `${revokedCount} contribution(s) are REVOKED in nominee pool`,
        details: { totalContributions: contributions.length, revokedCount },
      })

      // ── Gate 3: Application State Valid ──
      // In appointment procedure: requires WEBSITE_PUBLICATION (or already APPOINTED)
      const isStateValid = app.state === WORKFLOW_STAGE.WEBSITE_PUBLICATION || app.state === WORKFLOW_STAGE.APPOINTED
      gates.push({
        gate_no: employmentConfig.gates.APPLICATION_STATE,
        code: 'GATE_3_APPLICATION_STATE',
        title: 'Application State (WEBSITE_PUBLICATION)',
        status: isStateValid ? 'PASSED' : (app.state === WORKFLOW_STAGE.REJECTED ? 'FAILED' : 'PENDING'),
        message: isStateValid
          ? `Application state '${app.state}' is eligible for appointment`
          : `Current stage '${app.state}'; expected stage 'WEBSITE_PUBLICATION'`,
        details: { currentState: app.state },
      })

      // ── Gate 4: 21-Day Publication Window Cleared ──
      const activeFreezes = await this.employmentRepository.getActiveFreezesForEntity(
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        applicationId
      )
      const isFreezeActive = activeFreezes.length > 0
      const nowTs = Number(nowEpoch())
      const pubExpiresTs = app.publication_expires_ts ? Number(app.publication_expires_ts) : null
      const isTimeCleared = pubExpiresTs ? nowTs >= pubExpiresTs : !isFreezeActive

      const gate4Passed = !isFreezeActive && isTimeCleared
      gates.push({
        gate_no: employmentConfig.gates.PUBLICATION_WINDOW_CLEARED,
        code: 'GATE_4_PUBLICATION_WINDOW',
        title: '21-Day Statutory Notice Window',
        status: gate4Passed ? 'PASSED' : (isFreezeActive ? 'FAILED' : 'PENDING'),
        message: gate4Passed
          ? '21-day statutory public objection notice window completed and cleared'
          : (isFreezeActive
              ? '21-day public objection freeze is still ACTIVE on workflow'
              : 'Publication window has not yet completed'),
        details: { activeFreezesCount: activeFreezes.length, pubExpiresTs },
      })

      // ── Gate 5: Female Nominee Counselling (Form-XXIII) ──
      const isFemale = app.nominee_gender === 'F'
      const hasCounselling = app.female_counselling_data != null
      let gate5Status: 'PASSED' | 'FAILED' | 'NOT_APPLICABLE' = 'NOT_APPLICABLE'
      let gate5Msg = 'Male/Transgender nominee — Form-XXIII counseling not required'

      if (isFemale) {
        if (hasCounselling) {
          gate5Status = 'PASSED'
          gate5Msg = 'Female nominee Form-XXIII counseling verified and attached'
        } else {
          gate5Status = 'FAILED'
          gate5Msg = 'Female nominee requires mandatory Form-XXIII counseling before appointment'
        }
      }

      gates.push({
        gate_no: employmentConfig.gates.FEMALE_COUNSELLING,
        code: 'GATE_5_FEMALE_COUNSELLING',
        title: 'Female Nominee Counseling (Form-XXIII)',
        status: gate5Status,
        message: gate5Msg,
        details: { isFemale, hasCounsellingData: hasCounselling },
      })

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

      // ── Gate 7: Project Employment Quota Remaining ──
      const totalSanctioned = Number(project?.totalEmpSanctioned ?? 50)
      const consumedCount = await this.employmentRepository.countConsumedJobsForProject(app.proj_cd)
      const remainingQuota = totalSanctioned - consumedCount
      const gate7Passed = remainingQuota >= 1 || app.state === 'APPOINTED'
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

      // ── Gate 9: BR-02 XOR — Share Not Exhausted by Monetary Compensation ──
      let gate9Passed = true
      let gate9Msg =
        'All pledged land shares retain employment eligibility (not exhausted by monetary compensation)'
      let exhaustedShares: Array<{
        share_reg_id: string
        plot_no: string
        owner_name?: string
        reason?: string
      }> = []

      try {
        const poolId = app.pool_id || (app as any).nominee_pool_id
        if (!poolId) {
          gate9Passed = false
          gate9Msg = 'BR-02 XOR verification failed: Nominee pool ID missing'
        } else if (typeof this.employmentRepository.getMonetaryExhaustedSharesForPool !== 'function') {
          gate9Passed = false
          gate9Msg = 'BR-02 XOR verification failed: Repository share-exhaustion check unavailable'
        } else {
          exhaustedShares = await this.employmentRepository.getMonetaryExhaustedSharesForPool(poolId)
          if (exhaustedShares.length > 0) {
            gate9Passed = false
            const shareSummary = exhaustedShares
              .map(
                (s) =>
                  `${s.share_reg_id}${s.plot_no ? ` (Plot ${s.plot_no})` : ''}${s.reason ? ` [${s.reason}]` : ''}`
              )
              .join(', ')
            gate9Msg = `BR-02 XOR violation: ${exhaustedShares.length} pledged share(s) exhausted by monetary compensation in lieu of employment: ${shareSummary}`
          }
        }
      } catch (err: any) {
        // Fail closed per BR-02 / BR-21
        gate9Passed = false
        gate9Msg = `BR-02 XOR verification failed: ${err instanceof Error ? err.message : String(err)}`
      }

      gates.push({
        gate_no: employmentConfig.gates.MONETARY_NOT_EXHAUSTED,
        code: 'GATE_9_MONETARY_NOT_EXHAUSTED',
        title: 'BR-02 XOR — Share Not Exhausted by Monetary Compensation',
        status: gate9Passed ? 'PASSED' : 'FAILED',
        message: gate9Msg,
        details: {
          exhaustedSharesCount: exhaustedShares.length,
          exhaustedShares,
        },
      })

      const allGatesPassed = gates.every(
        (g) => g.status === 'PASSED' || g.status === 'NOT_APPLICABLE'
      )

      const canAppoint = allGatesPassed && app.state === 'WEBSITE_PUBLICATION'

      return Result.ok({
        application_id: app.application_id,
        application_code: app.application_code,
        all_gates_passed: allGatesPassed,
        can_appoint: canAppoint,
        current_state: app.state,
        gates,
      })
    } catch (error) {
      console.error('[CheckApplicationGatesUseCase] Error evaluating gates:', error)
      return Result.fail(error instanceof Error ? error.message : String(error))
    }
  }
}

export const checkApplicationGatesUseCase = new CheckApplicationGatesUseCase()
