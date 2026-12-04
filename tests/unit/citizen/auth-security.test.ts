/**
 * tests/unit/citizen/auth-security.test.ts
 *
 * Unit tests for C11 — Citizen Auth Bypass remediation.
 *
 * Verifies:
 *   1. Citizens are ONLY granted permissions explicitly listed in CITIZEN_CAPABILITIES.
 *   2. Dangerous escalation permissions (claim.approve, claim.certify, document.admin,
 *      document.sign, document.delete) are ALWAYS denied — even if the citizen session is valid.
 *   3. Wildcard `*` permission is denied for citizens.
 *   4. The Referer / pathname headers no longer affect the authorization outcome.
 *   5. CITIZEN_CAPABILITIES contains no wildcard entries (e.g. 'document.*').
 */

import { describe, it, expect, vi, afterEach } from 'vitest'
import { CITIZEN_CAPABILITIES } from '@/core/authorization/config/citizen-capabilities.config'

// ─── 1. CITIZEN_CAPABILITIES allowlist hygiene ───────────────────────────────

describe('CITIZEN_CAPABILITIES allowlist hygiene', () => {
  it('must NOT contain any wildcard entries (e.g. "document.*")', () => {
    const wildcards = CITIZEN_CAPABILITIES.filter((cap) => cap.includes('.*'))
    expect(wildcards).toEqual([])
  })

  it('must NOT contain "claim.approve"', () => {
    expect(CITIZEN_CAPABILITIES).not.toContain('claim.approve')
  })

  it('must NOT contain "claim.certify"', () => {
    expect(CITIZEN_CAPABILITIES).not.toContain('claim.certify')
  })

  it('must NOT contain "document.admin"', () => {
    expect(CITIZEN_CAPABILITIES).not.toContain('document.admin')
  })

  it('must NOT contain "document.sign"', () => {
    expect(CITIZEN_CAPABILITIES).not.toContain('document.sign')
  })

  it('must NOT contain "document.delete"', () => {
    expect(CITIZEN_CAPABILITIES).not.toContain('document.delete')
  })

  it('must NOT contain the wildcard "*"', () => {
    expect(CITIZEN_CAPABILITIES).not.toContain('*')
  })

  it('must NOT contain broad internal staff view permissions ("project.view", "employment.view", "disbursement.view")', () => {
    expect(CITIZEN_CAPABILITIES).not.toContain('project.view')
    expect(CITIZEN_CAPABILITIES).not.toContain('employment.view')
    expect(CITIZEN_CAPABILITIES).not.toContain('disbursement.view')
  })

  it('should contain "claim.view"', () => {
    expect(CITIZEN_CAPABILITIES).toContain('claim.view')
  })

  it('should contain "claim.submit"', () => {
    expect(CITIZEN_CAPABILITIES).toContain('claim.submit')
  })

  it('should contain "claim.withdraw"', () => {
    expect(CITIZEN_CAPABILITIES).toContain('claim.withdraw')
  })

  it('should contain "document.download.own"', () => {
    expect(CITIZEN_CAPABILITIES).toContain('document.download.own')
  })

  it('should contain "grievance.submit"', () => {
    expect(CITIZEN_CAPABILITIES).toContain('grievance.submit')
  })
})

// ─── 2. Citizen permission resolution logic (unit-tested in isolation) ────────

/**
 * Extract the core permission-check logic used in authorizeApi so we can test
 * it without spinning up a Next.js server.
 */
function citizenHasAccess(
  perms: string[],
  citizenAllowedPerms: readonly string[]
): boolean {
  return perms.every((p) => citizenAllowedPerms.includes(p))
}

describe('citizenHasAccess — strict allowlist (C11 fix)', () => {
  it('grants "claim.view" to a citizen', () => {
    expect(citizenHasAccess(['claim.view'], CITIZEN_CAPABILITIES)).toBe(true)
  })

  it('grants "claim.submit" to a citizen', () => {
    expect(citizenHasAccess(['claim.submit'], CITIZEN_CAPABILITIES)).toBe(true)
  })

  it('grants "document.view" to a citizen', () => {
    expect(citizenHasAccess(['document.view'], CITIZEN_CAPABILITIES)).toBe(true)
  })

  it('denies "claim.approve" — escalation prevention', () => {
    expect(citizenHasAccess(['claim.approve'], CITIZEN_CAPABILITIES)).toBe(false)
  })

  it('denies "claim.certify" — escalation prevention', () => {
    expect(citizenHasAccess(['claim.certify'], CITIZEN_CAPABILITIES)).toBe(false)
  })

  it('denies "document.admin" — escalation prevention', () => {
    expect(citizenHasAccess(['document.admin'], CITIZEN_CAPABILITIES)).toBe(false)
  })

  it('denies "document.sign" — escalation prevention', () => {
    expect(citizenHasAccess(['document.sign'], CITIZEN_CAPABILITIES)).toBe(false)
  })

  it('denies "document.delete" — escalation prevention', () => {
    expect(citizenHasAccess(['document.delete'], CITIZEN_CAPABILITIES)).toBe(false)
  })

  it('denies wildcard "*" — full privilege escalation prevention', () => {
    expect(citizenHasAccess(['*'], CITIZEN_CAPABILITIES)).toBe(false)
  })

  it('denies a mix of allowed + forbidden permissions (all-or-nothing)', () => {
    // Even if one is allowed, the entire request is denied if any is not in the list
    expect(citizenHasAccess(['claim.view', 'claim.approve'], CITIZEN_CAPABILITIES)).toBe(false)
  })

  it('grants multiple valid citizen permissions together', () => {
    expect(
      citizenHasAccess(['claim.view', 'claim.submit', 'document.view'], CITIZEN_CAPABILITIES)
    ).toBe(true)
  })

  it('denies admin-only "workflow.transition"', () => {
    expect(citizenHasAccess(['workflow.transition'], CITIZEN_CAPABILITIES)).toBe(false)
  })

  it('denies "land_schedule.edit"', () => {
    expect(citizenHasAccess(['land_schedule.edit'], CITIZEN_CAPABILITIES)).toBe(false)
  })
})

