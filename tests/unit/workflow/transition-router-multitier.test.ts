import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => {
  const users = [
    { user_id: 101, name: 'Unit Surveyor 4103', email: 'surveyor4103@coalrr.gov.in' },
    { user_id: 102, name: 'Colliery Manager 4103', email: 'manager4103@coalrr.gov.in' },
    { user_id: 201, name: 'Area Land Officer 4101', email: 'alo4101@coalrr.gov.in' },
    { user_id: 202, name: 'Area General Manager 4101', email: 'agm4101@coalrr.gov.in' },
    { user_id: 301, name: 'Adjacent Surveyor M999', email: 'surveyor999@coalrr.gov.in' },
    { user_id: 302, name: 'Adjacent Area GM 4999', email: 'agm4999@coalrr.gov.in' },
    { user_id: 401, name: 'GM LRE Headquarters', email: 'gmlre@coalrr.gov.in' },
    { user_id: 402, name: 'Director Technical HQ', email: 'dt@coalrr.gov.in' },
  ]

  const userScopes: Record<number, Array<{ area_cd: string | null; mine_cd: string | null }>> = {
    101: [{ area_cd: '4101', mine_cd: '4103' }],
    102: [{ area_cd: '4101', mine_cd: '4103' }],
    201: [{ area_cd: '4101', mine_cd: null }],
    202: [{ area_cd: '4101', mine_cd: null }],
    301: [{ area_cd: '4999', mine_cd: 'M999' }],
    302: [{ area_cd: '4999', mine_cd: null }],
    401: [], // HQ unscoped
    402: [], // HQ unscoped
  }

  const userRoles: Record<number, string[]> = {
    101: [ROLE_NAMES.UNIT_SURVEYOR],
    102: ['Colliery Manager'],
    201: ['Area Land Officer', ROLE_NAMES.AREA_LAND_OFFICER],
    202: ['Area General Manager', ROLE_NAMES.AREA_GENERAL_MANAGER],
    301: [ROLE_NAMES.UNIT_SURVEYOR],
    302: ['Area General Manager', ROLE_NAMES.AREA_GENERAL_MANAGER],
    401: ['GM LRE', ROLE_NAMES.GM_LRE],
    402: ['Director Technical', 'DirectorTechnical'],
  }

  return {
    db: {
      acq_proposal: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.proposal_id === 'prop-main') {
            return {
              proposal_id: 'prop-main',
              area_cd: '4101',
              mine_cd: '4103',
              cross_colliery_cds: ['M999'],
            }
          }
          if (where.proposal_id === 'prop-vacant') {
            return {
              proposal_id: 'prop-vacant',
              area_cd: '4101',
              mine_cd: 'MVACANT',
              cross_colliery_cds: ['MVACANT'],
            }
          }
          if (where.proposal_id === 'prop-no-adj') {
            return {
              proposal_id: 'prop-no-adj',
              area_cd: '4101',
              mine_cd: '4103',
              cross_colliery_cds: [],
            }
          }
          return null
        }),
      },
      process: {
        findFirst: vi.fn(async ({ where }: any) => {
          return { id: 'proc-1', flow_code: 'LAND_SCHEDULE_CBA', state: 'DRAFTING' }
        }),
      },
      mine: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.mine_cd === 'M999') return { mine_cd: 'M999', area_cd: '4999' }
          if (where.mine_cd === 'MVACANT') return { mine_cd: 'MVACANT', area_cd: '4888' }
          return null
        }),
      },
      model_has_role: {
        findMany: vi.fn(async ({ where }: any) => {
          const names = where.role?.in ? where.role.in : [where.role?.name].filter(Boolean)
          const matchedHolders: Array<{ model_id: string; role: { name: string } }> = []

          for (const [userIdStr, roles] of Object.entries(userRoles)) {
            const hasMatch = roles.some(r => names.includes(r))
            if (hasMatch) {
              matchedHolders.push({ model_id: userIdStr, role: { name: roles[0] } })
            }
          }
          return matchedHolders
        }),
      },
      user: {
        findMany: vi.fn(async ({ where }: any) => {
          const ids: number[] = where.user_id?.in ?? []
          const scope = where.user_org_scopes?.some ?? null

          return users.filter(u => {
            if (!ids.includes(u.user_id)) return false
            const scopes = userScopes[u.user_id] ?? []
            if (!scope) {
              // HQ desk — matches users with unscoped or any scope
              return true
            }
            if (scope.level === 'UNIT' || scope.mine_cd) {
              return scopes.some(
                s => s.area_cd === scope.area_cd && s.mine_cd === scope.mine_cd
              )
            }
            if (scope.level === 'AREA' || scope.area_cd) {
              return scopes.some(s => s.area_cd === scope.area_cd)
            }
            return false
          })
        }),
      },
      user_org_scope: {
        findMany: vi.fn(async ({ where }: any) => {
          const uId = where.user_id
          const scopes = userScopes[uId] ?? []
          const targetAreas: string[] = where.area_cd?.in ?? []
          return scopes.filter(s => s.area_cd && targetAreas.includes(s.area_cd))
        }),
      },
      timeline_event: {
        findMany: vi.fn(async () => []),
      },
    },
  }
})

