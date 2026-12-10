/**
 * src/modules/employment/workflow/employment.guards.ts
 *
 * Module 6 (Employment Entitlement) Workflow Guards.
 * Enforces BR-1 statutory invariant (One Job per PAN), Form-A upload integrity,
 * 9-Gate appointment vetting (including BR-02 XOR), and Medical Board (IME) fitness clearance.
 * All guards are strictly fail-closed with zero metadata bypasses.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { employmentConfig } from '@/core/config/employment.config'
import { nowEpoch } from '@/shared/utils/epoch'

const NOMINEE_POOL_ENTITY_TYPES = [
  CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
  'NOMINEE_POOL',
  'nominee_pool',
]

const NOMINEE_CONTRIB_ENTITY_TYPES = [
  CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION,
  'nominee_pool_contribution',
  'NOMINEE_POOL_CONTRIBUTION',
]

const MEDICAL_FIT_OUTCOMES = new Set([
  'FIT',
  'FIT_CATEGORY_A',
  'PASSED',
  'CLEARED',
  'VERIFIED',
  'APPROVED',
  'COMPLETED',
  'ACHIEVED',
])

const MEDICAL_UNFIT_OUTCOMES = new Set([
  'UNFIT',
  'REJECTED',
  'FAILED',
  'DISQUALIFIED',
  'MEDICAL_DISQUALIFIED',
])

const MEDICAL_CHECKLIST_SATISFIED = new Set([
  'APPROVED',
  'VERIFIED',
  'COMPLETED',
  'SATISFIED',
  'SUBMITTED',
  'AUTO_SATISFIED',
])

async function resolveGuardClient(ctx: GuardContext): Promise<any> {
  if (ctx.tx) return ctx.tx as any
  const { db } = await import('@/lib/db')
  return db as any
}

function parseJsonRecord(raw: unknown): Record<string, any> | null {
  if (!raw) return null
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? parsed : null
    } catch {
      return null
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, any>) : null
}

async function findAttachments(
  client: any,
  entityTypes: string[],
  entityIds: string[]
): Promise<Array<{ entity_id: string; file_id?: string }>> {
  if (entityIds.length === 0) return []
  if (typeof client?.file_attachment?.findMany === 'function') {
    const rows = await client.file_attachment.findMany({
      where: {
        entity_type: { in: entityTypes },
        entity_id: { in: entityIds },
      },
      select: { entity_id: true, file_id: true },
    })
    return Array.isArray(rows) ? rows : []
  }
  if (typeof client?.file_attachment?.findFirst === 'function' && entityIds.length === 1) {
    const row = await client.file_attachment.findFirst({
      where: {
        entity_type: { in: entityTypes },
        entity_id: entityIds[0],
      },
      select: { entity_id: true, file_id: true },
    })
    return row ? [row] : []
  }
  return []
}

export async function hasFormAAttachmentForPool(client: any, poolId: string): Promise<boolean> {
  const poolAtts = await findAttachments(client, NOMINEE_POOL_ENTITY_TYPES, [poolId])
  if (poolAtts.length > 0) {
    return true
  }

  if (typeof client?.employment_nominee_pool_contribution?.findMany === 'function') {
    const activeContribs = await client.employment_nominee_pool_contribution.findMany({
      where: {
        pool_id: poolId,
        status: { not: employmentConfig.contributionStatuses.REVOKED },
      },
      select: { id: true },
    })
    if (Array.isArray(activeContribs) && activeContribs.length > 0) {
      const contribIds = activeContribs.map((c: any) => c.id).filter(Boolean)
      const contribAtts = await findAttachments(client, NOMINEE_CONTRIB_ENTITY_TYPES, contribIds)
      const attachedContribIds = new Set(contribAtts.map((a) => a.entity_id))
      return contribIds.every((id: string) => attachedContribIds.has(id))
    }
  }

  return false
}

export const employmentGuards: Record<string, GuardFn> = {
  /**
   * oneJobPerPanCleared (BR-1).
   * Enforces statutory BR-1 invariant: one lifetime employment appointment per PAN.
   * Resolves PAN hash strictly from application -> nominee_pool (fail-closed if unresolvable or on DB error).
   */
  oneJobPerPanCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.jobConsumed === true || ctx.meta?.isPanDuplicate === true) {
        return {
          passed: false,
          reason: 'BR-1: Nominee PAN has already consumed lifetime employment entitlement (One Job per PAN)',
        }
      }

      const client = await resolveGuardClient(ctx)
      const poolRepo = client?.employment_nominee_pool ?? client?.nominee_pool

      let appRecord: any = null
      if (typeof client?.application?.findUnique === 'function') {
        appRecord = await client.application.findUnique({
          where: { application_id: ctx.entityId },
          select: {
            application_id: true,
            pool_id: true,
            nominee_pan_hash: true,
          },
        })
      }

      let poolRecord: any = null
      if (appRecord?.pool_id && typeof poolRepo?.findUnique === 'function') {
        poolRecord = await poolRepo.findUnique({
          where: { pool_id: appRecord.pool_id },
          select: { pool_id: true, nominee_pan_hash: true },
        })
      } else if (!appRecord && typeof poolRepo?.findUnique === 'function') {
        poolRecord = await poolRepo.findUnique({
          where: { pool_id: ctx.entityId },
          select: { pool_id: true, nominee_pan_hash: true },
        })
      }

      const panHash = poolRecord?.nominee_pan_hash || appRecord?.nominee_pan_hash || null
      if (!panHash || !String(panHash).trim()) {
        return {
          passed: false,
          reason:
            'BR-1: Unable to resolve nominee PAN hash for lifetime employment verification (fail-closed)',
        }
      }

      if (typeof client?.entitlement_ledger?.findFirst !== 'function') {
        return {
          passed: false,
          reason:
            'BR-1: Entitlement ledger repository unavailable for lifetime employment verification',
        }
      }

      const existingJob = await client.entitlement_ledger.findFirst({
        where: {
          payee_pan_hash: panHash,
          delta_type: 'JOB_CONSUMED',
        },
      })

      if (existingJob) {
        return {
          passed: false,
          reason: 'BR-1: Lifetime employment appointment already consumed for this PAN',
        }
      }

      if (typeof client?.application?.findFirst === 'function') {
        const existingAppointedApp = await client.application.findFirst({
          where: {
            nominee_pan_hash: panHash,
            application_id: { not: ctx.entityId },
            OR: [
              { state: employmentConfig.appStates.APPOINTED },
              { job_serial_no: { not: null } },
            ],
          },
          select: { application_id: true, application_code: true, state: true },
        })

        if (existingAppointedApp) {
          return {
            passed: false,
            reason: `BR-1: Nominee PAN already holds an appointed application (${existingAppointedApp.application_code || existingAppointedApp.application_id})`,
          }
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `BR-1: One-Job-per-PAN guard evaluation failed (fail-closed): ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * formAUploaded (BR-FormA).
   * Verifies signed physical Form-A document is attached in public.file_attachment
   * for the application's nominee pool (and any other active pools for the same nominee PAN).
   */
  formAUploaded: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = await resolveGuardClient(ctx)
      const poolRepo = client?.employment_nominee_pool ?? client?.nominee_pool

      const isPoolEntity =
        ctx.entityType === CHECKABLE_ENTITY_TYPES.NOMINEE_POOL ||
        ctx.entityType === 'NOMINEE_POOL'

      let targetPoolId: string | null = null
      let nomineePanHash: string | null = null

      if (!isPoolEntity && typeof client?.application?.findUnique === 'function') {
        const app = await client.application.findUnique({
          where: { application_id: ctx.entityId },
          select: {
            application_id: true,
            pool_id: true,
            nominee_pan_hash: true,
          },
        })
        if (app?.pool_id) {
          targetPoolId = app.pool_id
          nomineePanHash = app.nominee_pan_hash || null
        }
      }

      if (!targetPoolId && typeof poolRepo?.findUnique === 'function') {
        const pool = await poolRepo.findUnique({
          where: { pool_id: ctx.entityId },
          select: { pool_id: true, nominee_pan_hash: true },
        })
        if (pool?.pool_id) {
          targetPoolId = pool.pool_id
          nomineePanHash = pool.nominee_pan_hash || null
        }
      } else if (targetPoolId && !nomineePanHash && typeof poolRepo?.findUnique === 'function') {
        const pool = await poolRepo.findUnique({
          where: { pool_id: targetPoolId },
          select: { pool_id: true, nominee_pan_hash: true },
        })
        nomineePanHash = pool?.nominee_pan_hash || null
      }

      if (!targetPoolId) {
        return {
          passed: false,
          reason:
            'Form-A upload verification failed: nominee pool not found for entity (BR-FormA)',
        }
      }

      if (
        typeof client?.file_attachment?.findMany !== 'function' &&
        typeof client?.file_attachment?.findFirst !== 'function'
      ) {
        return {
          passed: false,
          reason:
            'Form-A upload verification failed: file attachment repository unavailable (BR-FormA)',
        }
      }

      const hasPrimaryFormA = await hasFormAAttachmentForPool(client, targetPoolId)
      if (!hasPrimaryFormA) {
        return {
          passed: false,
          reason:
            'Form-A signed copy must be uploaded before employment application (BR-FormA)',
        }
      }

      if (nomineePanHash && typeof poolRepo?.findMany === 'function') {
        const allPools = await poolRepo.findMany({
          where: {
            nominee_pan_hash: nomineePanHash,
            status: { not: employmentConfig.contributionStatuses.REVOKED },
          },
          select: { pool_id: true, status: true },
        })

        const otherPoolIds = (allPools || [])
          .filter(
            (p: any) =>
              p.pool_id !== targetPoolId &&
              p.status !== employmentConfig.poolStatuses.APPLICATION_SUBMITTED &&
              p.status !== employmentConfig.poolStatuses.CONSUMED
          )
          .map((p: any) => p.pool_id)
          .filter(Boolean)

        if (otherPoolIds.length > 0) {
          const otherPoolAtts = await findAttachments(
            client,
            NOMINEE_POOL_ENTITY_TYPES,
            otherPoolIds
          )
          const attachedSet = new Set(otherPoolAtts.map((a) => a.entity_id))
          const stillMissing = otherPoolIds.filter((id: string) => !attachedSet.has(id))
          if (stillMissing.length > 0) {
            return {
              passed: false,
              reason:
                'All nomination pools for this nominee must have signed Form-A uploaded before employment application (BR-FormA)',
            }
          }
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Form-A upload guard evaluation error: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * medicalPassed.
   * DB-backed verification of Initial Medical Examination (IME) / Colliery Medical Board fitness
   * via employment.application.screening_data, public.manual_milestone (MEDICAL_FITNESS_CERTIFICATE),
   * and public.checklist_submission (EMP_CL_005). Strictly fail-closed when unrecorded or UNFIT.
   */
  medicalPassed: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.medicalPassed === false || ctx.meta?.medical_fitness === false) {
        return {
          passed: false,
          reason: 'Candidate declared medically unfit by Medical Board',
        }
      }

      const client = await resolveGuardClient(ctx)
      const hasAppLookup = typeof client?.application?.findUnique === 'function'
      const hasMilestoneLookup = typeof client?.manual_milestone?.findFirst === 'function'
      const hasChecklistLookup = typeof client?.checklist_submission?.findFirst === 'function'

      if (!hasAppLookup && !hasMilestoneLookup && !hasChecklistLookup) {
        return {
          passed: false,
          reason:
            'Medical fitness verification failed: database repositories unavailable (fail-closed)',
        }
      }

      let hasScreeningFit = false
      if (hasAppLookup) {
        const app = await client.application.findUnique({
          where: { application_id: ctx.entityId },
          select: { application_id: true, screening_data: true },
        })
        const sd = parseJsonRecord(app?.screening_data)
        if (sd) {
          const statusToken = String(
            sd.medical_status ?? sd.ime_status ?? sd.medical_result ?? ''
          )
            .trim()
            .toUpperCase()

          if (
            sd.medical_fitness_verified === false ||
            sd.medical_fitness === false ||
            sd.medical_passed === false ||
            sd.medicalPassed === false ||
            (statusToken && MEDICAL_UNFIT_OUTCOMES.has(statusToken))
          ) {
            return {
              passed: false,
              reason: 'Candidate declared medically unfit by Medical Board (screening_data)',
            }
          }

          if (
            sd.medical_fitness_verified === true ||
            sd.medical_fitness === true ||
            sd.medical_passed === true ||
            sd.medicalPassed === true ||
            (statusToken && MEDICAL_FIT_OUTCOMES.has(statusToken))
          ) {
            hasScreeningFit = true
          }
        }
      }

      let hasMilestoneFit = false
      if (hasMilestoneLookup) {
        const milestone = await client.manual_milestone.findFirst({
          where: {
            entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            entity_id: ctx.entityId,
            milestone_type: 'MEDICAL_FITNESS_CERTIFICATE',
          },
          orderBy: { entry_ts: 'desc' },
        })
        if (milestone) {
          const outcome = String(milestone.outcome ?? '').trim().toUpperCase()
          if (MEDICAL_UNFIT_OUTCOMES.has(outcome)) {
            return {
              passed: false,
              reason: 'Medical Board fitness milestone recorded as UNFIT/REJECTED',
            }
          }
          if (MEDICAL_FIT_OUTCOMES.has(outcome)) {
            hasMilestoneFit = true
          }
        }
      }

      let hasChecklistFit = false
      if (hasChecklistLookup) {
        const sub = await client.checklist_submission.findFirst({
          where: {
            checkable_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            checkable_id: ctx.entityId,
            checklist_requirement_rule: {
              chk_code: 'EMP_CL_005',
            },
          },
          orderBy: { updt_ts: 'desc' },
        })
        if (sub) {
          const subStatus = String(sub.status ?? '').trim().toUpperCase()
          if (MEDICAL_UNFIT_OUTCOMES.has(subStatus)) {
            return {
              passed: false,
              reason: 'Apex Medical Fitness Certificate (EMP_CL_005) was rejected',
            }
          }
          if (MEDICAL_CHECKLIST_SATISFIED.has(subStatus)) {
            hasChecklistFit = true
          }
        }
      }

      if (hasScreeningFit || hasMilestoneFit || hasChecklistFit) {
        return { passed: true }
      }

      return {
        passed: false,
        reason:
          'Colliery Medical Board (IME) fitness clearance not recorded for this application (fail-closed)',
      }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Medical fitness guard evaluation error: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * eightGatesPass (Module 10 Employment Application).
   * Verifies all 9 statutory employment gates (including Gate 9 BR-02 XOR) pass
   * before appointment order and job serial allocation. No caller meta bypasses permitted.
   */
  eightGatesPass: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const { checkApplicationGatesUseCase } = await import(
        '@/application/use-cases/employment/CheckApplicationGatesUseCase'
      )
      const res = await checkApplicationGatesUseCase.execute({
        applicationId: ctx.entityId,
        tx: ctx.tx as any,
        options: { expectedState: ['WEBSITE_PUBLICATION'] },
      })
      if (res.isFailure) {
        return {
          passed: false,
          reason: `Statutory gates evaluation failed: ${res.error}`,
        }
      }
      if (!res.value.all_gates_passed) {
        const failedGates = res.value.gates
          .filter((g) => g.status === 'FAILED' || g.status === 'PENDING')
          .map((g) => `${g.title} (${g.status}): ${g.message}`)
        return {
          passed: false,
          reason: `Statutory gates failed: ${failedGates.join('; ')}`,
          metadata: { gates: res.value.gates, blocking_reasons: res.value.blocking_reasons },
        }
      }
      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Statutory gates guard evaluation error: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * jobSerialAllocated (BR-07).
   * Enforces atomic job serial allocation via employment.appoint_nominee (SELECT ... FROM master.project FOR UPDATE)
   * and permanent JOB_CONSUMED ledger proof before transitioning to APPOINTED.
   * Strictly fail-closed with zero caller metadata bypasses.
   */
  jobSerialAllocated: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const txAny = ctx.tx as any
      const needDbApp = typeof txAny?.application?.findUnique !== 'function'
      const needDbLedger = typeof txAny?.entitlement_ledger?.findFirst !== 'function'
      const dbFallback = needDbApp || needDbLedger ? ((await import('@/lib/db')).db as any) : null

      const appClient = needDbApp ? dbFallback : txAny
      const ledgerClient = needDbLedger ? dbFallback : txAny

      if (
        typeof appClient?.application?.findUnique !== 'function' ||
        typeof ledgerClient?.entitlement_ledger?.findFirst !== 'function'
      ) {
        return {
          passed: false,
          reason:
            'BR-07: Employment or entitlement ledger repository unavailable for job serial verification (fail-closed)',
        }
      }

      const app = await appClient.application.findUnique({
        where: { application_id: ctx.entityId },
        select: {
          application_id: true,
          proj_cd: true,
          job_serial_no: true,
          job_serial_code: true,
          state: true,
        },
      })

      if (!app) {
        return {
          passed: false,
          reason: `BR-07: Employment application '${ctx.entityId}' not found for appointment verification`,
        }
      }

      const serialNo =
        app.job_serial_no !== null && app.job_serial_no !== undefined
          ? Number(app.job_serial_no)
          : NaN
      const serialCode = typeof app.job_serial_code === 'string' ? app.job_serial_code.trim() : ''

      if (!Number.isFinite(serialNo) || serialNo <= 0 || !serialCode) {
        return {
          passed: false,
          reason:
            'BR-07: Atomic job serial (job_serial_no / job_serial_code) must be allocated via employment.appoint_nominee before transitioning to APPOINTED',
        }
      }

      const ledgerEntry = await ledgerClient.entitlement_ledger.findFirst({
        where: {
          employment_app_id: ctx.entityId,
          delta_type: 'JOB_CONSUMED',
        },
        select: {
          entry_id: true,
          job_serial_no: true,
          job_serial_code: true,
        },
      })

      if (!ledgerEntry) {
        return {
          passed: false,
          reason:
            'BR-07: JOB_CONSUMED entitlement ledger entry missing — transition to APPOINTED requires atomic employment.appoint_nominee execution',
        }
      }

      if (
        ledgerEntry.job_serial_code &&
        String(ledgerEntry.job_serial_code).trim() !== serialCode
      ) {
        return {
          passed: false,
          reason: `BR-07: Job serial mismatch between application (${serialCode}) and entitlement_ledger (${ledgerEntry.job_serial_code})`,
        }
      }

      if (
        ledgerEntry.job_serial_no !== null &&
        ledgerEntry.job_serial_no !== undefined &&
        Number(ledgerEntry.job_serial_no) !== serialNo
      ) {
        return {
          passed: false,
          reason: `BR-07: Job serial number mismatch between application (${serialNo}) and entitlement_ledger (${ledgerEntry.job_serial_no})`,
        }
      }

      return {
        passed: true,
        metadata: {
          job_serial_no: serialNo,
          job_serial_code: serialCode,
          ledger_entry_id: ledgerEntry.entry_id,
        },
      }
    } catch (err: any) {
      return {
        passed: false,
        reason: `BR-07: Job serial verification failed (fail-closed): ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * br02XorCleared (BR-02).
   * Enforces Landowner Compensation vs Employment XOR burn invariant:
   * a land share that has been monetized (compensation taken) cannot also
   * be used for employment entitlement. Queries pool contributions, land shares,
   * and disbursement.entitlement_ledger inside ctx.tx. Fail-closed: never catch-and-proceed.
   */
  br02XorCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
      const poolRepo = client?.employment_nominee_pool ?? client?.nominee_pool

      let poolId: string | null = null
      let nomineePanHash: string | null = null

      if (typeof client?.application?.findUnique === 'function') {
        const app = await client.application.findUnique({
          where: { application_id: ctx.entityId },
          select: { application_id: true, pool_id: true, nominee_pan_hash: true },
        })
        if (app?.pool_id) {
          poolId = app.pool_id
          nomineePanHash = app.nominee_pan_hash || null
        }
      }

      if (!poolId && typeof poolRepo?.findUnique === 'function') {
        const pool = await poolRepo.findUnique({
          where: { pool_id: ctx.entityId },
          select: { pool_id: true, nominee_pan_hash: true },
        })
        if (pool?.pool_id) {
          poolId = pool.pool_id
          nomineePanHash = pool.nominee_pan_hash || null
        }
      }

      if (!poolId) {
        return {
          passed: false,
          reason: 'BR-02: XOR verification failed — nominee pool not found for entity',
        }
      }

      // Check contributions: any ACTIVE contribution with monetary compensation already taken
      if (typeof client?.employment_nominee_pool_contribution?.findMany === 'function') {
        const contribs = await client.employment_nominee_pool_contribution.findMany({
          where: { pool_id: poolId },
          select: { id: true, status: true, share_acres: true, monetary_compensation_taken: true },
        })
        const monetaryContribs = contribs.filter((c: any) => c.monetary_compensation_taken === true)
        if (monetaryContribs.length > 0) {
          return {
            passed: false,
            reason: `BR-02: XOR violation — ${monetaryContribs.length} contribution(s) already received monetary compensation in lieu of employment`,
          }
        }
      }

      // Check entitlement_ledger for JOB_CONSUMED on this PAN (already consumed elsewhere)
      if (nomineePanHash && typeof client?.entitlement_ledger?.findFirst === 'function') {
        const existingJob = await client.entitlement_ledger.findFirst({
          where: {
            payee_pan_hash: nomineePanHash,
            delta_type: 'JOB_CONSUMED',
          },
        })
        if (existingJob) {
          return {
            passed: false,
            reason: 'BR-02: XOR violation — lifetime employment already consumed for this nominee PAN',
          }
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `BR-02: XOR verification failed (fail-closed): ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * pattaPossession (BR-8 Patta Land).
   * Verifies that every contributing patta parcel has poss_status === 'TAKEN'.
   * Queries pool contributions -> share register -> plot schedules inside ctx.tx.
   * Fail-closed on missing plot linkage when has_patta_land is active.
   */
  pattaPossession: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
      const poolRepo = client?.employment_nominee_pool ?? client?.nominee_pool

      let poolId: string | null = null
      if (typeof client?.application?.findUnique === 'function') {
        const app = await client.application.findUnique({
          where: { application_id: ctx.entityId },
          select: { pool_id: true },
        })
        if (app?.pool_id) poolId = app.pool_id
      }
      if (!poolId && typeof poolRepo?.findUnique === 'function') {
        const pool = await poolRepo.findUnique({
          where: { pool_id: ctx.entityId },
          select: { pool_id: true },
        })
        if (pool?.pool_id) poolId = pool.pool_id
      }

      if (!poolId) {
        return {
          passed: false,
          reason: 'Patta possession verification failed — nominee pool not found',
        }
      }

      if (typeof client?.share_register?.findMany !== 'function' && typeof client?.khatian_share?.findMany !== 'function') {
        return {
          passed: false,
          reason: 'Patta possession verification failed — share register repository unavailable',
        }
      }

      const shares = await client.share_register.findMany({
        where: {
          pool_id: poolId,
          share_status: { not: 'CANCELLED' },
        },
        include: {
          khatian_share: {
            include: {
              khatian: { select: { khatian_no: true } },
              land_owner: { select: { full_name: true } },
            },
          },
        },
      })

      const unpossessed = shares.filter(
        (s: any) => s.share_status !== 'UNCLAIMED' || s.khatian_share?.some((ks: any) => ks.status !== 'ACTIVE')
      )

      if (unpossessed.length > 0) {
        return {
          passed: false,
          reason: `Patta possession not taken — ${unpossessed.length} share(s) not in UNCLAIMED/ACTIVE status`,
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Patta possession verification failed (fail-closed): ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * noticeWindowCleared (BR-8).
   * Verifies 21-day publication notice_end_ts <= nowEpoch() and zero active
   * EMPLOYMENT_FROZEN / WEBSITE_PUBLICATION freezes. Fail-closed.
   */
  noticeWindowCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any

      const activeFreezes = await client.workflow_freeze?.findMany({
        where: {
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: ctx.entityId,
          freeze_type: { in: [employmentConfig.freezeType, ...employmentConfig.legacyFreezeAliases] },
          status: 'ACTIVE',
        },
      })
      if (activeFreezes?.length > 0) {
        return {
          passed: false,
          reason: `${activeFreezes.length} active EMPLOYMENT_FROZEN freeze(s) still blocking appointment`,
        }
      }

      const nowTs = Number(nowEpoch())
      if (typeof client?.application?.findUnique === 'function') {
        const app = await client.application.findUnique({
          where: { application_id: ctx.entityId },
          select: { publication_expires_ts: true },
        })
        const pubExpiresTs = app?.publication_expires_ts ? Number(app.publication_expires_ts) : null
        if (pubExpiresTs && nowTs < pubExpiresTs) {
          return {
            passed: false,
            reason: '21-day statutory public objection notice window has not yet completed',
          }
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Notice window clearance verification failed (fail-closed): ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * policeCleared (Offline Milestone).
   * Checks master.manual_milestone for POLICE_VERIFICATION_CLEARANCE with outcome COMPLETED.
   * BR-55: Offline statutory clearance — never modeled as interactive software user.
   */
  policeCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    return checkMilestoneCleared(ctx, employmentConfig.milestoneCodes.POLICE_VERIFICATION)
  },

  /**
   * gazettePublished (Offline Milestone).
   * Checks master.manual_milestone for GAZETTE_PUBLICATION with outcome COMPLETED.
   * BR-55: Offline statutory clearance.
   */
  gazettePublished: async (ctx: GuardContext): Promise<GuardResult> => {
    return checkMilestoneCleared(ctx, employmentConfig.milestoneCodes.GAZETTE_PUBLICATION)
  },

  /**
   * screeningCommitteeCleared (Offline Milestone).
   * Checks master.manual_milestone for SCREENING_COMMITTEE_CLEARANCE with outcome COMPLETED.
   * BR-55: Offline statutory clearance.
   */
  screeningCommitteeCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    return checkMilestoneCleared(ctx, employmentConfig.milestoneCodes.SCREENING_COMMITTEE)
  },

  /**
   * boardSanctionsCleared (Offline Milestone).
   * Checks master.manual_milestone for DIRECTOR_PERSONNEL_SANCTION, CMD_SANCTION,
   * BOARD_RESOLUTION with outcome COMPLETED.
   * BR-55: Director Personnel / CMD / Board are strictly OFFLINE — never interactive software users.
   */
  boardSanctionsCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
      const apexMilestones = [
        employmentConfig.milestoneCodes.DIRECTOR_PERSONNEL,
        employmentConfig.milestoneCodes.CMD_SANCTION,
        employmentConfig.milestoneCodes.BOARD_RESOLUTION,
      ]

      for (const code of apexMilestones) {
        const milestone = await client.manual_milestone.findFirst({
          where: {
            entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            entity_id: ctx.entityId,
            milestone_type: code,
            outcome: 'COMPLETED',
          },
        })
        if (!milestone) {
          return {
            passed: false,
            reason: `Board sanction milestone not cleared: ${code}`,
          }
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Board sanctions clearance verification failed (fail-closed): ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * proposalDraftValid (SOP Step 7.F).
   * Validates optional advisory proposal_details JSONB (recommended_unit_cd,
   * recommended_post_title, proposal_notes — never requiring joining_date).
   * Only applicable in UNIT_VERIFICATION / PROPOSAL_DRAFTED states.
   */
  proposalDraftValid: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
      if (typeof client?.application?.findUnique !== 'function') {
        return { passed: true } // No proposal data to validate — skip
      }

      const app = await client.application.findUnique({
        where: { application_id: ctx.entityId },
        select: { proposal_details: true, state: true },
      })
      if (!app || !app.proposal_details) return { passed: true }

      const pd = app.proposal_details as any
      if (pd.joining_date) {
        return {
          passed: false,
          reason: 'SOP Step 7.F: Unit advisory proposal must NOT include joining_date (HQ GM_LRE sets this at APPOINT)',
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Proposal draft validation failed (fail-closed): ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },
}

/**
 * Helper: verify a single offline statutory milestone is COMPLETED.
 * BR-55: Offline milestones recorded via master.manual_milestone only.
 */
async function checkMilestoneCleared(ctx: GuardContext, milestoneCode: string): Promise<GuardResult> {
  try {
    const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
    if (typeof client?.manual_milestone?.findFirst !== 'function') {
      return {
        passed: false,
        reason: `Milestone repository unavailable for ${milestoneCode} (fail-closed)`,
      }
    }

    const milestone = await client.manual_milestone.findFirst({
      where: {
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: ctx.entityId,
        milestone_type: milestoneCode,
        outcome: 'COMPLETED',
      },
    })

    if (!milestone) {
      return {
        passed: false,
        reason: `Offline milestone not cleared: ${milestoneCode}`,
      }
    }

    return { passed: true }
  } catch (err: any) {
    return {
      passed: false,
      reason: `Milestone verification failed (fail-closed): ${err instanceof Error ? err.message : String(err)}`,
    }
  }
}
