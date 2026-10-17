import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { db } from '@/lib/db'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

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
  async execute(applicationId: string): Promise<Result<CheckApplicationGatesResult>> {
    try {
      const app = await db.application.findUnique({
        where: { application_id: applicationId },
        include: {
          nominee_pool: {
            include: {
              nominee_pool_contribution: true,
            },
          },
        },
      })

      if (!app) {
        return Result.fail(`Application with ID ${applicationId} not found`)
      }

      const pool = app.nominee_pool
      const contributions = pool?.nominee_pool_contribution ?? []
      const projectClient = db.project
      const project = await projectClient.findUnique({
        where: { projCd: app.project_id },
      })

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
      const isStateValid = app.state === 'WEBSITE_PUBLICATION' || app.state === 'APPOINTED'
      gates.push({
        gate_no: employmentConfig.gates.APPLICATION_STATE,
        code: 'GATE_3_APPLICATION_STATE',
        title: 'Application State (WEBSITE_PUBLICATION)',
        status: isStateValid ? 'PASSED' : (app.state === 'REJECTED' ? 'FAILED' : 'PENDING'),
        message: isStateValid
          ? `Application state '${app.state}' is eligible for appointment`
          : `Current stage '${app.state}'; expected stage 'WEBSITE_PUBLICATION'`,
        details: { currentState: app.state },
      })

      // ── Gate 4: 21-Day Publication Window Cleared ──
      const activeFreezes = await db.workflow_freeze.findMany({
        where: {
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: applicationId,
          status: 'ACTIVE',
        },
      })
      const isFreezeActive = activeFreezes.length > 0
      const nowEpoch = Math.floor(Date.now() / 1000)
      const pubExpiresTs = app.publication_expires_ts ? Number(app.publication_expires_ts) : null
      const isTimeCleared = pubExpiresTs ? nowEpoch >= pubExpiresTs : !isFreezeActive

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
      const existingJob = await db.entitlement_ledger.findFirst({
        where: {
          payee_pan_hash: app.nominee_pan_hash,
          delta_type: 'JOB_CONSUMED',
          NOT: {
            employment_app_id: applicationId,
          },
        },
      })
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
      const consumedCount = await db.entitlement_ledger.count({
        where: {
          proj_cd: app.project_id,
          delta_type: 'JOB_CONSUMED',
        },
      })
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
        const unpossessed = await db.$queryRawUnsafe<any[]>(
          `SELECT 1
           FROM employment.nominee_pool_contribution pc
           JOIN claims.share_register sr ON sr.share_reg_id = pc.share_reg_id
           WHERE pc.pool_id = $1::uuid
             AND pc.status  = 'ACTIVE'
             AND EXISTS (
               SELECT 1 FROM acquisition.plot_schedule ps
               WHERE ps.schedule_id   = sr.schedule_id
                 AND ps.poss_status  != 'TAKEN'
             ) LIMIT 1`,
          app.nominee_pool_id
        )
        if (unpossessed.length > 0) {
          gate8Passed = false
          gate8Msg = 'Patta plot contribution has not completed physical possession (status != TAKEN)'
        }
      } catch (err: any) {
        // Fail loud per BR-21: possession check error must not silently auto-pass
        gate8Passed = false
        gate8Msg = `Failed to verify land possession status: ${err?.message || 'Database error'}`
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
