/**
 * tests/unit/workflow/proposal-gates-and-returns.test.ts
 *
 * Phase 8 Plan 02 Unit Test Suite:
 * - Fail-Closed Drafting Pre-Forward Gate (BR-9, Cost Sheet Lock, Initiation Checklist, Form-XVI Surveyor Sig)
 * - Form-VII Cross-Colliery Reconciliation Rescoping & Purchasing Unit Preparation Signatures
 * - Workflow Return Invalidation (Downstream Doc STALE, Form Data Preservation, Forwarder Memory-Pinning, BR-29)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  landAcquisitionGuards,
  evaluatePreForwardRequirements,
  evaluateProposalGate,
} from '@/modules/land-acquisition/workflow/landAcquisition.guards'
import { GUARDS } from '@/core/workflow/spine/guards'
import { WorkflowReturnInvalidationService } from '@/core/workflow/services/WorkflowReturnInvalidationService'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { SIGNATURE_SEQUENCE_POLICY } from '@/core/config/workflow-mapping.config'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('Plan 8.02: Fail-Closed Proposal Gates & Return State Invalidation', () => {
  let mockDb: any

  beforeEach(() => {
    vi.clearAllMocks()

    mockDb = {
      plot_schedule: {
        findMany: vi.fn(),
      },
      acq_proposal: {
        findUnique: vi.fn(),
      },
      cost_rate_schedule: {
        findMany: vi.fn(),
      },
      document_instance: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
      mine: {
        findMany: vi.fn(),
      },
      checklist_submission: {
        findMany: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
      checklist_requirement_rule: {
        findFirst: vi.fn(),
      },
      workflow_action: {
        findFirst: vi.fn(),
      },
    }
  })

  // ==========================================================================
  // Suite 1: Drafting Pre-Forward Gate (draftingRequirementsCleared)
  // ==========================================================================
  describe('1. Drafting Pre-Forward Gate (draftingRequirementsCleared)', () => {
    const baseContext = {
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: 'prop_test_01',
      flowCode: 'LAND_SCHEDULE_CBA',
      fromState: 'DRAFTING',
      toState: 'UNIT_SUBMITTED',
      actorId: 101,
      actorRoles: ['Surveyor'],
    }

    it('is registered in universal GUARDS map', () => {
      expect(GUARDS.draftingRequirementsCleared).toBeDefined()
      expect(typeof GUARDS.draftingRequirementsCleared).toBe('function')
    })

    it('fails when no active plot schedule rows exist', async () => {
      mockDb.plot_schedule.findMany.mockResolvedValueOnce([])

      const res = await landAcquisitionGuards.draftingRequirementsCleared({
        ...baseContext,
        tx: mockDb,
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('at least one active plot schedule')
    })

    it('fails when BR-9 Golden Invariant is breached (B + C != T)', async () => {
      mockDb.plot_schedule.findMany.mockResolvedValueOnce([
        {
          schedule_id: 'sched_01',
          total_ror_area: 10.5,
          previously_purchased_area: 2.0,
          available_area: 8.0, // 2.0 + 8.0 = 10.0 != 10.5
        },
      ])

      const res = await landAcquisitionGuards.draftingRequirementsCleared({
        ...baseContext,
        tx: mockDb,
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('BR-9 Golden Invariant violated')
      expect(res.metadata).toEqual({ scheduleId: 'sched_01' })
    })

    it('fails when cost sheet rates are explicitly unlocked or unconfirmed', async () => {
      mockDb.plot_schedule.findMany.mockResolvedValueOnce([
        {
          schedule_id: 'sched_01',
          total_ror_area: 10.0,
          previously_purchased_area: 2.0,
          available_area: 8.0,
        },
      ])
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        proposal_id: 'prop_test_01',
        cost_sheet_locked: false,
        freeze_dt: null,
        grand_total_cost_est: 0,
      })
      mockDb.cost_rate_schedule.findMany.mockResolvedValueOnce([])

      const res = await landAcquisitionGuards.draftingRequirementsCleared({
        ...baseContext,
        tx: mockDb,
        meta: { cost_sheet_locked: false },
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Cost sheet rates must be locked')
    })

    it('fails when Form-XVI document instance is missing', async () => {
      mockDb.plot_schedule.findMany.mockResolvedValueOnce([
        {
          schedule_id: 'sched_01',
          total_ror_area: 10.0,
          previously_purchased_area: 2.0,
          available_area: 8.0,
        },
      ])
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        proposal_id: 'prop_test_01',
        freeze_dt: new Date(),
        grand_total_cost_est: 500000,
      })
      mockDb.document_instance.findFirst.mockResolvedValueOnce(null) // Form-XVI missing

      const res = await landAcquisitionGuards.draftingRequirementsCleared({
        ...baseContext,
        tx: mockDb,
        meta: { skipChecklist: true },
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Form-XVI (Five-Point Certificate) document instance not found')
    })

    it('fails when Form-XVI is not completed', async () => {
      mockDb.plot_schedule.findMany.mockResolvedValueOnce([
        {
          schedule_id: 'sched_01',
          total_ror_area: 10.0,
          previously_purchased_area: 2.0,
          available_area: 8.0,
        },
      ])
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        proposal_id: 'prop_test_01',
        freeze_dt: new Date(),
        grand_total_cost_est: 500000,
      })
      mockDb.document_instance.findFirst.mockResolvedValueOnce({
        document_instance_id: 'inst_xvi_01',
        template_code: 'FORM_XVI',
        status: 'DRAFT', // Not completed
        signature_data_json: [{ sig_permission: 'form_xvi.sign.surveyor', role: 'Surveyor' }],
      })

      const res = await landAcquisitionGuards.draftingRequirementsCleared({
        ...baseContext,
        tx: mockDb,
        meta: { skipChecklist: true },
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Form-XVI (Five-Point Certificate) must be completed')
    })

    it('fails when Form-XVI lacks Surveyor signature', async () => {
      mockDb.plot_schedule.findMany.mockResolvedValueOnce([
        {
          schedule_id: 'sched_01',
          total_ror_area: 10.0,
          previously_purchased_area: 2.0,
          available_area: 8.0,
        },
      ])
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        proposal_id: 'prop_test_01',
        freeze_dt: new Date(),
        grand_total_cost_est: 500000,
      })
      mockDb.document_instance.findFirst.mockResolvedValueOnce({
        document_instance_id: 'inst_xvi_01',
        template_code: 'FORM_XVI',
        status: 'COMPLETED',
        signature_data_json: [
          { sig_permission: 'form_xvi.sign.clerk', role: 'LandClerk' }, // Surveyor missing
        ],
      })

      const res = await landAcquisitionGuards.draftingRequirementsCleared({
        ...baseContext,
        tx: mockDb,
        meta: { skipChecklist: true },
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('missing required Surveyor signature')
    })

    it('fails when adjacent mine codes are invalid in master.mine', async () => {
      mockDb.plot_schedule.findMany.mockResolvedValueOnce([
        {
          schedule_id: 'sched_01',
          total_ror_area: 10.0,
          previously_purchased_area: 2.0,
          available_area: 8.0,
        },
      ])
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        proposal_id: 'prop_test_01',
        freeze_dt: new Date(),
        grand_total_cost_est: 500000,
        cross_colliery_cds: ['MINE_FAKE_99'],
      })
      mockDb.document_instance.findFirst.mockResolvedValueOnce({
        document_instance_id: 'inst_xvi_01',
        template_code: 'FORM_XVI',
        status: 'COMPLETED',
        signature_data_json: [{ sig_permission: 'form_xvi.sign.surveyor', role: 'Surveyor' }],
      })
      mockDb.mine.findMany.mockResolvedValueOnce([]) // MINE_FAKE_99 not found

      const res = await landAcquisitionGuards.draftingRequirementsCleared({
        ...baseContext,
        tx: mockDb,
        meta: { skipChecklist: true },
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('do not exist or are inactive in master.mine')
      expect(res.metadata).toEqual({ invalidCodes: ['MINE_FAKE_99'] })
    })

    it('fails when adjacent mine is declared but Form-VII is missing', async () => {
      mockDb.plot_schedule.findMany.mockResolvedValueOnce([
        {
          schedule_id: 'sched_01',
          total_ror_area: 10.0,
          previously_purchased_area: 2.0,
          available_area: 8.0,
        },
      ])
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        proposal_id: 'prop_test_01',
        freeze_dt: new Date(),
        grand_total_cost_est: 500000,
        cross_colliery_cds: ['MINE_VALID_01'],
      })
      // First call for Form-XVI
      mockDb.document_instance.findFirst
        .mockResolvedValueOnce({
          document_instance_id: 'inst_xvi_01',
          template_code: 'FORM_XVI',
          status: 'COMPLETED',
          signature_data_json: [{ sig_permission: 'form_xvi.sign.surveyor', role: 'Surveyor' }],
        })
        // Second call for Form-VII
        .mockResolvedValueOnce(null)

      mockDb.mine.findMany.mockResolvedValueOnce([{ mine_cd: 'MINE_VALID_01' }])

      const res = await landAcquisitionGuards.draftingRequirementsCleared({
        ...baseContext,
        tx: mockDb,
        meta: { skipChecklist: true },
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Form-VII (Joint Verification & Boundary Reconciliation) must be generated')
    })

    it('passes when all statutory criteria are satisfied (including Form-VII unit signatures when adjacent colliery declared)', async () => {
      mockDb.plot_schedule.findMany.mockResolvedValueOnce([
        {
          schedule_id: 'sched_01',
          total_ror_area: 10.0,
          previously_purchased_area: 2.0,
          available_area: 8.0,
        },
      ])
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        proposal_id: 'prop_test_01',
        freeze_dt: new Date(),
        grand_total_cost_est: 500000,
        cross_colliery_cds: ['MINE_VALID_01'],
      })
      mockDb.mine.findMany.mockResolvedValueOnce([{ mine_cd: 'MINE_VALID_01' }])

      // Form-XVI
      mockDb.document_instance.findFirst
        .mockResolvedValueOnce({
          document_instance_id: 'inst_xvi_01',
          template_code: 'FORM_XVI',
          status: 'COMPLETED',
          signature_data_json: [{ sig_permission: 'form_xvi.sign.surveyor', role: 'Surveyor' }],
        })
        // Form-VII with Purchasing Unit signatures
        .mockResolvedValueOnce({
          document_instance_id: 'inst_vii_01',
          template_code: 'FORM_VII',
          status: 'DRAFT',
          signature_data_json: [
            { sig_permission: 'form_vii.sign.purchasing_land_clerk', role: 'LandClerk' },
            { sig_permission: 'form_vii.sign.purchasing_survey_officer', role: 'Surveyor' },
          ],
        })

      const res = await evaluatePreForwardRequirements({
        ...baseContext,
        tx: mockDb,
        meta: { skipChecklist: true },
      })

      expect(res.passed).toBe(true)
    })
  })

  // ==========================================================================
  // Suite 2: Form-VII Rescoping & Verification (formViiCleared)
  // ==========================================================================
  describe('2. Form-VII Rescoping & Verification (formViiCleared)', () => {
    const baseContext = {
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: 'prop_cross_01',
      flowCode: 'LAND_SCHEDULE_CBA',
      fromState: 'AREA_VETTING',
      toState: 'CROSS_COLLIERY_VERIFICATION',
      actorId: 201,
      actorRoles: ['AreaLandOfficer'],
    }

    it('is registered in universal GUARDS map', () => {
      expect(GUARDS.formViiCleared).toBeDefined()
      expect(typeof GUARDS.formViiCleared).toBe('function')
    })

    it('passes trivially when cross_colliery_cds is empty', async () => {
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        cross_colliery_cds: [],
      })

      const res = await evaluateProposalGate('formViiCleared', {
        ...baseContext,
        tx: mockDb,
      })

      expect(res.passed).toBe(true)
    })

    it('fails when cross_colliery_cds is present but Form-VII document is missing', async () => {
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        cross_colliery_cds: ['COLLIERY_B'],
      })
      mockDb.document_instance.findFirst.mockResolvedValueOnce(null)

      const res = await landAcquisitionGuards.formViiCleared({
        ...baseContext,
        tx: mockDb,
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Form-VII (Joint Verification & Boundary Reconciliation) document instance not found')
    })

    it('enforces Unit Office preparation signatures (Land Clerk & Unit Surveyor)', async () => {
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        cross_colliery_cds: ['COLLIERY_B'],
      })
      // Only clerk signed; surveyor missing, no supremacy waiver
      mockDb.document_instance.findFirst.mockResolvedValueOnce({
        document_instance_id: 'doc_vii_99',
        template_code: 'FORM_VII',
        signature_data_json: [
          { sig_permission: 'form_vii.sign.purchasing_land_clerk', role: 'LandClerk' },
        ],
      })

      // Temporarily test in strict sequential mode
      const originalMode = SIGNATURE_SEQUENCE_POLICY.mode
      ;(SIGNATURE_SEQUENCE_POLICY as any).mode = 'STRICT_SEQUENTIAL'
      ;(SIGNATURE_SEQUENCE_POLICY as any).allowSuperiorBypassByDefault = false

      const res = await landAcquisitionGuards.formViiCleared({
        ...baseContext,
        tx: mockDb,
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Form-VII requires at least 2 Unit Office preparation signatures')

      ;(SIGNATURE_SEQUENCE_POLICY as any).mode = originalMode
      ;(SIGNATURE_SEQUENCE_POLICY as any).allowSuperiorBypassByDefault = false
    })

    it('allows upper-level supervisor signature waiver under SUPERIOR_SUPREMACY', async () => {
      const originalMode = SIGNATURE_SEQUENCE_POLICY.mode
      ;(SIGNATURE_SEQUENCE_POLICY as any).mode = 'SUPERIOR_SUPREMACY'

      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        cross_colliery_cds: ['COLLIERY_B'],
      })
      // Surveyor signed (superior to clerk)
      mockDb.document_instance.findFirst.mockResolvedValueOnce({
        document_instance_id: 'doc_vii_99',
        template_code: 'FORM_VII',
        signature_data_json: [
          { sig_permission: 'form_vii.sign.purchasing_survey_officer', role: 'Surveyor' },
        ],
      })

      const res = await landAcquisitionGuards.formViiCleared({
        ...baseContext,
        tx: mockDb,
      })

      expect(res.passed).toBe(true)

      ;(SIGNATURE_SEQUENCE_POLICY as any).mode = originalMode
    })

    it('enforces adjacent colliery concurrence signatures when concluding CrossCollieryVerification', async () => {
      mockDb.acq_proposal.findUnique.mockResolvedValueOnce({
        cross_colliery_cds: ['COLLIERY_B'],
      })
      // Only purchasing unit signatures present; adjacent signatures missing
      mockDb.document_instance.findFirst.mockResolvedValueOnce({
        document_instance_id: 'doc_vii_99',
        template_code: 'FORM_VII',
        signature_data_json: [
          { sig_permission: 'form_vii.sign.purchasing_land_clerk', role: 'LandClerk' },
          { sig_permission: 'form_vii.sign.purchasing_survey_officer', role: 'Surveyor' },
        ],
      })

      const res = await landAcquisitionGuards.formViiCleared({
        ...baseContext,
        fromState: 'CROSS_COLLIERY_VERIFICATION',
        toState: 'AREA_VETTING',
        tx: mockDb,
      })

      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Adjacent Colliery concurrence signatures required')
    })
  })

  // ==========================================================================
  // Suite 3: Workflow Return Invalidation & Memory Pinning
  // ==========================================================================
  describe('3. Workflow Return Invalidation & Memory Pinning', () => {
    let service: WorkflowReturnInvalidationService

    beforeEach(() => {
      service = new WorkflowReturnInvalidationService(mockDb)
    })

    it('enforces BR-29 (minimum 20 characters justification on returns)', async () => {
      const res = await service.handlePhaseTransition({
        processInstanceId: 'proc_01',
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop_01',
        fromPhase: 'UNIT_SUBMITTED',
        toPhase: 'DRAFTING',
        workflowCode: MODULE_CODES.LAND_SCHEDULE_CBA,
        actorUserId: 'user_unit_01',
        justification: 'Too short', // < 20 chars
      })

      expect(res.isSuccess).toBe(false)
      expect(res.error).toContain('BR-29: Return actions require a justification of at least 20 characters')
    })

    it('atomically marks downstream documents STALE while strictly preserving user form_data', async () => {
      mockDb.workflow_action.findFirst.mockResolvedValueOnce({
        actor_id: 105, // original forwarder
      })

      const originalFormData = {
        khatian_no: 'KH-102',
        declared_rate: 450000,
        survey_notes: 'Initial boundary clear',
      }

      mockDb.document_instance.findMany.mockResolvedValueOnce([
        {
          document_instance_id: 'doc_inst_101',
          template_code: 'FORM_XVI',
          application_id: 'prop_01',
          status: 'COMPLETED',
          pdf_status: 'COMPLETED',
          signature_data_json: [{ sig: 'applied_cert' }],
          form_data: originalFormData,
        },
      ])

      const res = await service.handlePhaseTransition({
        processInstanceId: 'proc_01',
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop_01',
        fromPhase: 'UNIT_SUBMITTED',
        toPhase: 'DRAFTING',
        workflowCode: MODULE_CODES.LAND_SCHEDULE_CBA,
        actorUserId: 'officer_returning_99',
        justification: 'Discrepancy identified in plot schedules; please verify RoR share.',
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value?.invalidatedDocuments).toBe(1)
      expect(res.value?.pinnedUserId).toBe(105)

      // Verify document instance was reset to DRAFT and STALE with signatures cleared
      expect(mockDb.document_instance.update).toHaveBeenCalledWith({
        where: { document_instance_id: 'doc_inst_101' },
        data: expect.objectContaining({
          status: 'DRAFT',
          pdf_status: 'STALE',
          signature_data_json: [],
          form_data: expect.objectContaining({
            khatian_no: 'KH-102',
            declared_rate: 450000,
            survey_notes: 'Initial boundary clear',
            _invalidated_due_to_return: 'DRAFTING',
            _invalidated_by: 'officer_returning_99',
            _pinned_user_id: '105',
          }),
        }),
      })
    })

    it('memory-pins previous forwarder in return notification and metadata', async () => {
      mockDb.workflow_action.findFirst.mockResolvedValueOnce({
        actor_id: 202,
      })

      const res = await service.handlePhaseTransition({
        processInstanceId: 'proc_02',
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop_02',
        fromPhase: 'AREA_VETTING',
        toPhase: 'UNIT_SUBMITTED',
        workflowCode: MODULE_CODES.LAND_SCHEDULE_CBA,
        actorUserId: 'area_gm_1',
        justification: 'Boundary coordinates require surveyor re-verification on site.',
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value?.pinnedUserId).toBe(202)
    })

    it('gracefully handles malformed transition edges with undefined from/to without throwing TypeError', async () => {
      const { FLOWS } = await import('@/core/workflow/spine/registry')
      const originalCba = FLOWS[MODULE_CODES.LAND_SCHEDULE_CBA]
      const fakeFlow = {
        ...originalCba,
        transitions: [
          { action: 'BROKEN', from: undefined as any, to: undefined as any },
          ...originalCba.transitions,
        ],
      }
      ;(FLOWS as Record<string, any>)[MODULE_CODES.LAND_SCHEDULE_CBA] = fakeFlow

      try {
        const res = await service.handlePhaseTransition({
          processInstanceId: 'proc_03',
          entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entityId: 'prop_03',
          fromPhase: 'AREA_VETTING',
          toPhase: 'UNIT_SUBMITTED',
          workflowCode: MODULE_CODES.LAND_SCHEDULE_CBA,
          actorUserId: 'area_gm_1',
          justification: 'Boundary coordinates require surveyor re-verification on site.',
        })

        expect(res.isSuccess).toBe(true)
      } finally {
        ;(FLOWS as Record<string, any>)[MODULE_CODES.LAND_SCHEDULE_CBA] = originalCba
      }
    })
  })
})

