import { describe, expect, it } from 'vitest'
import { ScopeLevel } from '@/lib/generated/prisma/client'
import { UserScopeService } from '@/core/authorization/services/UserScopeService'

describe('UserScopeService', () => {
  it('denies a user with no scope rows', () => {
    expect(UserScopeService.buildEffectiveScope([])).toEqual({ level: 'DENY' })
    expect(UserScopeService.scopeToWhere({ level: 'DENY' })).toEqual({ area_cd: { in: [] } })
  })

  it('denies a user whose scopes are all expired', () => {
    expect(UserScopeService.buildEffectiveScope([
      {
        scope_level: ScopeLevel.AREA,
        area_cd: '4101',
        mine_cd: null,
        effective_to: new Date(Date.now() - 60_000),
      },
    ])).toEqual({ level: 'DENY' })
  })

  it('retains an active HQ scope as unrestricted within the tenant', () => {
    expect(UserScopeService.buildEffectiveScope([
      { scope_level: ScopeLevel.HQ, area_cd: null, mine_cd: null },
    ])).toEqual({ level: 'HQ' })
  })

  it('does not allow personal visibility to bypass a denied scope', () => {
    expect(UserScopeService.visibilityWhere(
      { level: 'DENY' },
      '42',
    )).toEqual({ area_cd: { in: [] } })
  })
})
