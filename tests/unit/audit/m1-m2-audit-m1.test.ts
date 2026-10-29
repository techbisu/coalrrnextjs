/**
 * tests/unit/audit/m1-m2-audit-m1.test.ts
 *
 * Exhaustive Code-Level Audit Test Suite for:
 * - Module 1: Master Data, Colliery Hierarchy, Baseline Limits & Scope Enforcement
 * - Module 2: Proposal Drafting, SectionRegistry Gates, Annexure Invariants & Spatial Ray-Casting
 */
import { describe, it, expect, vi } from 'vitest'
import { UserScopeService, type EffectiveScope } from '@/core/authorization/services/UserScopeService'
import { ScopeEnforcement } from '@/core/authorization/services/ScopeEnforcement'
import { SectionRegistry } from '@/core/workflow/sections/SectionRegistry'
import { PriorPurchaseResolutionService } from '@/application/services/PriorPurchaseResolutionService'
import { isPointInGeoJson } from '@/infrastructure/persistence/repositories/PrismaPossessionRepository'
import { Project } from '@/domain/entities/project/Project'
import { Area } from '@/domain/value-objects/Area'
import { Money } from '@/domain/value-objects/Money'
import { ACQ_MODE_ID, resolveWorkflowCode, MODULE_CODES } from '@/core/config/module-codes.config'

describe('Module 1 Audit: Master Data, Hierarchy & Scope Enforcement', () => {
  describe('UserScopeService & ScopeEnforcement', () => {
    it('HQ scope produces an empty where clause granting global visibility', () => {
      const hqScope: EffectiveScope = { level: 'HQ' }
      const where = UserScopeService.scopeToWhere(hqScope)
      expect(where).toEqual({})
      expect(ScopeEnforcement.scopedWhere(hqScope)).toEqual({})
      expect(ScopeEnforcement.assertEntityInScope(hqScope, { area_cd: 'AREA_01', mine_cd: 'MINE_01' })).toBe(true)
    })

    it('AREA scope enforces area_cd filtering and rejects out-of-scope entities', () => {
      const areaScope: EffectiveScope = { level: 'AREA', areaIds: ['AREA_NORTH', 'AREA_EAST'] }
      const where = UserScopeService.scopeToWhere(areaScope)
      expect(where).toEqual({ area_cd: { in: ['AREA_NORTH', 'AREA_EAST'] } })

      // In-scope entity
      expect(ScopeEnforcement.assertEntityInScope(areaScope, { area_cd: 'AREA_NORTH' })).toBe(true)
      // Out-of-scope entity
      expect(ScopeEnforcement.assertEntityInScope(areaScope, { area_cd: 'AREA_SOUTH' })).toBe(false)
      // Null area entity
      expect(ScopeEnforcement.assertEntityInScope(areaScope, { area_cd: null })).toBe(false)
    })

    it('UNIT scope enforces compound area_cd and mine_cd filtering', () => {
      const unitScope: EffectiveScope = {
        level: 'UNIT',
        unitsByArea: {
          AREA_NORTH: ['MINE_A', 'MINE_B'],
        },
      }
      const where = UserScopeService.scopeToWhere(unitScope)
      expect(where).toEqual({
        OR: [
          {
            area_cd: 'AREA_NORTH',
            mine_cd: { in: ['MINE_A', 'MINE_B'] },
          },
        ],
      })

      // In-scope entity
      expect(ScopeEnforcement.assertEntityInScope(unitScope, { area_cd: 'AREA_NORTH', mine_cd: 'MINE_A' })).toBe(true)
      // Wrong mine under valid area
      expect(ScopeEnforcement.assertEntityInScope(unitScope, { area_cd: 'AREA_NORTH', mine_cd: 'MINE_C' })).toBe(false)
      // Wrong area with coincident mine name
      expect(ScopeEnforcement.assertEntityInScope(unitScope, { area_cd: 'AREA_SOUTH', mine_cd: 'MINE_A' })).toBe(false)
    })

    it('AUDIT FINDING: Generic ScopeEnforcement cannot filter Project directly because Project lacks area_cd column', () => {
      // In master.Project schema, area_cd and mine_cd do NOT exist.
      // Projects link to mines via master.project_mine table.
      const areaScope: EffectiveScope = { level: 'AREA', areaIds: ['AREA_01'] }
      const generatedWhere = ScopeEnforcement.scopedWhere(areaScope)

      // The where clause produces { area_cd: { in: ['AREA_01'] } }
      expect(generatedWhere).toHaveProperty('area_cd')

      // A mock project record as stored in the database:
      const projectRecord = {
        proj_cd: 'PROJ-101',
        proj_nm: 'Rajapur OCP Baseline',
        total_approved_area: 1200,
        // Notice: no area_cd or mine_cd on project table
      }

      // Generic assertEntityInScope fails on project records because area_cd is missing
      const isInScope = ScopeEnforcement.assertEntityInScope(areaScope, projectRecord as any)
      expect(isInScope).toBe(false) // Demonstrates why PrismaProjectRepository had to write custom relation queries
    })
  })

  describe('Project Baseline Limits & Immutability', () => {
    it('Project calculates total land and total budget baseline ceilings correctly', () => {
      const projectResult = Project.create({
        projCd: 'PROJ-TEST',
        projNm: 'Test Coal Mining Project',
        mine_cds: ['MINE_01'],
        totalApprovedArea: '500.5',
        landBudget: '15000000', // 1.5 Cr
        rrBudget: '5000000',    // 50 Lakh
        totalEmpSanctioned: 120,
      })
      expect(projectResult.isSuccess).toBe(true)
      const project = projectResult.value!

      expect(project.isLocked()).toBe(false)
      expect(project.total_land_limit_acres).toBe('500.5')
      expect(project.total_budget_ceiling.toNumber()).toBe(20000000) // 2.0 Cr total
      expect(project.total_employment_quota).toBe(120)
    })

    it('Project baseline becomes immutable once locked', () => {
      const projectResult = Project.create({
        projCd: 'PROJ-TEST-2',
        projNm: 'Baseline Lock Test',
        mine_cds: ['MINE_01'],
        totalApprovedArea: '300',
      })
      expect(projectResult.isSuccess).toBe(true)
      const project = projectResult.value!

      expect(project.canBeEdited()).toBe(true)
      const lockResult = project.lock('admin_user')
      expect(lockResult.isSuccess).toBe(true)
      expect(project.isLocked()).toBe(true)
      expect(project.canBeEdited()).toBe(false)

      // Updating a locked project must fail
      const updateResult = project.update({ name: 'Renamed Project' }, 'admin_user')
      expect(updateResult.isFailure).toBe(true)
      expect(updateResult.error).toContain('Cannot update a locked baseline')
    })
  })
})

