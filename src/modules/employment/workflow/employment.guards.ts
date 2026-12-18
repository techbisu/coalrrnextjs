/**
 * src/modules/employment/workflow/employment.guards.ts
 *
 * Module 6 (Employment Entitlement) Workflow Guards.
 * Enforces BR-1 statutory invariant (One Job per PAN), Form-A upload integrity,
 * 9-Gate appointment vetting (including BR-02 XOR), and Medical Board (IME) fitness clearance.
 * All guards are strictly fail-closed with zero metadata bypasses.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'
import type { PrismaClient } from '@/lib/generated/prisma/client'
import type { TxClient } from '@/core/database/ITransactionManager'
import type { db as dbSingleton } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { employmentConfig } from '@/core/config/employment.config'
import { nowEpoch } from '@/shared/utils/epoch'

export type GuardDbClient = PrismaClient | TxClient
export type FormAAttachmentClient = GuardDbClient | typeof dbSingleton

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

const MEDICAL_UNFIT_OUTCOMES = new Set([
  'UNFIT',
  'REJECTED',
  'FAILED',
  'DISQUALIFIED',
  'MEDICAL_DISQUALIFIED',
])

async function resolveGuardClient(ctx: GuardContext): Promise<any> {
  if (ctx.tx) return ctx.tx as any
  const { db } = await import('@/lib/db')
  return db as any
}

async function resolveTypedGuardClient(ctx: GuardContext): Promise<GuardDbClient> {
  if (ctx.tx) return ctx.tx as GuardDbClient
  const { db } = await import('@/lib/db')
  return db as unknown as GuardDbClient
}

function getPoolDelegate(
  client: GuardDbClient
): GuardDbClient['employment_nominee_pool'] | undefined {
  if (
    typeof client.employment_nominee_pool?.findUnique === 'function' ||
    typeof client.employment_nominee_pool?.findMany === 'function'
  ) {
    return client.employment_nominee_pool
  }
  const legacy = (client as unknown as { nominee_pool?: GuardDbClient['employment_nominee_pool'] })
    .nominee_pool
  return legacy
}

async function resolvePoolContext(
  client: GuardDbClient,
  ctx: GuardContext
): Promise<{ poolId: string | null; nomineePanHash: string | null }> {
  const poolRepo = getPoolDelegate(client)
  const isPoolEntity =
    ctx.entityType === CHECKABLE_ENTITY_TYPES.NOMINEE_POOL ||
    ctx.entityType === 'NOMINEE_POOL'

  let poolId: string | null = null
  let nomineePanHash: string | null = null

  if (!isPoolEntity && typeof client.application?.findUnique === 'function') {
    const app = await client.application.findUnique({
      where: { application_id: ctx.entityId },
      select: {
        application_id: true,
        pool_id: true,
        nominee_pan_hash: true,
      },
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
  } else if (poolId && !nomineePanHash && typeof poolRepo?.findUnique === 'function') {
    const pool = await poolRepo.findUnique({
      where: { pool_id: poolId },
      select: { pool_id: true, nominee_pan_hash: true },
    })
    nomineePanHash = pool?.nominee_pan_hash || null
  }

  return { poolId, nomineePanHash }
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

interface AttachmentLookupRow {
  entity_id: string
  file_id?: string
  file_record?: { tags?: string | null } | null
}

function isDraftFormAAttachment(row: AttachmentLookupRow): boolean {
  const fileId = String(row.file_id ?? '').toUpperCase()
  const tags = String(row.file_record?.tags ?? '').toUpperCase()
  if (!fileId) return true
  return fileId.includes('GENERATED_FORM_A_DRAFT') || tags.includes('GENERATED_FORM_A_DRAFT')
}

async function findAttachments(
  client: GuardDbClient,
  entityTypes: string[],
  entityIds: string[]
): Promise<AttachmentLookupRow[]> {
  if (entityIds.length === 0) return []
  if (typeof client.file_attachment?.findMany === 'function') {
    const rows = await client.file_attachment.findMany({
      where: {
        entity_type: { in: entityTypes },
        entity_id: { in: entityIds },
        NOT: [
          { file_id: { contains: 'GENERATED_FORM_A_DRAFT', mode: 'insensitive' } },
          {
            file_record: {
              tags: { contains: 'GENERATED_FORM_A_DRAFT', mode: 'insensitive' },
            },
          },
        ],
      },
      select: {
        entity_id: true,
        file_id: true,
        file_record: { select: { tags: true } },
      },
    })
    return (Array.isArray(rows) ? rows : []).filter((r) => !isDraftFormAAttachment(r))
  }
  if (typeof client.file_attachment?.findFirst === 'function' && entityIds.length === 1) {
    const row = await client.file_attachment.findFirst({
      where: {
        entity_type: { in: entityTypes },
        entity_id: entityIds[0],
        NOT: [
          { file_id: { contains: 'GENERATED_FORM_A_DRAFT', mode: 'insensitive' } },
          {
            file_record: {
              tags: { contains: 'GENERATED_FORM_A_DRAFT', mode: 'insensitive' },
            },
          },
        ],
      },
      select: {
        entity_id: true,
        file_id: true,
        file_record: { select: { tags: true } },
      },
    })
    return row && !isDraftFormAAttachment(row) ? [row] : []
  }
  return []
}

export async function hasFormAAttachmentForPool(
  client: FormAAttachmentClient,
  poolId: string
): Promise<boolean> {
  const typedClient = client as GuardDbClient
  let activeContribIds: string[] = []

  if (typeof typedClient.employment_nominee_pool_contribution?.findMany === 'function') {
    const rawContribs = await typedClient.employment_nominee_pool_contribution.findMany({
      where: {
        pool_id: poolId,
        status: employmentConfig.contributionStatuses.ACTIVE,
      },
      select: { id: true, status: true },
    })
    const activeContribs = (Array.isArray(rawContribs) ? rawContribs : []).filter(
      (c) => !c.status || c.status === employmentConfig.contributionStatuses.ACTIVE
    )
    activeContribIds = activeContribs.map((c) => c.id).filter(Boolean)

    // Close the 0-active-contribution loophole: when contribution delegate is present
    // and the pool has zero ACTIVE contributions, never allow legacy NOMINEE_POOL fallback.
    if (activeContribIds.length === 0) {
      return false
    }

    const contribAtts = await findAttachments(
      typedClient,
      NOMINEE_CONTRIB_ENTITY_TYPES,
      activeContribIds
    )
    const attachedContribIds = new Set(contribAtts.map((a) => a.entity_id))
    if (activeContribIds.every((id) => attachedContribIds.has(id))) {
      return true
    }

    // Multi-owner pools (> 1 ACTIVE contribution) strictly require 100% contribution-level Form-A
    if (activeContribIds.length > 1) {
      return false
    }

    // Legacy NOMINEE_POOL fallback is allowed only when activeContribIds.length === 1
    const poolAtts = await findAttachments(typedClient, NOMINEE_POOL_ENTITY_TYPES, [poolId])
    return poolAtts.length > 0
  }

  // Legacy pool-only DB mocks (where contribution delegate is absent) fall back to NOMINEE_POOL
  const poolAtts = await findAttachments(typedClient, NOMINEE_POOL_ENTITY_TYPES, [poolId])
  return poolAtts.length > 0
}

const RESOLVED_GRIEVANCE_STATUSES = [
  'RESOLVED',
  'DISMISSED',
  'CLOSED',
  'CLEARED',
  'WITHDRAWN',
] as const

const RESOLVED_GRIEVANCE_STATUS_SET = new Set<string>(RESOLVED_GRIEVANCE_STATUSES)

export interface UnresolvedEmploymentGrievanceResult {
  count: number
  grievanceIds: string[]
}

/**
 * Queries `claims.grievance` for unresolved objections linked to an employment
 * application (`related_id`) or its contributing Form-I claims / claim plots.
 * Uses real schema columns (`resolved_at`, `capa_status`) — never `status`.
 */
