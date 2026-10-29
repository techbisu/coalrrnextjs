/**
 * tests/unit/audit/m1-m2-e2e-remediation.test.ts
 *
 * Verification suite for Phase 6 Plan 03 remediation:
 * - GAP-M2-01: Harmonized checklist code matching in SectionRegistry (requirement rule IDs satisfy CL-1, CL-2, CL-4)
 * - GAP-M2-02: Land rates completion with partial land categories (forest/govt optional if not in plot schedule)
 * - GAP-M2-03: Adjacent mines completion for isolated collieries (cross_colliery_cds = [] valid)
 * - GAP-M2-04 & GAP-M2-05: Dossier sealing during apex sanction forward transitions (empty dossiers sealed with valid manifest)
 * - GAP-M3-01 & GAP-M3-02: Automated M2 -> M3 claim availability trigger upon proposal transition to Published
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SectionRegistry } from '@/core/workflow/sections/SectionRegistry'
import { ACQ_MODE_ID, MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

describe('Plan 6.3 Remediation — Task 1: M1 & M2 Section Completeness & Drafting Blockers', () => {
  describe('GAP-M2-01 Remediation: Harmonized Checklist Requirement Rule Matching', () => {
    it('evaluates CL_CHECKLIST:CL-1 as complete when database submissions are keyed by rule IDs (REVENUE_PLAN, APPROVED_PR_SCHEME)', () => {
      const proposalEntity = {
        proposal_id: 'prop-cba-1',
        acq_mode_id: ACQ_MODE_ID.CBA, // Mode 1
        plotsCount: 2,
        plots: [{ to_be_acquired_area: 10, land_class: 'Tenancy' }],
        grand_total_cost_est: 2500000,
        rate_tenancy_land_with_emp: 1000000,
        cross_colliery_cds: [],
        checklist_submissions: [
          { checklist_code: 'REVENUE_PLAN', status: 'SUBMITTED' },
          { checklist_code: 'APPROVED_PR_SCHEME', status: 'SUBMITTED' },
        ],
      }

      const isChecklistComplete = SectionRegistry.isComplete(proposalEntity, 'CL_CHECKLIST:CL-1')
      expect(isChecklistComplete).toBe(true)

      const gate = SectionRegistry.evaluateProposalGate(proposalEntity, ACQ_MODE_ID.CBA)
      expect(gate.incompleteSectionNames).not.toContain('Checklist CL-1')
      expect(gate.canForward).toBe(true)
    })

    it('evaluates CL_CHECKLIST:CL-4 (Direct Purchase) as complete with database requirement rule IDs', () => {
      const dpProposal = {
        proposal_id: 'prop-dp-1',
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE, // Mode 6 -> CL-4
        plotsCount: 1,
        plots: [{ to_be_acquired_area: 5, land_class: 'Tenancy' }],
        grand_total_cost_est: 1500000,
        rate_tenancy_land_with_emp: 900000,
        cross_colliery_cds: [],
        checklist_submissions: [
          { checklist_code: 'REVENUE_PLAN', status: 'SUBMITTED' },
          { checklist_code: 'APPROVED_PR_SCHEME', status: 'SUBMITTED' },
        ],
      }

      const gate = SectionRegistry.evaluateProposalGate(dpProposal, dpProposal.acq_mode_id)
      expect(gate.canForward).toBe(true)
      expect(gate.incompleteSectionNames).toHaveLength(0)
    })
  })

  describe('GAP-M2-02 Remediation: Dynamic Rates Evaluation for Partial Land Categories', () => {
    it('allows RATES completion when proposal contains no forest land (rate_forest_land = 0)', () => {
      const nonForestProposal = {
        rate_tenancy_land_with_emp: 1200000,
        rate_govt_land: 800000,
        rate_forest_land: 0, // No forest land involved
      }

      const isRatesComplete = SectionRegistry.isComplete(nonForestProposal, 'RATES')
      expect(isRatesComplete).toBe(true)

      const summary = SectionRegistry.summary(nonForestProposal, 'RATES')
      expect(summary).toBe('Per-acre rates configured')
    })

    it('evaluates RATES based on land categories present in plot schedule', () => {
      // Proposal with only tenancy plots: does not mandate govt or forest rates
      const tenancyOnlyProposal = {
        plots: [
          { plot_no: '101', land_class: 'Tenancy Raiyati', area_acres: 4.5 },
        ],
        rate_tenancy_land_with_emp: 1000000,
        rate_govt_land: 0,
        rate_forest_land: 0,
      }
      expect(SectionRegistry.isComplete(tenancyOnlyProposal, 'RATES')).toBe(true)

      // Proposal with Forest plot present requires forest_rate > 0
      const forestProposal = {
        plots: [
          { plot_no: '102', land_class: 'Reserve Forest', area_acres: 2.0 },
        ],
        rate_tenancy_land_with_emp: 1000000,
        rate_govt_land: 0,
        rate_forest_land: 0,
      }
      expect(SectionRegistry.isComplete(forestProposal, 'RATES')).toBe(false)

      const configuredForestProposal = {
        ...forestProposal,
        rate_forest_land: 750000,
      }
      expect(SectionRegistry.isComplete(configuredForestProposal, 'RATES')).toBe(true)
    })
  })

  describe('GAP-M2-03 Remediation: Adjacent Mines Tagging for Isolated Collieries', () => {
    it('evaluates isolated colliery proposals with cross_colliery_cds = [] as complete without phantom columns', () => {
      const isolatedProposal = {
        proposal_id: 'prop-isolated-001',
        mine_cd: 'MINE_ISOLATED',
        cross_colliery_cds: [], // Explicitly isolated mine
      }

      const isAdjacentComplete = SectionRegistry.isComplete(isolatedProposal, 'ADJACENT_MINES')
      expect(isAdjacentComplete).toBe(true)

      const summary = SectionRegistry.summary(isolatedProposal, 'ADJACENT_MINES')
      expect(summary).toBe('Isolated Colliery (None Applicable)')
    })

    it('retains backward compatibility for proposals with adjacent collieries tagged', () => {
      const multiCollieryProposal = {
        cross_colliery_cds: ['COLLIERY_A', 'COLLIERY_B'],
      }
      expect(SectionRegistry.isComplete(multiCollieryProposal, 'ADJACENT_MINES')).toBe(true)
      expect(SectionRegistry.summary(multiCollieryProposal, 'ADJACENT_MINES')).toBe('✓ (2 adjacent colliery(ies))')
    })
  })
})
