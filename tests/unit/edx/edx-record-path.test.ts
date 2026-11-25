/**
 * EDX Record-Path Gate Tests (CR3-b)
 *
 * The walk harness must never silently depend on a dev-only route:
 *   - the mock route (POST /api/dev/edx/mock) must 403 in production unless
 *     ENABLE_DEV_ENDPOINTS=true is explicitly set;
 *   - the production record route (POST /api/edx/exchanges) must reject
 *     non-recordable exchange types with a named 400 (BR-22);
 *   - the guard bypass flag must be provably OFF for the walks (CR3-a helper).
 *
 * Uses the repo-standard vi.mock infra pattern: route handlers are imported
 * lazily INSIDE tests (after env vars are set); heavy infra (Prisma, Event
 * Bus, DI) is mocked so imports stay light and fast.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

const ORIGINAL_ENV = { ...process.env }

vi.mock('@/lib/db', () => ({
  db: {
    acq_proposal: { findUnique: vi.fn().mockResolvedValue(null) },
    user_org_scope: { findMany: vi.fn().mockResolvedValue([]) },
    external_exchange_type: { findUnique: vi.fn().mockResolvedValue({ exchange_type: 'CMD_SANCTION' }) },
    exchange: {
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockResolvedValue({ exchange_id: 'x1', status: 'RECORDED', outcome_code: 'APPROVED', entity_type: 'e', entity_id: 'i', exchange_type: 'CMD_SANCTION', recorded_by: 'u', recorded_ts: 1 }),
      create: vi.fn().mockResolvedValue({ exchange_id: 'x1', status: 'RECORDED', outcome_code: 'APPROVED', entity_type: 'e', entity_id: 'i', exchange_type: 'CMD_SANCTION', recorded_by: 'u', recorded_ts: 1 }),
    },
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn().mockResolvedValue(undefined) },
}))

vi.mock('@/infrastructure/di/Container', () => ({
  mockEdxOutcomeUseCase: { execute: vi.fn().mockResolvedValue({ isSuccess: true, value: {} }) },
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn().mockResolvedValue({
    success: true,
    user: { id: '42', email: 'clerk@coalrr.gov.in', name: 'Clerk', roles: ['Land Clerk'], permissions: ['edx.record'] },
  }),
}))

vi.mock('@/core/authorization/services/UserScopeService', () => ({
  UserScopeService: {
    buildEffectiveScope: vi.fn().mockReturnValue({ level: 'HQ' }),
  },
}))

beforeEach(() => {
  vi.clearAllMocks()
  process.env = { ...ORIGINAL_ENV }
})

afterEach(() => {
  process.env = ORIGINAL_ENV
  vi.resetModules()
})

function postJson(url: string, body: unknown): NextRequest {
  return new NextRequest(new Request(url, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  }))
}

describe('EDX dev-mock gate (CR3-b)', () => {
  it('403s in production when ENABLE_DEV_ENDPOINTS is not true', async () => {
    // eslint-disable-next-line no-restricted-syntax
    ;(process.env as any).NODE_ENV = 'production'
    delete process.env.ENABLE_DEV_ENDPOINTS
    const { POST } = await import('@/app/api/dev/edx/mock/route')
    const res = await POST(postJson('http://localhost/api/dev/edx/mock', {
      entityType: 'acq_land_schedule',
      entityId: '00000000-0000-0000-0000-000000000000',
      phase: 'GazetteS4Pending',
    }))
    expect(res.status).toBe(403)
  })
})

describe('EDX production record route validation (BR-22)', () => {
  it('rejects exchange types outside the recordable statutory set with a named 400', async () => {
    // eslint-disable-next-line no-restricted-syntax
    ;(process.env as any).NODE_ENV = 'development'
    const { POST } = await import('@/app/api/edx/exchanges/route')
    const res = await POST(postJson('http://localhost/api/edx/exchanges', {
      entity_type: 'acq_land_schedule',
      entity_id: '00000000-0000-0000-0000-000000000000',
      exchange_type: 'TOTALLY_UNKNOWN_TYPE',
      outcome_code: 'APPROVED',
    }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('TOTALLY_UNKNOWN_TYPE')
  })

  it('rejects malformed payloads with a 400 naming the field', async () => {
    // eslint-disable-next-line no-restricted-syntax
    ;(process.env as any).NODE_ENV = 'development'
    const { POST } = await import('@/app/api/edx/exchanges/route')
    const res = await POST(postJson('http://localhost/api/edx/exchanges', {
      entity_type: '',
      entity_id: 'x',
      exchange_type: 'CMD_SANCTION',
      outcome_code: 'APPROVED',
    }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('entity_type')
  })
})

describe('CR3-a EDX guard bypass production safety (C13/C20)', () => {
  it('fails closed in production even if EDX_BYPASS_GUARDS or EDX_MOCK_ALL_SUCCESS is set', async () => {
    ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
    process.env.EDX_BYPASS_GUARDS = 'true'
    process.env.EDX_MOCK_ALL_SUCCESS = 'true'
    const { EdxOutcomeGuard } = await import('@/core/workflow/guards/EdxOutcomeGuard')
    const guard = new EdxOutcomeGuard({
      loadFacts: vi.fn().mockResolvedValue({}),
    } as any)
    const res = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'GazetteS4Pending')
    expect(res.isSuccess).toBe(false)
    expect(res.error).toContain('MOC_GAZETTE_S4')
  })
})