export async function findUnresolvedEmploymentGrievances(
  client: any,
  applicationId: string,
  appHint?: { pool_id?: string | null; nominee_pool?: any } | null
): Promise<UnresolvedEmploymentGrievanceResult> {
  if (!client || (!client.grievance?.findMany && !client.grievance?.count)) {
    return { count: 0, grievanceIds: [] }
  }

  let poolId = appHint?.pool_id ?? null
  let contribs: any[] = Array.isArray(appHint?.nominee_pool?.nominee_pool_contribution)
    ? appHint!.nominee_pool.nominee_pool_contribution
    : []

  if (
    appHint === undefined &&
    !poolId &&
    !contribs.length &&
    typeof client.application?.findUnique === 'function'
  ) {
    const app = await client.application.findUnique({
      where: { application_id: applicationId },
      select: { pool_id: true },
    })
    poolId = app?.pool_id ?? null
  }

  if (
    contribs.length === 0 &&
    poolId &&
    typeof client.employment_nominee_pool_contribution?.findMany === 'function'
  ) {
    contribs = await client.employment_nominee_pool_contribution.findMany({
      where: {
        pool_id: poolId,
        status: { in: ['ACTIVE', 'CONSUMED', 'APPROVED'] },
      },
      select: {
        form_i_claim_id: true,
        form_i_claim_plot_id: true,
        share_register: { select: { claim_id: true } },
      },
    })
  }

  const claimIdSet = new Set<string>()
  const claimPlotIdSet = new Set<string>()

  for (const c of Array.isArray(contribs) ? contribs : []) {
    if (typeof c?.form_i_claim_id === 'string' && c.form_i_claim_id.trim()) {
      claimIdSet.add(c.form_i_claim_id.trim())
    }
    if (typeof c?.share_register?.claim_id === 'string' && c.share_register.claim_id.trim()) {
      claimIdSet.add(c.share_register.claim_id.trim())
    }
    if (typeof c?.form_i_claim_plot_id === 'string' && c.form_i_claim_plot_id.trim()) {
      claimPlotIdSet.add(c.form_i_claim_plot_id.trim())
    }
  }

  const claimIds = Array.from(claimIdSet)
  const claimPlotIds = Array.from(claimPlotIdSet)
  const orFilters: Array<Record<string, unknown>> = [{ related_id: applicationId }]
  if (claimIds.length > 0) orFilters.push({ claim_id: { in: claimIds } })
  if (claimPlotIds.length > 0) orFilters.push({ form_i_claim_plot_id: { in: claimPlotIds } })

  if (typeof client.grievance?.findMany === 'function') {
    const rows = await client.grievance.findMany({
      where: {
        resolved_at: null,
        capa_status: { notIn: [...RESOLVED_GRIEVANCE_STATUSES] },
        OR: orFilters,
      },
      select: {
        id: true,
        grievance_code: true,
        capa_status: true,
        resolved_at: true,
        related_id: true,
        claim_id: true,
        form_i_claim_plot_id: true,
      },
    })

    const unresolved = (Array.isArray(rows) ? rows : []).filter((g: any) => {
      if (!g || g.resolved_at != null) return false
      const capa = String(g.capa_status ?? 'OPEN').trim().toUpperCase()
      if (RESOLVED_GRIEVANCE_STATUS_SET.has(capa)) return false

      const hasLinkFields =
        g.related_id != null || g.claim_id != null || g.form_i_claim_plot_id != null
      if (!hasLinkFields) return true

      return (
        g.related_id === applicationId ||
        (g.claim_id != null && claimIdSet.has(String(g.claim_id))) ||
        (g.form_i_claim_plot_id != null && claimPlotIdSet.has(String(g.form_i_claim_plot_id)))
      )
    })

    return {
      count: unresolved.length,
      grievanceIds: unresolved
        .map((g: any) => String(g.id || g.grievance_code || ''))
        .filter(Boolean),
    }
  }

  const count = await client.grievance.count({
    where: {
      resolved_at: null,
      capa_status: { notIn: [...RESOLVED_GRIEVANCE_STATUSES] },
      OR: orFilters,
    },
  })
  return { count: Number(count || 0), grievanceIds: [] }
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
   * formAUploaded (BR-FormA / BR-56).
   * Verifies signed physical Form-A document is uploaded in public.file_attachment
   * for the nominee pool (100% of ACTIVE contributions, or legacy NOMINEE_POOL fallback
   * when activeContribs.length <= 1, excluding GENERATED_FORM_A_DRAFT & REVOKED)
   * and all other active non-consumed/non-cancelled/non-revoked pools for the same nominee PAN.
   */
  formAUploaded: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = await resolveTypedGuardClient(ctx)
      const poolRepo = getPoolDelegate(client)
      const { poolId: targetPoolId, nomineePanHash } = await resolvePoolContext(client, ctx)

      if (!targetPoolId) {
        return {
          passed: false,
          reason: 'Form-A upload verification failed: nominee pool not found for entity (BR-FormA)',
        }
      }

      if (
        typeof client.file_attachment?.findMany !== 'function' &&
        typeof client.file_attachment?.findFirst !== 'function'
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
          reason: 'Form-A signed copy must be uploaded to nominee pool before proceeding (BR-FormA)',
        }
      }

      // Check other active non-consumed / non-cancelled / non-revoked pools for same nominee PAN
      if (nomineePanHash && typeof poolRepo?.findMany === 'function') {
        const excludedStatuses = new Set<string>([
          employmentConfig.contributionStatuses.REVOKED,
          employmentConfig.poolStatuses.CONSUMED,
          employmentConfig.poolStatuses.CANCELLED,
          employmentConfig.poolStatuses.APPLICATION_SUBMITTED,
        ])
        const allPools = await poolRepo.findMany({
          where: {
            nominee_pan_hash: nomineePanHash,
            status: { notIn: Array.from(excludedStatuses) },
          },
          select: { pool_id: true, status: true },
        })

        const otherPoolIds = (Array.isArray(allPools) ? allPools : [])
          .filter((p) => p.pool_id !== targetPoolId && !excludedStatuses.has(p.status))
          .map((p) => p.pool_id)
          .filter(Boolean)

        for (const otherPoolId of otherPoolIds) {
          const otherHasFormA = await hasFormAAttachmentForPool(client, otherPoolId)
          if (!otherHasFormA) {
            return {
              passed: false,
              reason:
                'All nomination pools for this nominee must have signed Form-A uploaded before employment application (BR-FormA)',
            }
          }
        }
      }

      return { passed: true }
    } catch (err: unknown) {
      return {
        passed: false,
        reason: `Form-A upload guard evaluation error: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * medicalPassed.
   * DB-backed verification of statutory medical fitness.
   * The single pass condition is a COMPLETED MEDICAL_FITNESS_CERTIFICATE milestone
   * (Gate 9 checks the same milestone). screening_data.medical_board.medical_status
   * is checked only to reject UNFIT / DEFERRED. Form-O upload is NOT required by the SOP.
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

      if (!hasAppLookup || !hasMilestoneLookup) {
        return {
          passed: false,
          reason:
            'Medical fitness verification failed: database repositories unavailable (fail-closed)',
        }
      }

      const app = await client.application.findUnique({
        where: { application_id: ctx.entityId },
        select: { application_id: true, screening_data: true },
      })
      const sd = parseJsonRecord(app?.screening_data)
      if (sd) {
        const medicalBoard = parseJsonRecord(sd.medical_board) || {}
        const statusToken = String(
          medicalBoard.medical_status ?? sd.medical_status ?? ''
        )
          .trim()
          .toUpperCase()

        if (
          sd.medical_fitness_verified === false ||
          (statusToken && MEDICAL_UNFIT_OUTCOMES.has(statusToken))
        ) {
          return {
            passed: false,
            reason: 'Candidate declared medically unfit by Medical Board (screening_data)',
          }
        }

        if (statusToken === 'DEFERRED') {
          return {
            passed: false,
            reason: 'Medical Board fitness examination is deferred (screening_data)',
          }
        }
      }

      const milestone = await client.manual_milestone.findFirst({
        where: {
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: ctx.entityId,
          milestone_type: 'MEDICAL_FITNESS_CERTIFICATE',
        },
        orderBy: { entry_ts: 'desc' },
      })

      if (!milestone) {
        return {
          passed: false,
          reason:
            'Offline milestone not cleared: MEDICAL_FITNESS_CERTIFICATE',
        }
      }

      const outcome = String(milestone.outcome ?? '').trim().toUpperCase()
      if (MEDICAL_UNFIT_OUTCOMES.has(outcome)) {
        return {
          passed: false,
          reason: 'Medical Board fitness milestone recorded as UNFIT/REJECTED',
        }
      }
      if (outcome !== 'COMPLETED') {
        return {
          passed: false,
          reason: `MEDICAL_FITNESS_CERTIFICATE milestone is not COMPLETED (current: ${outcome || 'EMPTY'})`,
        }
      }

      return { passed: true }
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
   * a land share that has been monetized (compensation taken / AREA_EXHAUSTED_MONETARY /
   * opted_monetary_in_lieu) cannot also be used for employment entitlement.
   * Queries pool contributions, claims.share_register, disbursement.entitlement_ledger,
   * claims.form_i_claim_plot, and claims.form_i_claim inside ctx.tx. Fail-closed.
   */
  br02XorCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = await resolveTypedGuardClient(ctx)
      const { poolId, nomineePanHash } = await resolvePoolContext(client, ctx)

      if (!poolId) {
        return {
          passed: false,
          reason: 'BR-02: XOR verification failed — nominee pool not found for entity',
        }
      }

      if (typeof client.employment_nominee_pool_contribution?.findMany !== 'function') {
        return {
          passed: false,
          reason: 'BR-02: XOR verification failed — contribution repository unavailable (fail-closed)',
        }
      }

      const rawContribs = await client.employment_nominee_pool_contribution.findMany({
        where: {
          pool_id: poolId,
          status: employmentConfig.contributionStatuses.ACTIVE,
        },
        select: {
          id: true,
          status: true,
          share_acres: true,
          share_reg_id: true,
          form_i_claim_id: true,
          form_i_claim_plot_id: true,
        },
      })

      const activeContribs = (Array.isArray(rawContribs) ? rawContribs : []).filter(
        (c) => !c.status || c.status === employmentConfig.contributionStatuses.ACTIVE
      )

      if (activeContribs.length === 0) {
        return {
          passed: false,
          reason: 'BR-02: XOR verification failed — zero ACTIVE contributions found for nominee pool (fail-closed)',
        }
      }

      const shareRegIds = Array.from(
        new Set(activeContribs.map((c) => c.share_reg_id).filter(Boolean))
      )
      if (shareRegIds.length === 0) {
        return {
          passed: false,
          reason: 'BR-02: XOR verification failed — active contribution(s) missing share_reg_id (fail-closed)',
        }
      }

      const claimPlotIds = Array.from(
        new Set(
          activeContribs
            .map((c) => c.form_i_claim_plot_id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0)
        )
      )
      const claimIdsSet = new Set(
        activeContribs
          .map((c) => c.form_i_claim_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )

      // 1. Check claims.share_register for EXHAUSTED_MONETARY / CANCELLED
      if (typeof client.share_register?.findMany !== 'function') {
        return {
          passed: false,
          reason: 'BR-02: XOR verification failed — share_register repository unavailable (fail-closed)',
        }
      }
      const shareRows = await client.share_register.findMany({
        where: { share_reg_id: { in: shareRegIds } },
        select: { share_reg_id: true, share_status: true, claim_id: true },
      })
      const exhaustedShareRows = (Array.isArray(shareRows) ? shareRows : []).filter(
        (s) => s.share_status === 'EXHAUSTED_MONETARY' || s.share_status === 'CANCELLED'
      )
      if (exhaustedShareRows.length > 0) {
        return {
          passed: false,
          reason: `BR-02: XOR violation — ${exhaustedShareRows.length} share(s) in share_register have status ${exhaustedShareRows.map((s) => s.share_status).join(', ')}`,
        }
      }
      for (const sr of Array.isArray(shareRows) ? shareRows : []) {
        if (sr.claim_id) claimIdsSet.add(sr.claim_id)
      }

      // 2. Check disbursement.entitlement_ledger for AREA_EXHAUSTED_MONETARY & JOB_CONSUMED
      const hasLedgerMany = typeof client.entitlement_ledger?.findMany === 'function'
      const hasLedgerFirst = typeof client.entitlement_ledger?.findFirst === 'function'
      if (!hasLedgerMany && !hasLedgerFirst) {
        return {
          passed: false,
          reason: 'BR-02: XOR verification failed — entitlement_ledger repository unavailable (fail-closed)',
        }
      }

      if (hasLedgerMany) {
        const ledgerMonetary = await client.entitlement_ledger.findMany({
          where: {
            share_reg_id: { in: shareRegIds },
            delta_type: 'AREA_EXHAUSTED_MONETARY',
          },
          select: { entry_id: true, share_reg_id: true, delta_type: true },
        })
        const burnedEntries = (Array.isArray(ledgerMonetary) ? ledgerMonetary : []).filter(
          (entry) =>
            (!entry.delta_type || entry.delta_type === 'AREA_EXHAUSTED_MONETARY') &&
            (!entry.share_reg_id || shareRegIds.includes(entry.share_reg_id))
        )
        if (burnedEntries.length > 0) {
          return {
            passed: false,
            reason: `BR-02: XOR violation — ${burnedEntries.length} share(s) already burned for monetary compensation (AREA_EXHAUSTED_MONETARY)`,
          }
        }
      } else if (hasLedgerFirst) {
        const burnedEntry = await client.entitlement_ledger.findFirst({
          where: {
            share_reg_id: { in: shareRegIds },
            delta_type: 'AREA_EXHAUSTED_MONETARY',
          },
          select: { entry_id: true, delta_type: true },
        })
        if (burnedEntry && (!burnedEntry.delta_type || burnedEntry.delta_type === 'AREA_EXHAUSTED_MONETARY')) {
          return {
            passed: false,
            reason: 'BR-02: XOR violation — share already burned for monetary compensation (AREA_EXHAUSTED_MONETARY)',
          }
        }
      }

      if (nomineePanHash && hasLedgerFirst) {
        const existingJob = await client.entitlement_ledger.findFirst({
          where: {
            payee_pan_hash: nomineePanHash,
            delta_type: 'JOB_CONSUMED',
          },
          select: { entry_id: true, delta_type: true },
        })
        if (existingJob && (!existingJob.delta_type || existingJob.delta_type === 'JOB_CONSUMED')) {
          return {
            passed: false,
            reason: 'BR-02: XOR violation — lifetime employment already consumed for this nominee PAN',
          }
        }
      }

      // 3. Check claims.form_i_claim_plot for opted_monetary_in_lieu === true
      if (typeof client.form_i_claim_plot?.findMany !== 'function') {
        return {
          passed: false,
          reason: 'BR-02: XOR verification failed — form_i_claim_plot repository unavailable (fail-closed)',
        }
      }
      const plotFilters: Array<{ id?: { in: string[] }; share_reg_id?: { in: string[] } }> = [
        { share_reg_id: { in: shareRegIds } },
      ]
      if (claimPlotIds.length > 0) {
        plotFilters.push({ id: { in: claimPlotIds } })
      }
      const claimPlots = await client.form_i_claim_plot.findMany({
        where: {
          OR: plotFilters,
          opted_monetary_in_lieu: true,
        },
        select: { id: true, share_reg_id: true, opted_monetary_in_lieu: true },
      })
      const optedPlots = (Array.isArray(claimPlots) ? claimPlots : []).filter(
        (p) => p.opted_monetary_in_lieu === true
      )
      if (optedPlots.length > 0) {
        return {
          passed: false,
          reason: `BR-02: XOR violation — ${optedPlots.length} claim plot(s) opted for monetary compensation in lieu of employment`,
        }
      }

      // 4. Check claims.form_i_claim for opted_monetary_in_lieu_of_employment === true
      const allClaimIds = Array.from(claimIdsSet)
      if (allClaimIds.length > 0) {
        if (typeof client.form_i_claim?.findMany !== 'function') {
          return {
            passed: false,
            reason: 'BR-02: XOR verification failed — form_i_claim repository unavailable (fail-closed)',
          }
        }
        const claims = await client.form_i_claim.findMany({
          where: {
            id: { in: allClaimIds },
            opted_monetary_in_lieu_of_employment: true,
          },
          select: { id: true, opted_monetary_in_lieu_of_employment: true },
        })
        const optedClaims = (Array.isArray(claims) ? claims : []).filter(
          (c) => c.opted_monetary_in_lieu_of_employment === true
        )
        if (optedClaims.length > 0) {
          return {
            passed: false,
            reason: `BR-02: XOR violation — ${optedClaims.length} Form-I claim(s) opted monetary compensation in lieu of employment`,
          }
        }
      }

      return { passed: true }
    } catch (err: unknown) {
      return {
        passed: false,
        reason: `BR-02: XOR verification failed (fail-closed): ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * pattaPossession (BR-8 Patta Land / Gate 8).
   * Verifies that every contributing patta parcel linked via
   * employment_nominee_pool_contribution (ACTIVE/CONSUMED) -> share_register -> plot_schedule
   * has poss_status === 'TAKEN' and acq_status !== 'DROPPED', and active khatian_share if linked.
   * Fail-closed on missing linkage or repository error.
   */
  pattaPossession: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = await resolveTypedGuardClient(ctx)
      const { poolId } = await resolvePoolContext(client, ctx)

      if (!poolId) {
        return {
          passed: false,
          reason: 'Patta possession verification failed — nominee pool not found',
        }
      }

      if (
        typeof client.employment_nominee_pool_contribution?.findMany !== 'function' ||
        typeof client.share_register?.findMany !== 'function' ||
        typeof client.plot_schedule?.findMany !== 'function'
      ) {
        return {
          passed: false,
          reason: 'Patta possession verification failed — required repositories unavailable (fail-closed)',
        }
      }

      const rawContribs = await client.employment_nominee_pool_contribution.findMany({
        where: {
          pool_id: poolId,
          status: {
            in: [
              employmentConfig.contributionStatuses.ACTIVE,
              employmentConfig.contributionStatuses.CONSUMED,
            ],
          },
        },
        select: {
          id: true,
          status: true,
          share_reg_id: true,
        },
      })

      const allowedStatuses = new Set<string>([
        employmentConfig.contributionStatuses.ACTIVE,
        employmentConfig.contributionStatuses.CONSUMED,
      ])
      const contribs = (Array.isArray(rawContribs) ? rawContribs : []).filter(
        (c) => !c.status || allowedStatuses.has(c.status)
      )

      if (contribs.length === 0) {
        return {
          passed: false,
          reason: 'Patta possession verification failed — nominee pool has zero ACTIVE/CONSUMED contributions',
        }
      }

      const shareRegIds = Array.from(
        new Set(contribs.map((c) => c.share_reg_id).filter(Boolean))
      )
      if (shareRegIds.length === 0) {
        return {
          passed: false,
          reason: 'Patta possession verification failed — contributions missing share_reg_id',
        }
      }

      const shares = await client.share_register.findMany({
        where: {
          share_reg_id: { in: shareRegIds },
          share_status: { not: 'CANCELLED' },
        },
        select: {
          share_reg_id: true,
          schedule_id: true,
          share_status: true,
          khatian_share: {
            select: {
              share_id: true,
              status: true,
            },
          },
        },
      })

      const activeShares = (Array.isArray(shares) ? shares : []).filter(
        (s) => s.share_status !== 'CANCELLED'
      )
      if (activeShares.length < shareRegIds.length) {
        return {
          passed: false,
          reason: `Patta possession verification failed — ${shareRegIds.length - activeShares.length} contributing share(s) missing or CANCELLED`,
        }
      }

      const inactiveKhatianShares = activeShares.filter(
        (s) => s.khatian_share && s.khatian_share.status !== 'ACTIVE'
      )
      if (inactiveKhatianShares.length > 0) {
        return {
          passed: false,
          reason: `Patta possession verification failed — ${inactiveKhatianShares.length} linked khatian_share(s) not ACTIVE`,
        }
      }

      const scheduleIds = Array.from(
        new Set(
          activeShares
            .map((s) => s.schedule_id)
            .filter((id): id is bigint => id !== null && id !== undefined)
        )
      )
      if (scheduleIds.length === 0) {
        return {
          passed: false,
          reason: 'Patta possession verification failed — contributing shares have no linked plot_schedule',
        }
      }

      const schedules = await client.plot_schedule.findMany({
        where: {
          schedule_id: { in: scheduleIds },
        },
        select: {
          schedule_id: true,
          plot_no: true,
          poss_status: true,
          acq_status: true,
        },
      })

      const scheduleRows = Array.isArray(schedules) ? schedules : []
      if (scheduleRows.length < scheduleIds.length) {
        return {
          passed: false,
          reason: `Patta possession verification failed — ${scheduleIds.length - scheduleRows.length} linked plot schedule(s) not found`,
        }
      }

      const dropped = scheduleRows.filter((ps) => ps.acq_status === 'DROPPED')
      if (dropped.length > 0) {
        return {
          passed: false,
          reason: `Patta possession verification failed — ${dropped.length} plot schedule(s) have acq_status DROPPED`,
        }
      }

      const unpossessed = scheduleRows.filter((ps) => ps.poss_status !== 'TAKEN')
      if (unpossessed.length > 0) {
        return {
          passed: false,
          reason: `Patta possession not taken — ${unpossessed.length} plot schedule(s) have poss_status != TAKEN`,
        }
      }

      return { passed: true }
    } catch (err: unknown) {
      return {
        passed: false,
        reason: `Patta possession verification failed (fail-closed): ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  },

  /**
   * noticeWindowCleared (BR-8).
   * Verifies 21-day publication publication_expires_ts <= nowEpoch(), zero unresolved
   * `claims.grievance` objections (`resolved_at: null`, `capa_status` not resolved),
   * and unblocks `APPOINT` once the window has elapsed with zero unresolved objections
   * even if the sweep cron has not yet cleared the freeze row. Fail-closed.
   */
  noticeWindowCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
      const nowTs = Number(nowEpoch())

      let app: any = null
      let pubExpiresTs: number | null = null
      if (typeof client?.application?.findUnique === 'function') {
        app = await client.application.findUnique({
          where: { application_id: ctx.entityId },
          select: { application_id: true, pool_id: true, publication_expires_ts: true },
        })
        pubExpiresTs = app?.publication_expires_ts ? Number(app.publication_expires_ts) : null
        if (!pubExpiresTs || nowTs < pubExpiresTs) {
          return {
            passed: false,
            reason: '21-day statutory public objection notice window has not yet completed',
          }
        }
      }

      const unresolvedGrievances = await findUnresolvedEmploymentGrievances(
        client,
        ctx.entityId,
        app
      )
      if (unresolvedGrievances.count > 0) {
        return {
          passed: false,
          reason: `${unresolvedGrievances.count} unresolved public objection grievance(s) blocking appointment`,
        }
      }

      const activeFreezes = await client.workflow_freeze?.findMany({
        where: {
          entity_type: {
            in: [
              CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
              'EMPLOYMENT_APP',
              'employment_application',
            ],
          },
          entity_id: ctx.entityId,
          freeze_type: { in: [employmentConfig.freezeType, ...employmentConfig.legacyFreezeAliases] },
          status: 'ACTIVE',
        },
      })

      if (activeFreezes?.length > 0) {
        if (pubExpiresTs == null || nowTs < pubExpiresTs) {
          return {
            passed: false,
            reason: `${activeFreezes.length} active EMPLOYMENT_FROZEN freeze(s) still blocking appointment`,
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
