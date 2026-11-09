import { describe, expect, it } from 'vitest'
import { ScopeEnforcement } from '@/core/authorization/services/ScopeEnforcement'

describe('ScopeEnforcement fail-closed behavior', () => {
  it('returns an impossible predicate when scope is absent', () => {
    expect(ScopeEnforcement.scopedWhere(null)).toEqual({ area_cd: { in: [] } })
    expect(ScopeEnforcement.scopedWhere(undefined, 'region_cd')).toEqual({ region_cd: { in: [] } })
  })

  it('denies detail and async proposal checks when scope is absent', async () => {
    const entity = { area_cd: '4101', mine_cd: '4101' }
    expect(ScopeEnforcement.assertEntityInScope(null, entity)).toBe(false)
    await expect(ScopeEnforcement.assertProposalScopeAsync(undefined, entity)).resolves.toBe(false)
  })
})
