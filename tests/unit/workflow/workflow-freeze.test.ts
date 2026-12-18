import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WorkflowFreezeService } from '@/core/workflow/services/WorkflowFreezeService'
import { PrismaWorkflowFreezeRepository } from '@/infrastructure/persistence/repositories/PrismaWorkflowFreezeRepository'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { WorkflowHeaderService } from '@/core/workflow/services/WorkflowHeaderService'
import { employmentFlow, EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { employmentPlugin } from '@/modules/employment/workflow'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { employmentConfig } from '@/core/config/employment.config'
import { db } from '@/lib/db'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

function createFreezeMockPrisma(initialFreezes: any[] = []) {
  const freezes = [...initialFreezes]
  const processes = new Map<string, any>()
  const actions: any[] = []
  const applications = new Map<string, any>()
  const grievances: any[] = []

  const client: any = {
    workflow_freeze: {
      findMany: vi.fn(async ({ where }: any) => {
        return freezes.filter((f) => {
          if (where?.status && f.status !== where.status) return false
          if (where?.entity_id) {
            if (typeof where.entity_id === 'string' && f.entity_id !== where.entity_id) return false
            if (Array.isArray(where.entity_id?.in) && !where.entity_id.in.includes(f.entity_id)) {
              return false
            }
          }
          return true
        })
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          freeze_id: `frz-${freezes.length + 1}`,
          ...data,
        }
        freezes.push(created)
        return { ...created }
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const idx = freezes.findIndex((f) => f.freeze_id === where.freeze_id)
        if (idx === -1) throw new Error('Freeze not found')
        freezes[idx] = { ...freezes[idx], ...data }
        return { ...freezes[idx] }
      }),
    },
    process: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const p of processes.values()) {
          if (where?.entity_id && p.entity_id !== where.entity_id) continue
          if (where?.flow_code && p.flow_code !== where.flow_code) continue
          return { ...p }
        }
        return null
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const p = processes.get(where.id)
        return p ? { ...p } : null
      }),
      create: vi.fn(async ({ data }: any) => {
        const id = data.id ?? `proc-${processes.size + 1}`
        const rec = {
          id,
          ...data,
          state_entered_at: new Date(),
          created_at: new Date(),
        }
        processes.set(id, rec)
        return { ...rec }
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = processes.get(where.id)
        if (!p) throw new Error('Process not found')
        const updated = { ...p, ...data }
        processes.set(where.id, updated)
        return { ...updated }
      }),
    },
    workflow_action: {
      create: vi.fn(async ({ data }: any) => {
        const rec = { id: `act-${actions.length + 1}`, ...data, created_at: new Date() }
        actions.push(rec)
        return rec
      }),
      findFirst: vi.fn(async () => null),
    },
    application: {
      findFirst: vi.fn(async ({ where }: any) => {
        const eid = where?.OR?.[0]?.application_id ?? where?.application_id
        return applications.get(eid) ?? null
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return applications.get(where.application_id) ?? null
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = applications.get(where.application_id) ?? { application_id: where.application_id }
        const updated = { ...existing, ...data }
        applications.set(where.application_id, updated)
        return updated
      }),
    },
    grievance: {
      findMany: vi.fn(async () => [...grievances]),
    },
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (fn: any) => fn(client)),
  }

  return { client, freezes, processes, actions, applications, grievances }
}