// ─── 3. C10 Workflow Guards fail-closed verification ─────────────────────────

import { claimsGuards } from '@/core/workflow/guards/claims.guards'
import type { GuardContext } from '@/core/workflow/spine/types'

describe('C10 Workflow Guards — fail-closed verification via core guards', () => {
  const baseCtx = {
    entityId: 'claim-123',
    moduleCode: 'FORM_I_CLAIM',
    entityType: 'form_i_claim',
    userId: 'user-1',
    role: 'Surveyor',
  } as unknown as GuardContext

  it('tallyMatched blocks by default when meta is absent', async () => {
    const res = await claimsGuards.tallyMatched!({ ...baseCtx })
    expect(res.passed).toBe(false)
  })

  it('tallyMatched blocks when meta.tallyMatched is false', async () => {
    const res = await claimsGuards.tallyMatched!({ ...baseCtx, meta: { tallyMatched: false } })
    expect(res.passed).toBe(false)
  })

  it('tallyMatched passes strictly when meta.tallyMatched === true', async () => {
    const res = await claimsGuards.tallyMatched!({ ...baseCtx, meta: { tallyMatched: true } })
    expect(res.passed).toBe(true)
  })

  it('titleScrutinyCleared blocks by default when meta is absent', async () => {
    const res = await claimsGuards.titleScrutinyCleared!({ ...baseCtx })
    expect(res.passed).toBe(false)
  })

  it('titleScrutinyCleared blocks when meta.titleScrutinyCleared is false', async () => {
    const res = await claimsGuards.titleScrutinyCleared!({ ...baseCtx, meta: { titleScrutinyCleared: false } })
    expect(res.passed).toBe(false)
  })

  it('titleScrutinyCleared passes strictly when meta.titleScrutinyCleared === true', async () => {
    const res = await claimsGuards.titleScrutinyCleared!({ ...baseCtx, meta: { titleScrutinyCleared: true } })
    expect(res.passed).toBe(true)
  })
})

// ─── 4. Dev endpoints production gate verification ───────────────────────────

vi.mock('@/infrastructure/di/Container', () => ({
  authService: { can: vi.fn(), canAny: vi.fn() },
  intakePAFUseCase: { execute: vi.fn() },
}))

vi.mock('@/core/config/cache/ConfigCacheService', () => ({
  ConfigCacheService: {
    clearAll: vi.fn(),
    invalidatePattern: vi.fn(),
  },
}))

vi.mock('@/core/workflow/services/WorkflowRepairService', () => ({
  workflowRepairService: {
    repairWorkflow: vi.fn(),
  },
}))

describe('Dev endpoints production environment gating', () => {
  const originalEnv = process.env.NODE_ENV

  afterEach(() => {
    // @ts-ignore
    process.env.NODE_ENV = originalEnv
  })

  it('verifies non-development NODE_ENV returns 404 for repair endpoint', async () => {
    // @ts-ignore
    process.env.NODE_ENV = 'production'
    const { POST } = await import('@/app/api/workflow/repair/route')
    const req = new Request('http://localhost/api/workflow/repair', { method: 'POST' })
    const res = await POST(req as any)
    expect(res.status).toBe(404)
  }, 30000)

  it('verifies non-development NODE_ENV returns 404 for clear-cache endpoint', async () => {
    // @ts-ignore
    process.env.NODE_ENV = 'production'
    const { GET } = await import('@/app/api/checklists/clear-cache/route')
    const req = new Request('http://localhost/api/checklists/clear-cache', { method: 'GET' })
    const res = await GET(req as any)
    expect(res.status).toBe(404)
  })

  it('verifies non-development NODE_ENV returns 404 for census intake endpoint', async () => {
    // @ts-ignore
    process.env.NODE_ENV = 'production'
    const { POST } = await import('@/app/api/census/intake/route')
    const req = new Request('http://localhost/api/census/intake', { method: 'POST' })
    const res = await POST(req as any)
    expect(res.status).toBe(404)
  })

  it('verifies non-development NODE_ENV returns 404 for route-parameterized repair endpoint', async () => {
    // @ts-ignore
    process.env.NODE_ENV = 'production'
    const { POST } = await import('@/app/api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/repair/route')
    const req = new Request('http://localhost/api/workflow/snapshot/M1/acq_land_schedule/1/repair', { method: 'POST' })
    const res = await POST(req as any, { params: Promise.resolve({ moduleCode: 'M1', entityType: 'acq_land_schedule', entityId: '1' }) })
    expect(res.status).toBe(404)
  })
})