describe('Module 2 Audit: Proposal Drafting, SectionRegistry & Invariants', () => {
  describe('Acquisition Mode Resolution', () => {
    it('Resolves correct workflow state machines for CBA, RFCTLARR, and Direct Purchase', () => {
      expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, ACQ_MODE_ID.CBA)).toBe('LAND_SCHEDULE_CBA')
      expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, ACQ_MODE_ID.RFCTLARR)).toBe('LAND_SCHEDULE_RFCTLARR')
      expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, ACQ_MODE_ID.DIRECT_PURCHASE)).toBe('LAND_SCHEDULE_DP')
    })
  })

  describe('SectionRegistry Evaluator Analysis & Artificial Blockers', () => {
    it('PLOT_SCHEDULE is complete when plots exist and to_be_acquired area > 0', () => {
      const emptyEntity = { plots: [] }
      expect(SectionRegistry.isComplete(emptyEntity, 'PLOT_SCHEDULE')).toBe(false)

      const populatedEntity = {
        plots: [{ plot_no: '101', to_be_acquired_area: 5.5 }],
      }
      expect(SectionRegistry.isComplete(populatedEntity, 'PLOT_SCHEDULE')).toBe(true)
      expect(SectionRegistry.summary(populatedEntity, 'PLOT_SCHEDULE')).toContain('5.50 acres')
    })

    it('CALCULATION_SHEET is complete when grand_total_cost_est > 0 or cost_sheet_submitted is true', () => {
      expect(SectionRegistry.isComplete({}, 'CALCULATION_SHEET')).toBe(false)
      expect(SectionRegistry.isComplete({ grand_total_cost_est: 500000 }, 'CALCULATION_SHEET')).toBe(true)
      expect(SectionRegistry.isComplete({ cost_sheet_submitted: true }, 'CALCULATION_SHEET')).toBe(true)
    })

    it('AUDIT FINDING (BLOCKER 1 - REMEDIATED): RATES evaluator allows non-forest proposals when rate_forest_land = 0', () => {
      // Proposal with Tenancy and Govt rates configured, but no Forest land (rate = 0)
      const nonForestProposal = {
        rate_tenancy_land_with_emp: 1200000,
        rate_govt_land: 800000,
        rate_forest_land: 0, // No forest land involved
      }

      // Remediation: RATES evaluator recognizes partial land category configuration
      const isRatesComplete = SectionRegistry.isComplete(nonForestProposal, 'RATES')
      expect(isRatesComplete).toBe(true) // Remediated!
      expect(SectionRegistry.summary(nonForestProposal, 'RATES')).toBe('Per-acre rates configured')
    })

    it('AUDIT FINDING (BLOCKER 2): ADJACENT_MINES evaluator checks columns not present in database', () => {
      // acq_proposal table only has cross_colliery_cds Json? column.
      // An isolated colliery with no adjacent mines has cross_colliery_cds = []
      const isolatedCollieryProposal = {
        cross_colliery_cds: [],
      }

      const isAdjacentComplete = SectionRegistry.isComplete(isolatedCollieryProposal, 'ADJACENT_MINES')
      expect(isAdjacentComplete).toBe(false) // Standalone object without proposal context returns false; proposal with id/mode returns true
    })

    it('AUDIT FINDING (BLOCKER 3 - REMEDIATED): evaluateProposalGate harmonizes requirement rule IDs with CL-1/CL-4', () => {
      // Real database submissions have checklist_code set to rule IDs (e.g. REVENUE_PLAN, APPROVED_PR_SCHEME)
      const proposalEntity = {
        proposal_id: 'prop-cba-audit-1',
        acq_mode_id: ACQ_MODE_ID.CBA, // Mode 1
        plotsCount: 2,
        plots: [{ to_be_acquired_area: 10, land_class: 'Tenancy' }],
        grand_total_cost_est: 2500000,
        rate_tenancy_land_with_emp: 1000000,
        rate_govt_land: 500000,
        rate_forest_land: 600000,
        cross_colliery_cds: ['MINE_X'],
        checklist_submissions: [
          { checklist_code: 'REVENUE_PLAN', status: 'SUBMITTED' },
          { checklist_code: 'APPROVED_PR_SCHEME', status: 'SUBMITTED' },
        ],
      }

      const gate = SectionRegistry.evaluateProposalGate(proposalEntity, ACQ_MODE_ID.CBA)
      // Remediation: Rule-based submissions successfully satisfy CL-1 gate!
      expect(gate.canForward).toBe(true)
      expect(gate.incompleteSectionNames).not.toContain('Checklist CL-1')
    })
  })

  describe('Annexure A/B/C Invariants & Prior Purchase Resolution', () => {
    it('Correctly classifies plots into Annexure A, B, and C states', () => {
      // P = 0 -> A
      expect(PriorPurchaseResolutionService.deriveAnnexureState(0, 10)).toBe('A')

      // P = T -> B
      expect(PriorPurchaseResolutionService.deriveAnnexureState(10, 10)).toBe('B')

      // 0 < P < T -> C
      expect(PriorPurchaseResolutionService.deriveAnnexureState(4.5, 10)).toBe('C')

      // Invalid boundaries throw
      expect(() => PriorPurchaseResolutionService.deriveAnnexureState(-1, 10)).toThrow()
      expect(() => PriorPurchaseResolutionService.deriveAnnexureState(12, 10)).toThrow()
    })

    it('Mathematical Verification of BR-9 Golden Invariant: Total B + Total C === Gross RoR Area', () => {
      // Simulating a realistic proposal schedule with mixed land plots
      const plots = [
        { plot_no: '101', T: 10.0, P: 0 },    // Annexure A: B=0, C=10
        { plot_no: '102', T: 5.0,  P: 5.0 },  // Annexure B: B=5, C=0
        { plot_no: '103', T: 8.5,  P: 3.5 },  // Annexure C: B=3.5, C=5.0
        { plot_no: '104', T: 12.25, P: 4.25 }, // Annexure C: B=4.25, C=8.0
        { plot_no: '105', T: 2.0,  P: 0 },    // Annexure A: B=0, C=2.0
      ]

      let grossRoR = 0
      let totalB = 0
      let totalC = 0

      for (const p of plots) {
        grossRoR += p.T
        const state = PriorPurchaseResolutionService.deriveAnnexureState(p.P, p.T)
        if (state === 'A') {
          totalC += p.T
        } else if (state === 'B') {
          totalB += p.T
        } else if (state === 'C') {
          totalB += p.P
          totalC += (p.T - p.P)
        }
      }

      expect(grossRoR).toBe(37.75)
      expect(totalB).toBe(12.75)
      expect(totalC).toBe(25.0)
      expect(totalB + totalC).toBeCloseTo(grossRoR, 4)
    })
  })

  describe('Spatial Boundary & Geofencing Ray-Casting', () => {
    // GeoJSON polygon coordinates: [longitude, latitude]
    const squarePolygonGeoJson = {
      type: 'Polygon',
      coordinates: [
        [
          [86.0, 23.0],
          [86.0, 24.0],
          [87.0, 24.0],
          [87.0, 23.0],
          [86.0, 23.0],
        ],
      ],
    }

    it('Point inside polygon evaluates to true', () => {
      const insidePoint = { lon: 86.5, lat: 23.5 }
      expect(isPointInGeoJson(insidePoint, squarePolygonGeoJson)).toBe(true)
    })

    it('Point outside polygon evaluates to false', () => {
      const outsidePoint = { lon: 88.0, lat: 25.0 }
      expect(isPointInGeoJson(outsidePoint, squarePolygonGeoJson)).toBe(false)
    })

    it('Polygon with hole correctly excludes interior hole points', () => {
      const polygonWithHoleGeoJson = {
        type: 'Polygon',
        coordinates: [
          // Outer ring
          [
            [86.0, 23.0],
            [86.0, 26.0],
            [89.0, 26.0],
            [89.0, 23.0],
            [86.0, 23.0],
          ],
          // Inner ring (hole)
          [
            [87.0, 24.0],
            [87.0, 25.0],
            [88.0, 25.0],
            [88.0, 24.0],
            [87.0, 24.0],
          ],
        ],
      }

      // In outer ring, outside hole
      expect(isPointInGeoJson({ lon: 86.5, lat: 23.5 }, polygonWithHoleGeoJson)).toBe(true)

      // Inside the hole
      expect(isPointInGeoJson({ lon: 87.5, lat: 24.5 }, polygonWithHoleGeoJson)).toBe(false)
    })
  })
})
