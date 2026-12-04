import { describe, it, expect, vi, beforeEach } from 'vitest'
import { WorkflowReturnInvalidationService } from '@/core/workflow/services/WorkflowReturnInvalidationService'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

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

vi.mock('@/core/workflow/services/SealDossierUseCase', () => ({
  sealDossierUseCase: {
    assertMutationAllowed: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: true }),
  },
}))

describe('WorkflowReturnInvalidationService — Backward Transition Invalidation (D9, K16)', () => {
  let mockDb: any
  let service: WorkflowReturnInvalidationService

  beforeEach(() => {
    vi.clearAllMocks()

    mockDb = {
      workflow_transitions: {
        findFirst: vi.fn(),
      },
      workflow_states: {
        findMany: vi.fn(),
      },
      checklist_submission: {
        findMany: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
      checklist_requirement_rule: {
        findFirst: vi.fn(),
      },
      document_instance: {
        findMany: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
    }

    service = new WorkflowReturnInvalidationService(mockDb)
  })

  it('does not invalidate submissions or documents during forward transition', async () => {
    mockDb.workflow_transitions.findFirst.mockResolvedValueOnce({
      workflow_code: 'WF_CBA',
      from_state: 'DRAFTING',
      to_state: 'UnitVerification',
      routing_type: 'FORWARD',
      is_active: true,
    })

    mockDb.workflow_states.findMany.mockResolvedValueOnce([
      { state_code: 'DRAFTING', step_order: 1 },
      { state_code: 'UnitVerification', step_order: 2 },
    ])

    const res = await service.handlePhaseTransition({
      processInstanceId: 'pi_01',
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: 'prop_01',
      fromPhase: 'DRAFTING',
      toPhase: 'UnitVerification',
      workflowCode: 'WF_CBA',
      actorUserId: 'user_100',
    })

    expect(res.isSuccess).toBe(true)
    expect(res.value?.invalidatedSubmissions).toBe(0)
    expect(res.value?.invalidatedDocuments).toBe(0)
    expect(mockDb.checklist_submission.findMany).not.toHaveBeenCalled()
    expect(mockDb.document_instance.findMany).not.toHaveBeenCalled()
  })

  it('resets checklist submissions to PENDING and document status to DRAFT on backward transition (e.g. UnitVerification -> Drafting)', async () => {
    mockDb.workflow_transitions.findFirst.mockResolvedValueOnce({
      workflow_code: 'WF_CBA',
      from_state: 'UnitVerification',
      to_state: 'DRAFTING',
      routing_type: 'RETURN',
      is_active: true,
    })

    mockDb.workflow_states.findMany.mockResolvedValueOnce([
      { state_code: 'DRAFTING', step_order: 1 },
      { state_code: 'UnitVerification', step_order: 2 },
    ])

    mockDb.checklist_submission.findMany.mockResolvedValueOnce([
      {
        checklist_submission_id: 'sub_01',
        chk_id: 'chk_rule_01',
        checkable_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkable_id: 'prop_01',
        status: 'SUBMITTED',
        document_id: 'doc_inst_01',
        user_input: { notes: 'Verification complete' },
      },
    ])

    mockDb.checklist_requirement_rule.findFirst.mockResolvedValueOnce({
      chk_id: 'chk_rule_01',
      display_order: 2,
    })

    mockDb.document_instance.findMany.mockResolvedValueOnce([
      {
        document_instance_id: 'doc_inst_01',
        template_code: 'FORM_I',
        application_id: 'prop_01',
        status: 'COMPLETED',
        pdf_status: 'COMPLETED',
        signature_data_json: [{ sig: 'applied' }],
        form_data: { fieldA: 'val' },
      },
    ])

    const res = await service.handlePhaseTransition({
      processInstanceId: 'pi_01',
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: 'prop_01',
      fromPhase: 'UNIT_SUBMITTED',
      toPhase: 'DRAFTING',
      workflowCode: 'WF_CBA',
      actorUserId: 'actor_lead_1',
      justification: 'Returning proposal to drafting for plot discrepancy correction.',
    })

    expect(res.isSuccess).toBe(true)
    expect(res.value?.invalidatedSubmissions).toBe(1)
    expect(res.value?.invalidatedDocuments).toBe(1)

    // Verify submission update
    expect(mockDb.checklist_submission.update).toHaveBeenCalledWith({
      where: { checklist_submission_id: 'sub_01' },
      data: expect.objectContaining({
        status: 'PENDING',
        document_id: null,
        user_input: expect.objectContaining({
          notes: 'Verification complete',
          invalidated_due_to_return: 'DRAFTING',
          returned_by: 'actor_lead_1',
        }),
      }),
    })

    // Verify document instance update
    expect(mockDb.document_instance.update).toHaveBeenCalledWith({
      where: { document_instance_id: 'doc_inst_01' },
      data: expect.objectContaining({
        status: 'DRAFT',
        pdf_status: 'STALE',
        signature_data_json: [],
        form_data: expect.objectContaining({
          fieldA: 'val',
          _invalidated_due_to_return: 'DRAFTING',
          _invalidated_by: 'actor_lead_1',
        }),
      }),
    })
  })

  it('polymorphically invalidates compliance artifacts across Land Schedule, Compensation Payroll, and Form-I Claims', async () => {
    const polymorphicEntities = [
      {
        type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        id: 'prop_multi_01',
        wf: 'WF_CBA',
      },
      {
        type: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
        id: 'payroll_multi_02',
        wf: 'WF_PAYROLL',
      },
      {
        type: CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
        id: 'claim_multi_03',
        wf: 'WF_CLAIMS',
      },
      {
        type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        id: 'emp_app_multi_04',
        wf: 'WF_EMPLOYMENT',
      },
    ]

    for (const entity of polymorphicEntities) {
      vi.clearAllMocks()

      mockDb.workflow_transitions.findFirst.mockResolvedValueOnce({
        workflow_code: entity.wf,
        from_state: 'ReviewPending',
        to_state: 'DRAFTING',
        routing_type: 'RETURN',
        is_active: true,
      })

      mockDb.workflow_states.findMany.mockResolvedValueOnce([
        { state_code: 'DRAFTING', step_order: 1 },
        { state_code: 'ReviewPending', step_order: 3 },
      ])

      mockDb.checklist_submission.findMany.mockResolvedValueOnce([
        {
          checklist_submission_id: `sub_${entity.id}`,
          chk_id: 'chk_poly_1',
          checkable_type: entity.type,
          checkable_id: entity.id,
          status: 'APPROVED',
          document_id: `doc_${entity.id}`,
          user_input: {},
        },
      ])

      mockDb.checklist_requirement_rule.findFirst.mockResolvedValueOnce({
        chk_id: 'chk_poly_1',
        display_order: 2,
      })

      mockDb.document_instance.findMany.mockResolvedValueOnce([
        {
          document_instance_id: `doc_${entity.id}`,
          template_code: 'POLY_DOC',
          application_id: entity.id,
          status: 'COMPLETED',
          pdf_status: 'COMPLETED',
          signature_data_json: [{ sig: 'done' }],
          form_data: {},
        },
      ])

      const res = await service.handlePhaseTransition({
        processInstanceId: `pi_${entity.id}`,
        entityType: entity.type,
        entityId: entity.id,
        fromPhase: 'AREA_VETTING',
        toPhase: 'DRAFTING',
        workflowCode: entity.wf,
        actorUserId: 'admin_sys',
        justification: 'Returning submission to drafting for statutory artifact rectification.',
      })

      expect(res.isSuccess).toBe(true)
      expect(res.value?.invalidatedSubmissions).toBe(1)
      expect(res.value?.invalidatedDocuments).toBe(1)

      expect(mockDb.checklist_submission.update).toHaveBeenCalledWith({
        where: { checklist_submission_id: `sub_${entity.id}` },
        data: expect.objectContaining({
          status: 'PENDING',
          document_id: null,
          user_input: expect.objectContaining({
            invalidated_due_to_return: 'DRAFTING',
          }),
        }),
      })

      expect(mockDb.document_instance.update).toHaveBeenCalledWith({
        where: { document_instance_id: `doc_${entity.id}` },
        data: expect.objectContaining({
          status: 'DRAFT',
          pdf_status: 'STALE',
          signature_data_json: [],
        }),
      })
    }
  })
})

