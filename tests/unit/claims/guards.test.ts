/**
 * tests/unit/claims/guards.test.ts
 *
 * Unit tests for C10 — No-Op Workflow Guards remediation.
 *
 * Verifies fail-closed behaviour of `tallyMatched` and `titleScrutinyCleared`:
 *   - Both guards must return passed: false when meta is absent or incomplete.
 *   - Both guards must return passed: true ONLY when the explicit boolean flag is true.
 *   - Explicit false flags still produce meaningful failure reasons.
 */

import { describe, it, expect } from 'vitest'
import { claimsGuards } from '@/modules/claims/workflow/claims.guards'
import type { GuardContext } from '@/core/workflow/spine/types'

// ─── Helper ───────────────────────────────────────────────────────────────────

function makeCtx(meta?: Record<string, unknown>): GuardContext {
  return {
    entityId: 'test-claim-1',
    moduleCode: 'FORM_I_CLAIM',
    entityType: 'form_i_claim',
    userId: 'test-user-1',
    role: 'Surveyor',
    meta,
  } as unknown as GuardContext
}

// ─── tallyMatched guard ───────────────────────────────────────────────────────

describe('tallyMatched guard — C10 fail-closed fix', () => {
  it('BLOCKS when meta is undefined (fail-closed)', async () => {
    const result = await claimsGuards.tallyMatched!(makeCtx(undefined))
    expect(result.passed).toBe(false)
    expect(result.reason).toBeTruthy()
  })

  it('BLOCKS when meta is an empty object', async () => {
    const result = await claimsGuards.tallyMatched!(makeCtx({}))
    expect(result.passed).toBe(false)
  })

  it('BLOCKS when meta.tallyMatched is null', async () => {
    const result = await claimsGuards.tallyMatched!(makeCtx({ tallyMatched: null }))
    expect(result.passed).toBe(false)
  })

  it('BLOCKS when meta.tallyMatched is false (explicit failure)', async () => {
    const result = await claimsGuards.tallyMatched!(makeCtx({ tallyMatched: false }))
    expect(result.passed).toBe(false)
    expect(result.reason).toContain('acreage')
  })

  it('BLOCKS when meta.tallyMatched is a string "true" (not boolean)', async () => {
    const result = await claimsGuards.tallyMatched!(makeCtx({ tallyMatched: 'true' }))
    expect(result.passed).toBe(false)
  })

  it('ALLOWS only when meta.tallyMatched === true (strict boolean)', async () => {
    const result = await claimsGuards.tallyMatched!(makeCtx({ tallyMatched: true }))
    expect(result.passed).toBe(true)
  })

  it('provides a descriptive reason when tally verification was never performed', async () => {
    const result = await claimsGuards.tallyMatched!(makeCtx({}))
    expect(result.passed).toBe(false)
    expect(result.reason).toMatch(/tally/i)
  })

  it('provides a different reason when tally failed vs. never run', async () => {
    const neverRun = await claimsGuards.tallyMatched!(makeCtx({}))
    const failed = await claimsGuards.tallyMatched!(makeCtx({ tallyMatched: false }))
    expect(neverRun.reason).not.toEqual(failed.reason)
  })
})

// ─── titleScrutinyCleared guard ───────────────────────────────────────────────

describe('titleScrutinyCleared guard — C10 fail-closed fix', () => {
  it('BLOCKS when meta is undefined (fail-closed)', async () => {
    const result = await claimsGuards.titleScrutinyCleared!(makeCtx(undefined))
    expect(result.passed).toBe(false)
    expect(result.reason).toBeTruthy()
  })

  it('BLOCKS when meta is an empty object', async () => {
    const result = await claimsGuards.titleScrutinyCleared!(makeCtx({}))
    expect(result.passed).toBe(false)
  })

  it('BLOCKS when meta.titleScrutinyCleared is null', async () => {
    const result = await claimsGuards.titleScrutinyCleared!(makeCtx({ titleScrutinyCleared: null }))
    expect(result.passed).toBe(false)
  })

  it('BLOCKS when meta.titleScrutinyCleared is false (active dispute)', async () => {
    const result = await claimsGuards.titleScrutinyCleared!(
      makeCtx({ titleScrutinyCleared: false })
    )
    expect(result.passed).toBe(false)
    expect(result.reason).toMatch(/dispute|title/i)
  })

  it('BLOCKS when meta.titleScrutinyCleared is a string "true"', async () => {
    const result = await claimsGuards.titleScrutinyCleared!(
      makeCtx({ titleScrutinyCleared: 'true' })
    )
    expect(result.passed).toBe(false)
  })

  it('ALLOWS only when meta.titleScrutinyCleared === true (strict boolean)', async () => {
    const result = await claimsGuards.titleScrutinyCleared!(
      makeCtx({ titleScrutinyCleared: true })
    )
    expect(result.passed).toBe(true)
  })

  it('provides a descriptive reason when scrutiny was never performed', async () => {
    const result = await claimsGuards.titleScrutinyCleared!(makeCtx({}))
    expect(result.passed).toBe(false)
    expect(result.reason).toMatch(/scrutiny/i)
  })
})

// ─── Both guards must pass simultaneously (workflow composite test) ───────────

describe('combined guard scenario', () => {
  it('passes both guards when both meta flags are explicitly true', async () => {
    const ctx = makeCtx({ tallyMatched: true, titleScrutinyCleared: true })
    const tally = await claimsGuards.tallyMatched!(ctx)
    const title = await claimsGuards.titleScrutinyCleared!(ctx)
    expect(tally.passed).toBe(true)
    expect(title.passed).toBe(true)
  })

  it('blocks if tallyMatched is true but titleScrutinyCleared is missing', async () => {
    const ctx = makeCtx({ tallyMatched: true })
    const title = await claimsGuards.titleScrutinyCleared!(ctx)
    expect(title.passed).toBe(false)
  })

  it('blocks if titleScrutinyCleared is true but tallyMatched is missing', async () => {
    const ctx = makeCtx({ titleScrutinyCleared: true })
    const tally = await claimsGuards.tallyMatched!(ctx)
    expect(tally.passed).toBe(false)
  })
})
