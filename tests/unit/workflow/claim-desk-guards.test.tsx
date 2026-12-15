/**
 * @vitest-environment jsdom
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { canActorClaimState } from '@/core/workflow/spine/claim-eligibility'
import { employmentFlow, EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { employmentPlugin } from '@/modules/employment/workflow'
import { ClaimProcessUseCase } from '@/application/use-cases/workflow/spine/ClaimProcessUseCase'
import { ROLE_NAMES, TIER_PERMISSION_CODES, WILDCARD_PERMISSION } from '@/core/config/rbac.config'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import * as authorizeModule from '@/core/authorization/middleware/authorize'
import * as ClaimRoute from '@/app/api/workflow/spine/claim/route'
import * as workflowDi from '@/infrastructure/di/modules/workflow.di'
import { WorkflowHeaderService } from '@/core/workflow/services/WorkflowHeaderService'
import { GenericWorkflowActionCenter } from '@/shared/components/coalrr/workflow/GenericWorkflowActionCenter'
import { db } from '@/lib/db'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (_key: string, variablesOrFallback?: any, fallbackStr?: string) =>
    typeof fallbackStr === 'string'
      ? fallbackStr
      : typeof variablesOrFallback === 'string'
        ? variablesOrFallback
        : variablesOrFallback?.defaultValue || _key,
}))

vi.mock('@/core/authorization/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: {
      id: '301',
      name: 'HQ Land Officer',
      roles: [ROLE_NAMES.LAND_OFFICER_LRE],
      permissions: [
        TIER_PERMISSION_CODES.UNIT_OFFICE,
        TIER_PERMISSION_CODES.AREA_OFFICE,
        TIER_PERMISSION_CODES.HQ_OFFICE,
      ],
    },
  }),
}))

vi.mock('@/core/authorization/hooks/useRole', () => ({
  useRole: () => ({
    hasRole: () => false,
    hasAnyRole: () => false,
    hasAllRoles: () => false,
  }),
}))

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    application: {
      findFirst: vi.fn(),
    },
    acq_proposal: {
      findMany: vi.fn(),
    },
    project_mine: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
    workflow_action: {
      findFirst: vi.fn(),
    },
  },
}))

function createMockProcessPrisma(initialProc: Record<string, any>) {
  const store = new Map<string, any>([[initialProc.id, { ...initialProc }]])
  const client: any = {
    process: {
      findUnique: vi.fn(async ({ where }: any) => {
        const p = store.get(where.id)
        return p ? { ...p } : null
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const p = store.get(where.id)
        if (!p) return { count: 0 }
        const matchesOr = Array.isArray(where.OR)
          ? where.OR.some((cond: any) =>
              cond.claimed_by === null ? p.claimed_by === null : p.claimed_by === cond.claimed_by
            )
          : true
        if (!matchesOr) return { count: 0 }
        store.set(where.id, { ...p, ...data })
        return { count: 1 }
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = store.get(where.id)
        if (!p) throw new Error('Not found')
        const updated = { ...p, ...data }
        store.set(where.id, updated)
        return { ...updated }
      }),
    },
    application: {
      findFirst: vi.fn(async ({ where }: any) => {
        const eid = where?.OR?.[0]?.application_id
        if (eid !== initialProc.entity_id) return null
        return {
          application_id: eid,
          proj_cd: 'PROJ-A1',
          pool_id: 'pool-1',
          appointment_data: null,
          nominee_pool: {
            proj_cd: 'PROJ-A1',
            nominee_pool_contribution: [
              { share_register: { proposal_id: 'prop-a1', schedule_id: BigInt(1) } },
            ],
          },
        }
      }),
    },
    acq_proposal: {
      findMany: vi.fn(async () => [
        { area_cd: 'A1', mine_cd: 'M1', cross_colliery_cds: [] },
      ]),
    },
  }
  return { client, store }
}

describe('Workflow Desk & Scope Claim Guards', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('canActorClaimState blocks cross-tier claims and non-delegated HQ desks while permitting same-tier delegation', () => {
    // PROPOSAL_DRAFTED: assignedRole = COLLIERY_MANAGER (UNIT), FORWARD includes TIER_PERMISSION_CODES.UNIT_OFFICE
    expect(
      canActorClaimState(
        employmentFlow,
        EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
        [ROLE_NAMES.COLLIERY_MANAGER],
        [TIER_PERMISSION_CODES.UNIT_OFFICE]
      )
    ).toBe(true)

    expect(
      canActorClaimState(
        employmentFlow,
        EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
        [ROLE_NAMES.UNIT_SURVEYOR],
        [TIER_PERMISSION_CODES.UNIT_OFFICE]
      )
    ).toBe(true)

    // Transitive TIER_CLOSURE gives HQ/AREA tier.unit_office, but cross-tier claim MUST be blocked
    expect(
      canActorClaimState(
        employmentFlow,
        EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
        [ROLE_NAMES.LAND_OFFICER_LRE],
        [
          TIER_PERMISSION_CODES.UNIT_OFFICE,
          TIER_PERMISSION_CODES.AREA_OFFICE,
          TIER_PERMISSION_CODES.HQ_OFFICE,
        ]
      )
    ).toBe(false)

    expect(
      canActorClaimState(
        employmentFlow,
        EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
        [ROLE_NAMES.AREA_LAND_OFFICER],
        [TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE]
      )
    ).toBe(false)

    // WEBSITE_PUBLICATION: assignedRole = GM_LRE, APPOINT only lists [ROLE_NAMES.GM_LRE] without HQ_OFFICE
    expect(
      canActorClaimState(
        employmentFlow,
        EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        [ROLE_NAMES.LAND_OFFICER_LRE],
        [
          TIER_PERMISSION_CODES.UNIT_OFFICE,
          TIER_PERMISSION_CODES.AREA_OFFICE,
          TIER_PERMISSION_CODES.HQ_OFFICE,
        ]
      )
    ).toBe(false)

    expect(
      canActorClaimState(
        employmentFlow,
        EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
        [ROLE_NAMES.GM_LRE],
        [TIER_PERMISSION_CODES.HQ_OFFICE]
      )
    ).toBe(true)

    // CITIZEN-assigned stage blocks staff unless privileged
    expect(
      canActorClaimState(
        employmentFlow,
        EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
        [ROLE_NAMES.COLLIERY_MANAGER],
        [TIER_PERMISSION_CODES.UNIT_OFFICE]
      )
    ).toBe(false)

    expect(
      canActorClaimState(
        employmentFlow,
        EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
        [ROLE_NAMES.CITIZEN],
        []
      )
    ).toBe(true)
  })

  it('rejects HQ LAND_OFFICER_LRE claiming PROPOSAL_DRAFTED with UNAUTHORIZED_ROLE and HTTP 403 via route', async () => {
    const { client } = createMockProcessPrisma({
      id: 'proc-emp-unit-1',
      entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entity_id: 'app-emp-1',
      flow_code: MODULE_CODES.EMPLOYMENT_APP,
      state: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
      claimed_by: null,
      pending_review: null,
      state_entered_at: new Date(),
      created_at: new Date(),
    })

    const engine = new WorkflowSpineEngine({
      prisma: client,
      plugins: [employmentPlugin],
    })
    const useCase = new ClaimProcessUseCase(engine)

    const executeSpy = vi
      .spyOn(workflowDi.claimProcessUseCase, 'execute')
      .mockImplementation((req) => useCase.execute(req))

    vi.spyOn(authorizeModule, 'authorizeApi').mockResolvedValueOnce({
      success: true,
      user: {
        id: '301',
        name: 'HQ Land Officer',
        email: 'hq.lre@coalrr.gov.in',
        roles: [ROLE_NAMES.LAND_OFFICER_LRE],
        permissions: [
          'employment.approve',
          TIER_PERMISSION_CODES.UNIT_OFFICE,
          TIER_PERMISSION_CODES.AREA_OFFICE,
          TIER_PERMISSION_CODES.HQ_OFFICE,
        ],
        scope: { level: 'HQ' },
      } as any,
    })

    const req = new NextRequest('http://localhost:3000/api/workflow/spine/claim', {
      method: 'POST',
      body: JSON.stringify({ processId: 'proc-emp-unit-1', action: 'CLAIM' }),
    })

    const res = await ClaimRoute.POST(req)
    expect(res.status).toBe(403)
    const json = await res.json()
    expect(json.error).toContain('UNAUTHORIZED_ROLE')
    expect(executeSpy).toHaveBeenCalledTimes(1)
  })

  it('rejects Area user outside entity area_cd with UNAUTHORIZED_SCOPE and HTTP 403 via route', async () => {
    const { client } = createMockProcessPrisma({
      id: 'proc-emp-area-1',
      entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entity_id: 'app-emp-2',
      flow_code: MODULE_CODES.EMPLOYMENT_APP,
      state: EMPLOYMENT_STATES.AREA_VERIFICATION,
      claimed_by: null,
      pending_review: null,
      state_entered_at: new Date(),
      created_at: new Date(),
    })

    const engine = new WorkflowSpineEngine({
      prisma: client,
      plugins: [employmentPlugin],
    })
    const useCase = new ClaimProcessUseCase(engine)

    vi.spyOn(workflowDi.claimProcessUseCase, 'execute').mockImplementation((req) =>
      useCase.execute(req)
    )

    vi.spyOn(authorizeModule, 'authorizeApi').mockResolvedValueOnce({
      success: true,
      user: {
        id: '202',
        name: 'Area Officer A2',
        email: 'alo.a2@coalrr.gov.in',
        roles: [ROLE_NAMES.AREA_LAND_OFFICER],
        permissions: [
          'employment.approve',
          TIER_PERMISSION_CODES.UNIT_OFFICE,
          TIER_PERMISSION_CODES.AREA_OFFICE,
        ],
        scope: { level: 'AREA', areaIds: ['A2'] },
      } as any,
    })

    const req = new NextRequest('http://localhost:3000/api/workflow/spine/claim', {
      method: 'POST',
      body: JSON.stringify({ processId: 'proc-emp-area-1', action: 'CLAIM' }),
    })

    const res = await ClaimRoute.POST(req)
    expect(res.status).toBe(403)
    const json = await res.json()
    expect(json.error).toContain('UNAUTHORIZED_SCOPE')
  })

  it('allows matching desk/tier within scope, rejects terminal states, and allows SUPER_ADMINISTRATOR claim & stale release', async () => {
    const { client } = createMockProcessPrisma({
      id: 'proc-emp-unit-2',
      entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entity_id: 'app-emp-3',
      flow_code: MODULE_CODES.EMPLOYMENT_APP,
      state: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
      claimed_by: null,
      pending_review: null,
      state_entered_at: new Date(),
      created_at: new Date(),
    })

    const engine = new WorkflowSpineEngine({
      prisma: client,
      plugins: [employmentPlugin],
    })

    // Same-scope UNIT_SURVEYOR succeeds on PROPOSAL_DRAFTED
    const unitClaim = await engine.claim('proc-emp-unit-2', 101, {
      actorRoles: [ROLE_NAMES.UNIT_SURVEYOR],
      actorPermissions: [TIER_PERMISSION_CODES.UNIT_OFFICE],
      actorScope: { level: 'UNIT', unitsByArea: { A1: ['M1'] } },
    })
    expect(unitClaim.isSuccess, unitClaim.error ?? undefined).toBe(true)
    if (unitClaim.isSuccess) {
      expect(unitClaim.value.claimedBy).toBe(101)
    }

    // Non-privileged user cannot release another user's claim
    const nonOwnerRelease = await engine.releaseClaim('proc-emp-unit-2', 102, {
      actorRoles: [ROLE_NAMES.COLLIERY_MANAGER],
      actorPermissions: [TIER_PERMISSION_CODES.UNIT_OFFICE],
    })
    expect(nonOwnerRelease.isFailure).toBe(true)
    expect(nonOwnerRelease.error).toContain('NOT_CLAIMED_BY_USER')

    // SUPER_ADMINISTRATOR ('*') can release a stale claim held by user 101
    const adminRelease = await engine.releaseClaim('proc-emp-unit-2', 1, {
      actorRoles: [ROLE_NAMES.SUPER_ADMINISTRATOR],
      actorPermissions: [WILDCARD_PERMISSION],
    })
    expect(adminRelease.isSuccess, adminRelease.error ?? undefined).toBe(true)
    if (adminRelease.isSuccess) {
      expect(adminRelease.value.claimedBy).toBeNull()
    }

    // SUPER_ADMINISTRATOR ('*') can claim any non-terminal state
    const adminClaim = await engine.claim('proc-emp-unit-2', 1, {
      actorRoles: [ROLE_NAMES.SUPER_ADMINISTRATOR],
      actorPermissions: [WILDCARD_PERMISSION],
      actorScope: { level: 'HQ' },
    })
    expect(adminClaim.isSuccess, adminClaim.error ?? undefined).toBe(true)

    // Terminal state cannot be claimed
    const { client: termClient } = createMockProcessPrisma({
      id: 'proc-emp-term-1',
      entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entity_id: 'app-emp-term',
      flow_code: MODULE_CODES.EMPLOYMENT_APP,
      state: EMPLOYMENT_STATES.APPOINTED,
      claimed_by: null,
      pending_review: null,
      state_entered_at: new Date(),
      created_at: new Date(),
    })
    const termEngine = new WorkflowSpineEngine({
      prisma: termClient,
      plugins: [employmentPlugin],
    })
    const termRes = await termEngine.claim('proc-emp-term-1', 1, {
      actorRoles: [ROLE_NAMES.SUPER_ADMINISTRATOR],
      actorPermissions: [WILDCARD_PERMISSION],
    })
    expect(termRes.isFailure).toBe(true)
    expect(termRes.error).toContain('CANNOT_CLAIM_TERMINAL')
  })

  it('WorkflowHeaderService populates claim.canClaim and GenericWorkflowActionCenter hides Claim button when canClaim is false', async () => {
    vi.mocked(db.process.findFirst).mockResolvedValue({
      id: 'proc-hdr-1',
      entity_id: 'app-hdr-1',
      flow_code: MODULE_CODES.EMPLOYMENT_APP,
      state: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
      state_entered_at: new Date('2026-12-01T10:00:00Z'),
      claimed_by: null,
    } as any)
    vi.mocked(db.workflow_action.findFirst).mockResolvedValue(null)
    vi.mocked(db.application.findFirst).mockResolvedValue({
      application_id: 'app-hdr-1',
      proj_cd: 'PROJ-A1',
      pool_id: 'pool-1',
      appointment_data: null,
      nominee_pool: {
        proj_cd: 'PROJ-A1',
        nominee_pool_contribution: [
          { share_register: { proposal_id: 'prop-a1', schedule_id: BigInt(1) } },
        ],
      },
    } as any)
    vi.mocked(db.acq_proposal.findMany).mockResolvedValue([
      { area_cd: 'A1', mine_cd: 'M1', cross_colliery_cds: [] },
    ] as any)

    const headerService = new WorkflowHeaderService()

    const hqSummary = await headerService.getHeaderSummary(
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      'app-hdr-1',
      {
        roles: [ROLE_NAMES.LAND_OFFICER_LRE],
        permissions: [TIER_PERMISSION_CODES.UNIT_OFFICE, TIER_PERMISSION_CODES.AREA_OFFICE, TIER_PERMISSION_CODES.HQ_OFFICE],
        scope: { level: 'HQ' },
      }
    )
    expect(hqSummary.claim?.canClaim).toBe(false)

    const unitSummary = await headerService.getHeaderSummary(
      CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      'app-hdr-1',
      {
        roles: [ROLE_NAMES.COLLIERY_MANAGER],
        permissions: [TIER_PERMISSION_CODES.UNIT_OFFICE],
        scope: { level: 'UNIT', unitsByArea: { A1: ['M1'] } },
      }
    )
    expect(unitSummary.claim?.canClaim).toBe(true)

    // UI test: when canClaim === false and unclaimed, button must NOT render
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/header-summary')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            data: {
              processId: 'proc-hdr-1',
              flowCode: MODULE_CODES.EMPLOYMENT_APP,
              currentState: {
                stateCode: EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
                label: 'Unit Advisory Proposal Drafted',
                phaseCategory: 'execution',
                color: 'bg-muted',
              },
              holder: {
                desks: [ROLE_NAMES.COLLIERY_MANAGER],
                users: [],
                vacantCount: 1,
                since: new Date().toISOString(),
                sinceTs: Date.now(),
              },
              claim: {
                isClaimed: false,
                claimedBy: null,
                canClaim: false,
              },
              previousAction: null,
              reviewOut: null,
              sla: { isOverdue: false },
            },
          }),
        })
      }
      if (url.includes('/spine/readiness')) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ data: { isReady: true, gates: [] } }),
        })
      }
      return Promise.resolve({ ok: true, json: async () => ({ data: {} }) })
    })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <GenericWorkflowActionCenter
          entityType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
          entityId="app-hdr-1"
        />
      </QueryClientProvider>
    )

    await waitFor(() => {
      expect(screen.getByText(/Claiming is restricted to the assigned desk/)).toBeDefined()
    })
    expect(screen.queryByRole('button', { name: /Claim Desk to Take Action/i })).toBeNull()
  })
})