import { ROLE_NAMES } from '@/core/config/rbac.config';
import { TransitionRouter } from '@/core/workflow/services/TransitionRouter'
import {
  resolveTierForRole,
  isPeerTransition,
  isLevelUpTransition,
  isMultiTargetState,
  ROUTING_TIERS,
  ROUTING_PATTERNS,
  SIGNATURE_SEQUENCE_POLICY,
} from '@/core/config/workflow-mapping.config'

describe('Universal Multi-Tier Routing Service (Plan 8.01)', { timeout: 20000 }, () => {
  let router: TransitionRouter

  beforeEach(() => {
    vi.clearAllMocks()
    router = new TransitionRouter()
  })

  describe('Workflow Mapping Configuration Invariants', () => {
    it('correctly maps operational roles to routing tiers and levels', () => {
      // Canonical UPPER_SNAKE_CASE roles (M110) + legacy Title Case aliases
      expect(resolveTierForRole(ROLE_NAMES.UNIT_SURVEYOR)).toBe('unit')
      expect(resolveTierForRole('Surveyor')).toBe('unit')
      expect(resolveTierForRole('Colliery Manager')).toBe('unit')
      expect(resolveTierForRole(ROLE_NAMES.COLLIERY_MANAGER)).toBe('unit')
      expect(resolveTierForRole(ROLE_NAMES.PROJECT_AGENT)).toBe('unit')
      expect(resolveTierForRole(ROLE_NAMES.LAND_CLERK)).toBe('unit')
      expect(resolveTierForRole(ROLE_NAMES.UNIT_DEO)).toBe('unit')

      expect(resolveTierForRole(ROLE_NAMES.AREA_LAND_OFFICER)).toBe('area')
      expect(resolveTierForRole('Area Land Officer')).toBe('area')
      expect(resolveTierForRole(ROLE_NAMES.AREA_GENERAL_MANAGER)).toBe('area')
      expect(resolveTierForRole(ROLE_NAMES.AREA_FINANCE_MANAGER)).toBe('area')
      expect(resolveTierForRole(ROLE_NAMES.AREA_LAND_CELL_MEMBER)).toBe('area')

      expect(resolveTierForRole(ROLE_NAMES.LAND_OFFICER_LRE)).toBe('hq')
      expect(resolveTierForRole('Land Officer LRE')).toBe('hq')
      expect(resolveTierForRole(ROLE_NAMES.GM_LRE)).toBe('hq')
      expect(resolveTierForRole('GM LRE')).toBe('hq')
      expect(resolveTierForRole(ROLE_NAMES.SUPER_ADMINISTRATOR)).toBe('hq')

      // Offline authorities (Director Technical / CMD / Board) are removed from
      // the routing registry per DEC-56 — resolveTierForRole returns null.
      expect(resolveTierForRole('Director Technical')).toBe(null)
      expect(resolveTierForRole('CMD')).toBe(null)
      expect(resolveTierForRole('Board')).toBe(null)
    })

    it('identifies peer vs level-up transitions correctly', () => {
      expect(isPeerTransition(ROUTING_TIERS.UNIT, ROUTING_TIERS.UNIT)).toBe(true)
      expect(isPeerTransition(ROUTING_TIERS.AREA, ROUTING_TIERS.AREA)).toBe(true)
      expect(isPeerTransition(ROUTING_TIERS.UNIT, ROUTING_TIERS.AREA)).toBe(false)

      expect(isLevelUpTransition(ROUTING_TIERS.UNIT, ROUTING_TIERS.AREA)).toBe(true)
      expect(isLevelUpTransition(ROUTING_TIERS.AREA, ROUTING_TIERS.HQ)).toBe(true)
      expect(isLevelUpTransition(ROUTING_TIERS.HQ, ROUTING_TIERS.AREA)).toBe(false)
      expect(isLevelUpTransition(ROUTING_TIERS.AREA, ROUTING_TIERS.AREA)).toBe(false)
    })

    it('flags multi-target states appropriately', () => {
      expect(isMultiTargetState('CROSS_COLLIERY_VERIFICATION')).toBe(true)
      expect(isMultiTargetState('UnitSubmitted')).toBe(false)
      expect(isMultiTargetState('AREA_VETTING')).toBe(false)
      expect(isMultiTargetState('HQ_VETTING')).toBe(false)
    })
  })

  describe('Multi-Tier Permutation 1: Unit <-> Unit Peer Routing', () => {
    it('routes peer transition within same colliery scope (mine_cd & area_cd match)', async () => {
      const desk = await router.resolveDeskForRole({
        role: 'Colliery Manager',
        entityId: 'prop-main',
      })

      expect(desk.scopeMode).toBe('SAME_TIER')
      expect(desk.scope).toEqual({ level: 'UNIT', areaCd: '4101', mineCd: '4103' })
      expect(desk.assignees).toHaveLength(1)
      expect(desk.assignees[0].userId).toBe(102)
      expect(desk.assignees[0].name).toBe('Colliery Manager 4103')
      expect(desk.vacant).toBe(false)
    })
  })

  describe('Multi-Tier Permutation 2: Unit -> Area Level-Up Routing', () => {
    it('elevates from Unit to Area and scopes to parent area_cd (mine_cd null)', async () => {
      const route = await router.resolveRoute({
        entityType: 'acq_land_schedule',
        entityId: 'prop-main',
        targetStateOrPhase: 'AREA_VETTING',
        actorUserId: 101, // Unit surveyor forwarding up
        intent: 'forward',
      })

      expect(route.targetState).toBe('AREA_VETTING')
      expect(route.scopeMode).toBe('SAME_TIER') // default scopeMode on route, desk has LEVEL_UP
      expect(route.desks).toHaveLength(1)
      expect(route.desks[0].scopeMode).toBe('LEVEL_UP')
      expect(route.desks[0].scope).toEqual({ level: 'AREA', areaCd: '4101', mineCd: null })
      expect(route.desks[0].assignees.map(a => a.userId)).toContain(201)
      expect(route.desks[0].vacant).toBe(false)
      expect(route.suggestions.map(s => s.userId)).toContain(201)
    })
  })

  describe('Multi-Tier Permutation 3: Area <-> Area Peer Routing', () => {
    it('supports PEER_FORWARD within Area tier with SAME_TIER scope mode', async () => {
      const route = await router.resolveRoute({
        entityType: 'acq_land_schedule',
        entityId: 'prop-main',
        targetStateOrPhase: 'AREA_VETTING',
        actorUserId: 201, // Area Land Officer forwarding to Area GM
        intent: 'peer_forward',
        action: 'PEER_FORWARD',
      })

      expect(route.desks).toHaveLength(1)
      expect(route.desks[0].scopeMode).toBe('SAME_TIER')
      expect(route.desks[0].scope).toEqual({ level: 'AREA', areaCd: '4101', mineCd: null })
      expect(route.desks[0].assignees.map(a => a.userId)).toContain(201)
    })
  })

  describe('Multi-Tier Permutation 4: Area -> HQ Level-Up Routing', () => {
    it('routes up to Headquarters GM desks with unscoped enterprise reach', async () => {
      const route = await router.resolveRoute({
        entityType: 'acq_land_schedule',
        entityId: 'prop-main',
        targetStateOrPhase: 'HQ_VETTING',
        actorUserId: 202, // Area GM forwarding to HQ
        intent: 'forward',
      })

      expect(route.targetState).toBe('HQ_VETTING')
      expect(route.desks).toHaveLength(1)
      expect(route.desks[0].scopeMode).toBe('LEVEL_UP')
      expect(route.desks[0].scope).toEqual({ level: 'HQ', areaCd: null, mineCd: null })
      expect(route.desks[0].assignees.map(a => a.userId)).toContain(401)
      expect(route.desks[0].vacant).toBe(false)
    })
  })

  describe('Multi-Tier Permutation 5: Cross-Colliery Dispatch & GM Concurrence Return (DEC-41)', () => {
    it('dispatches to adjacent colliery surveyor(s) using real canonical role Surveyor', async () => {
      const route = await router.resolveRoute({
        entityType: 'acq_land_schedule',
        entityId: 'prop-main',
        targetStateOrPhase: 'CROSS_COLLIERY_VERIFICATION',
        actorUserId: 201, // Area Land Officer
        intent: 'forward',
      })

      expect(route.targetState).toBe('CROSS_COLLIERY_VERIFICATION')
      expect(route.scopeMode).toBe('MULTI_TARGET')
      expect(route.desks).toHaveLength(1)
      expect(route.desks[0].role).toBe(ROLE_NAMES.UNIT_SURVEYOR) // Canonical role, NOT AdjacentCollierySurveyor
      expect(route.desks[0].scope).toEqual({ level: 'UNIT', areaCd: '4999', mineCd: 'M999' })
      expect(route.desks[0].assignees.map(a => a.userId)).toContain(301)
      expect(route.desks[0].assignees[0].name).toBe('Adjacent Surveyor M999')
    })

    it('validates concurrence return actor: allows only Adjacent Area General Manager', async () => {
      // 1. Originating area officer (user 201, area 4101) cannot sign concurrence for adjacent area 4999
      const invalidConcurrence = await router.validateConcurrenceReturnActor({
        entityId: 'prop-main',
        actorUserId: 201,
      })
      expect(invalidConcurrence.allowed).toBe(false)
      expect(invalidConcurrence.reason).toMatch(/Only an Area General Manager or authorized officer of adjacent area/)

      // 2. Adjacent Area General Manager (user 302, area 4999) is permitted to sign concurrence
      const validConcurrence = await router.validateConcurrenceReturnActor({
        entityId: 'prop-main',
        actorUserId: 302,
      })
      expect(validConcurrence.allowed).toBe(true)
    })
  })

  describe('Vacant Desk Resolution & Fail-Closed Scoping', () => {
    it('surfaces vacant desk warning without throwing when no users hold role in scope', async () => {
      const route = await router.resolveRoute({
        entityType: 'acq_land_schedule',
        entityId: 'prop-vacant',
        targetStateOrPhase: 'CROSS_COLLIERY_VERIFICATION',
        actorUserId: 201,
      })

      expect(route.desks[0].vacant).toBe(true)
      expect(route.desks[0].assignees).toHaveLength(0)
      expect(route.warnings.some(w => w.includes('Vacant desk'))).toBe(true)
    })

    it('rejects multi-target transition when proposal has no cross_colliery_cds configured', async () => {
      await expect(
        router.resolveMultiTargetRoute({
          entityId: 'prop-no-adj',
          targetStateOrPhase: 'CROSS_COLLIERY_VERIFICATION',
          actorUserId: 201,
        })
      ).rejects.toThrow(/has no cross_colliery_cds but the transition is MULTI_TARGET/)
    })
  })

  describe('Configurable Signature Sequence Policy', () => {
    it('exports SIGNATURE_SEQUENCE_POLICY with STRICT_SEQUENTIAL mode default', () => {
      expect(SIGNATURE_SEQUENCE_POLICY.allowSuperiorBypassByDefault).toBe(false)
      expect(['SUPERIOR_SUPREMACY', 'STRICT_SEQUENTIAL']).toContain(SIGNATURE_SEQUENCE_POLICY.mode)
      expect(SIGNATURE_SEQUENCE_POLICY.mode).toBe('STRICT_SEQUENTIAL')
    })
  })
})