describe('Generic WorkflowFreezeService & Spine Freeze Enforcement', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('computes freeze status, batch lookup, and idempotent createOrGetActiveFreeze generically', async () => {
    const startTs = 1770000000
    const mock = createFreezeMockPrisma([
      {
        freeze_id: 'frz-existing',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: 'app-1',
        freeze_type: employmentConfig.freezeType,
        reason: '21-Day Statutory Website Publication Notice',
        status: 'ACTIVE',
        created_ts: BigInt(startTs),
      },
    ])

    const repo = new PrismaWorkflowFreezeRepository()
    const service = new WorkflowFreezeService(repo)

    const statusBeforeExpiry = await service.getFreezeStatus(
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      'app-1',
      {
        windowDays: 21,
        asOfTs: startTs + 5 * 86400,
        tx: mock.client,
      }
    )

    expect(statusBeforeExpiry.isFrozen).toBe(true)
    expect(statusBeforeExpiry.freezeId).toBe('frz-existing')
    expect(statusBeforeExpiry.expiresAtTs).toBe(startTs + 21 * 86400)
    expect(statusBeforeExpiry.remainingSeconds).toBe(16 * 86400)
    expect(statusBeforeExpiry.windowElapsed).toBe(false)

    const statusAfterExpiry = await service.getFreezeStatus(
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      'app-1',
      {
        windowDays: 21,
        asOfTs: startTs + 22 * 86400,
        tx: mock.client,
      }
    )
    expect(statusAfterExpiry.windowElapsed).toBe(true)
    expect(statusAfterExpiry.remainingSeconds).toBe(0)

    const batch = await service.getFreezeStatusBatch(
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      ['app-1', 'app-2'],
      { windowDays: 21, asOfTs: startTs + 86400, tx: mock.client }
    )
    expect(batch['app-1'].isFrozen).toBe(true)
    expect(batch['app-2'].isFrozen).toBe(false)
    expect(mock.client.workflow_freeze.findMany).toHaveBeenCalledTimes(3)

    // Idempotent creation reuses existing active freeze
    const reused = await service.createOrGetActiveFreeze({
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-1',
      freezeType: employmentConfig.freezeType,
      reason: '21-Day Statutory Website Publication Notice',
      createdTs: BigInt(startTs),
      tx: mock.client,
    })
    expect(reused.freeze_id).toBe('frz-existing')
    expect(mock.client.workflow_freeze.create).not.toHaveBeenCalled()
  })

  it('assertEntityUnfrozen clears expired freeze when allowWhenWindowElapsed & clearExpiredOnAllow are set and no blocker exists', async () => {
    const startTs = 1770000000
    const mock = createFreezeMockPrisma([
      {
        freeze_id: 'frz-clear',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: 'app-clear',
        freeze_type: employmentConfig.freezeType,
        reason: '21-Day Statutory Website Publication Notice',
        status: 'ACTIVE',
        created_ts: BigInt(startTs),
      },
    ])

    const service = new WorkflowFreezeService(new PrismaWorkflowFreezeRepository())

    // Blocked when blockReason is non-empty
    const blockedRes = await service.assertEntityUnfrozen(
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      'app-clear',
      {
        allowWhenWindowElapsed: true,
        windowDays: 21,
        asOfTs: startTs + 22 * 86400,
        blockReason: '1 unresolved grievance blocking appointment',
        clearExpiredOnAllow: true,
        tx: mock.client,
      }
    )
    expect(blockedRes.isFailure).toBe(true)
    expect(blockedRes.error).toContain('ENTITY_FROZEN')
    expect(blockedRes.error).toContain('unresolved grievance')
    expect(mock.client.workflow_freeze.update).not.toHaveBeenCalled()

    // Cleared when blockReason is null
    const allowedRes = await service.assertEntityUnfrozen(
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      'app-clear',
      {
        allowWhenWindowElapsed: true,
        windowDays: 21,
        asOfTs: startTs + 22 * 86400,
        blockReason: null,
        clearExpiredOnAllow: true,
        tx: mock.client,
      }
    )
    expect(allowedRes.isSuccess).toBe(true)
    expect(mock.client.workflow_freeze.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { freeze_id: 'frz-clear' },
        data: expect.objectContaining({ status: 'CLEARED' }),
      })
    )
  })

  it('WorkflowSpineEngine blocks route (RETURN/REJECT), claim, and releaseClaim while frozen, and unlocks APPOINT after 21 days', async () => {
    const startTs = 1770000000
    vi.spyOn(Date, 'now').mockReturnValue((startTs + 5 * 86400) * 1000)

    const mock = createFreezeMockPrisma([
      {
        freeze_id: 'frz-spine-1',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: 'app-spine-1',
        freeze_type: employmentConfig.freezeType,
        reason: '21-Day Statutory Website Publication Notice',
        status: 'ACTIVE',
        created_ts: BigInt(startTs),
      },
    ])

    mock.applications.set('app-spine-1', {
      application_id: 'app-spine-1',
      pool_id: 'pool-1',
      state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      publication_expires_ts: BigInt(startTs + 21 * 86400),
    })

    const procId = 'proc-emp-spine-1'
    mock.processes.set(procId, {
      id: procId,
      entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entity_id: 'app-spine-1',
      flow_code: MODULE_CODES.EMPLOYMENT_APP,
      state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      claimed_by: 302,
      state_entered_at: new Date(),
      created_at: new Date(),
    })

    mock.client.$queryRaw.mockResolvedValue([mock.processes.get(procId)])

    const freezeService = new WorkflowFreezeService(new PrismaWorkflowFreezeRepository())
    const testPlugin = {
      ...employmentPlugin,
      guards: {
        ...employmentPlugin.guards,
        eightGatesPass: vi.fn().mockResolvedValue({ passed: true }),
        medicalPassed: vi.fn().mockResolvedValue({ passed: true }),
        policeCleared: vi.fn().mockResolvedValue({ passed: true }),
        br02XorCleared: vi.fn().mockResolvedValue({ passed: true }),
      },
      onTransition: vi.fn().mockResolvedValue(undefined),
    }

    const engine = new WorkflowSpineEngine({
      prisma: mock.client,
      flows: { [MODULE_CODES.EMPLOYMENT_APP]: employmentFlow },
      plugins: [testPlugin],
      freezeService,
    })

    // 1. RETURN blocked while frozen
    const retRes = await engine.route({
      processId: procId,
      action: 'RETURN',
      toState: EMPLOYMENT_STATES.HQ_SCREENING,
      actorId: 302,
      actorRoles: ['GM_LRE'],
      justification: 'Attempting return during active 21-day publication freeze.',
    })
    expect(retRes.isFailure).toBe(true)
    expect(retRes.error).toContain('ENTITY_FROZEN')

    // 2. REJECT blocked while frozen
    const rejRes = await engine.route({
      processId: procId,
      action: 'REJECT',
      toState: EMPLOYMENT_STATES.REJECTED,
      actorId: 302,
      actorRoles: ['GM_LRE'],
      justification: 'Attempting rejection during active 21-day publication freeze.',
    })
    expect(rejRes.isFailure).toBe(true)
    expect(rejRes.error).toContain('ENTITY_FROZEN')

    // 3. claim() & releaseClaim() blocked while frozen
    const claimRes = await engine.claim(procId, 302)
    expect(claimRes.isFailure).toBe(true)
    expect(claimRes.error).toContain('ENTITY_FROZEN')

    const releaseRes = await engine.releaseClaim(procId, 302)
    expect(releaseRes.isFailure).toBe(true)
    expect(releaseRes.error).toContain('ENTITY_FROZEN')

    // 4. Advance clock past 21 days with an unresolved grievance -> APPOINT still blocked
    vi.spyOn(Date, 'now').mockReturnValue((startTs + 22 * 86400) * 1000)
    mock.grievances.push({
      id: 'grv-1',
      related_id: 'app-spine-1',
      capa_status: 'OPEN',
      resolved_at: null,
    })

    const appointBlockedRes = await engine.route({
      processId: procId,
      action: 'APPOINT',
      toState: EMPLOYMENT_STATES.APPOINTED,
      actorId: 302,
      actorRoles: ['GM_LRE'],
      justification: 'Executing appointment after 21 days with open grievance.',
    })
    expect(appointBlockedRes.isFailure).toBe(true)
    expect(appointBlockedRes.error).toContain('ENTITY_FROZEN')
    expect(appointBlockedRes.error).toContain('unresolved public objection grievance')

    // 5. Resolve grievance -> APPOINT unlocks and atomically clears expired freeze
    mock.grievances[0].capa_status = 'RESOLVED'
    mock.grievances[0].resolved_at = new Date()

    const appointOkRes = await engine.route({
      processId: procId,
      action: 'APPOINT',
      toState: EMPLOYMENT_STATES.APPOINTED,
      actorId: 302,
      actorRoles: ['GM_LRE'],
      justification: 'Executing statutory appointment after 21-day window and zero objections.',
    })
    expect(appointOkRes.isSuccess).toBe(true)
    expect(mock.freezes[0].status).toBe('CLEARED')
    expect(mock.processes.get(procId).state).toBe(EMPLOYMENT_STATES.APPOINTED)
  })

  it('WorkflowHeaderService populates freezeStatus generically via WorkflowFreezeService', async () => {
    const startTs = 1770000000
    vi.spyOn(Date, 'now').mockReturnValue((startTs + 2 * 86400) * 1000)

    vi.spyOn(db.process, 'findFirst').mockResolvedValue({
      id: 'proc-hdr-1',
      entity_id: 'app-hdr-1',
      flow_code: MODULE_CODES.EMPLOYMENT_APP,
      state: EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
      state_entered_at: new Date(),
      claimed_by: null,
    } as any)
    vi.spyOn(db.workflow_action, 'findFirst').mockResolvedValue(null)
    vi.spyOn(db.application, 'findFirst').mockResolvedValue({
      application_id: 'app-hdr-1',
      pool_id: null,
      publication_expires_ts: BigInt(startTs + 21 * 86400),
    } as any)
    vi.spyOn(db.grievance, 'findMany').mockResolvedValue([])
    vi.spyOn(db.workflow_freeze, 'findMany').mockResolvedValue([
      {
        freeze_id: 'frz-hdr-1',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: 'app-hdr-1',
        freeze_type: employmentConfig.freezeType,
        reason: '21-Day Statutory Website Publication Notice',
        status: 'ACTIVE',
        created_ts: BigInt(startTs),
      } as any,
    ])

    const headerService = new WorkflowHeaderService()
    const summary = await headerService.getHeaderSummary(
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      'app-hdr-1'
    )

    expect(summary.freezeStatus).toBeDefined()
    expect(summary.freezeStatus?.isFrozen).toBe(true)
    expect(summary.freezeStatus?.freezeId).toBe('frz-hdr-1')
    expect(summary.freezeStatus?.expiresAtTs).toBe(startTs + 21 * 86400)
    expect(summary.freezeStatus?.remainingSeconds).toBe(19 * 86400)
    expect(summary.freezeStatus?.windowElapsed).toBe(false)
  })
})
