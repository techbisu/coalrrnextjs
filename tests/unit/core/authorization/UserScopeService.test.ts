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

  describe('buildEffectiveScope with names', () => {
    it('populates areaName and areaNames for AREA level scopes', () => {
      const scope = UserScopeService.buildEffectiveScope([
        {
          scope_level: ScopeLevel.AREA,
          area_cd: 'SDP',
          mine_cd: null,
          area: { area_cd: 'SDP', area_en: 'Sodpur Area' },
        },
      ])
      expect(scope.level).toBe('AREA')
      if (scope.level === 'AREA') {
        expect(scope.areaIds).toEqual(['SDP'])
        expect(scope.areaName).toBe('Sodpur Area')
        expect(scope.areaNames).toEqual({ SDP: 'Sodpur Area' })
      }
    })

    it('populates areaName and unitName for UNIT level scopes', () => {
      const scope = UserScopeService.buildEffectiveScope([
        {
          scope_level: ScopeLevel.UNIT,
          area_cd: 'SDP',
          mine_cd: 'BJD',
          area: { area_cd: 'SDP', area_en: 'Sodpur Area' },
          mine: { mine_cd: 'BJD', mine_en: 'Bejdih Colliery' },
        },
      ])
      expect(scope.level).toBe('UNIT')
      if (scope.level === 'UNIT') {
        expect(scope.unitsByArea).toEqual({ SDP: ['BJD'] })
        expect(scope.areaName).toBe('Sodpur Area')
        expect(scope.unitName).toBe('Bejdih Colliery')
      }
    })
  })

  describe('resolveScopeDetails', () => {
    it('resolves Unit level user to show Area & Unit name', () => {
      const details = UserScopeService.resolveScopeDetails({
        roles: ['Unit Officer'],
        permissions: ['tier.unit_office'],
        scope: {
          level: 'UNIT',
          unitsByArea: { SDP: ['BJD'] },
          areaName: 'Sodpur Area',
          unitName: 'Bejdih Colliery',
        },
      })
      expect(details.scope_level).toBe('UNIT')
      expect(details.area_name).toBe('Sodpur Area')
      expect(details.unit_name).toBe('Bejdih Colliery')
      expect(details.display_text).toBe('Sodpur Area • Bejdih Colliery')
      expect(details.badge_label).toBe('Sodpur Area • Bejdih Colliery')
    })

    it('resolves Area level user to show Area name', () => {
      const details = UserScopeService.resolveScopeDetails({
        roles: ['Area General Manager'],
        permissions: ['tier.area_office'],
        scope: {
          level: 'AREA',
          areaIds: ['SDP'],
          areaName: 'Sodpur Area',
        },
      })
      expect(details.scope_level).toBe('AREA')
      expect(details.area_name).toBe('Sodpur Area')
      expect(details.display_text).toBe('Sodpur Area')
      expect(details.badge_label).toBe('Sodpur Area')
    })

    it('resolves HQ level user to show Headquarters (HQ) and ECL Corporate HQ', () => {
      const details = UserScopeService.resolveScopeDetails({
        roles: ['GM LRE'],
        permissions: ['tier.hq_office'],
        scope: { level: 'HQ' },
      })
      expect(details.scope_level).toBe('HQ')
      expect(details.display_text).toBe('Headquarters (HQ)')
      expect(details.badge_label).toBe('ECL Corporate HQ')
    })

    it('resolves LAND_OFFICER_LRE role without org scope to HQ (never AREA)', () => {
      const details = UserScopeService.resolveScopeDetails({
        roles: ['LAND_OFFICER_LRE'],
        permissions: ['tier.hq_office'],
      })
      expect(details.scope_level).toBe('HQ')
      expect(details.display_text).toBe('Headquarters (HQ)')
      expect(details.badge_label).toBe('ECL Corporate HQ')
    })

    it('denies offline/unrecognized roles without operational scope or tier permissions (no BOARD fallback)', () => {
      const details = UserScopeService.resolveScopeDetails({
        roles: ['Director'],
        permissions: [],
      })
      expect(details.scope_level).toBe('DENY')
      expect(details.is_board).toBeUndefined()
    })

    it('resolves SUPER_ADMINISTRATOR with wildcard permission to Corporate HQ', () => {
      const details = UserScopeService.resolveScopeDetails({
        roles: ['SUPER_ADMINISTRATOR'],
        permissions: ['*'],
      })
      expect(details.scope_level).toBe('SYSTEM')
      expect(details.display_text).toBe('Corporate HQ')
      expect(details.badge_label).toBe('Corporate HQ')
      expect(details.is_super_admin).toBe(true)
    })
  })
})
