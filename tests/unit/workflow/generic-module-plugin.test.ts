/**
 * tests/unit/workflow/generic-module-plugin.test.ts
 *
 * Empirical verification of the Generic Modular Workflow Engine & Plugin SPI:
 * 1. Register a new custom module plugin (FOREST_CLEARANCE) without modifying core engine.
 * 2. Validate external task verification fail-closed on FORWARD.
 * 3. Validate RETURN unblocking and onReturn hook execution.
 * 4. Verify ChecklistVerificationService and DocumentAttestationService domain decoupling.
 * 5. Strict adherence to MODULE_CODES and WORKFLOW_STATES conventions.
 */

import { describe, it, expect, vi } from 'vitest'
import { Ok } from '@/core'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { checklistFullySatisfiedGuard } from '@/core/workflow/guards/ChecklistFullySatisfiedGuard'
import type {
  FlowDefinition,
  WorkflowModulePlugin,
  GuardContext,
  GuardResult,
} from '@/core/workflow/spine/types'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ChecklistVerificationService } from '@/core/checklist/services/ChecklistVerificationService'
import { DocumentAttestationService } from '@/modules/document-engine/application/services/DocumentAttestationService'

// Custom module flow definition for a hypothetical new module: FOREST_CLEARANCE
const forestClearanceFlow: FlowDefinition = {
  flowCode: 'FOREST_CLEARANCE',
  moduleCode: 'FOREST_CLEARANCE',
  initialState: 'Draft',
  states: {
    Draft: {
      code: 'Draft',
      label: 'Proposal Formulation',
      assignedRole: 'ForestSurveyor',
      isInitial: true,
    },
    JointInspectionPending: {
      code: 'JointInspectionPending',
      label: 'Joint DFO Inspection',
      assignedRole: 'DFO',
    },
    GramSabhaConsultation: {
      code: 'GramSabhaConsultation',
      label: 'Gram Sabha Resolution',
      assignedRole: 'NodalOfficer',
    },
    Stage1Approved: {
      code: 'Stage1Approved',
      label: 'MoEFCC In-Principle Approved',
      isTerminal: true,
    },
    Rejected: {
      code: 'Rejected',
      label: 'Clearance Rejected',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'FORWARD',
      from: 'Draft',
      to: 'JointInspectionPending',
      requiredRoles: ['ForestSurveyor', 'Admin'],
      guards: ['checklistComplete'],
    },
    {
      action: 'FORWARD',
      from: 'JointInspectionPending',
      to: 'GramSabhaConsultation',
      requiredRoles: ['DFO', 'Admin'],
      guards: ['dfoJointInspectionCompleted'], // External task guard!
    },
    {
      action: 'RETURN',
      from: 'JointInspectionPending',
      to: 'Draft',
      requiredRoles: ['DFO', 'Admin'], // Returns do not require external task completion
    },
  ],
}

function createMockPrisma() {
  const processes = new Map<string, any>()
  const actions: any[] = []

  const client: any = {
    process: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const p of processes.values()) {
          if (p.entity_type === where.entity_type && p.entity_id === where.entity_id) {
            return { ...p }
          }
        }
        return null
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const p = processes.get(where.id)
        return p ? { ...p } : null
      }),
      create: vi.fn(async ({ data }: any) => {
        const id = `proc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        const record = {
          id,
          entity_type: data.entity_type,
          entity_id: data.entity_id,
          flow_code: data.flow_code,
          state: data.state,
          claimed_by: data.claimed_by ?? null,
          pending_review: data.pending_review ?? null,
          state_entered_at: new Date(),
          created_at: new Date(),
        }
        processes.set(id, record)
        return { ...record }
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = processes.get(where.id)
        if (!p) throw new Error('Process not found')
        const updated = { ...p, ...data }
        processes.set(where.id, updated)
        return { ...updated }
      }),
    },
    workflow_action: {
      create: vi.fn(async ({ data }: any) => {
        const record = {
          id: `act-${Date.now()}`,
          ...data,
          created_at: new Date(),
        }
        actions.push(record)
        return { ...record }
      }),
    },
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(client)),
    $queryRaw: vi.fn(async () => []),
  }

  return client
}

describe('Generic Modular Workflow Engine & Plugin SPI', () => {
  it('registers a custom module plugin dynamically and executes state transitions', async () => {
    const mockPrisma = createMockPrisma()
    const mockEventBus = { publish: vi.fn().mockResolvedValue(undefined) }
    const engine = new WorkflowSpineEngine({
      prisma: mockPrisma,
      eventBus: mockEventBus,
    })

    let onReturnCalled = false
    let onTransitionCalled = false

    // 1. Define custom module plugin
    const forestPlugin: WorkflowModulePlugin = {
      moduleCode: 'FOREST_CLEARANCE',
      flowCode: 'FOREST_CLEARANCE',
      flow: forestClearanceFlow,
      guards: {
        dfoJointInspectionCompleted: async (ctx: GuardContext): Promise<GuardResult> => {
          if (ctx.meta?.dfoReportSigned === true) {
            return { passed: true }
          }
          return {
            passed: false,
            reason: 'External Task Incomplete: DFO Joint Inspection Report has not been uploaded or signed',
          }
        },
      },
      onTransition: async () => {
        onTransitionCalled = true
      },
      onReturn: async () => {
        onReturnCalled = true
      },
    }

    // 2. Register plugin into engine (Zero modifications to core engine code!)
    engine.registerModule(forestPlugin)

    // 3. Create process
    const procRes = await engine.createProcess({
      entityType: 'forest_clearance',
      entityId: 'fc-1001',
      flowCode: 'FOREST_CLEARANCE',
    })
    expect(procRes.isSuccess).toBe(true)
    const proc = procRes.value!
    expect(proc.state).toBe('Draft')

    // 4. Advance from Draft to JointInspectionPending (stubbing live DB checklist guard for unit test)
    const checklistSpy = vi
      .spyOn(checklistFullySatisfiedGuard, 'checkPhaseChecklistRequirement')
      .mockResolvedValueOnce(Ok(true))

    try {
      const forward1 = await engine.route({
        processId: proc.id,
        action: 'FORWARD',
        toState: 'JointInspectionPending',
        actorId: 42,
        actorRoles: ['ForestSurveyor'],
        justification: 'Initial proposal boundaries and KML demarcations prepared for review.',
        meta: { skipChecklist: true },
      })
      expect(forward1.isSuccess).toBe(true)
      expect(forward1.value!.toState).toBe('JointInspectionPending')
      expect(onTransitionCalled).toBe(true)
    } finally {
      checklistSpy.mockRestore()
    }

    // 5. Try forward to GramSabhaConsultation WITHOUT external task completed
    const forwardBlocked = await engine.route({
      processId: proc.id,
      action: 'FORWARD',
      toState: 'GramSabhaConsultation',
      actorId: 99,
      actorRoles: ['DFO'],
      justification: 'Attempting to forward before joint inspection report signed.',
      meta: { dfoReportSigned: false },
    })
    expect(forwardBlocked.isFailure).toBe(true)
    expect(forwardBlocked.error).toContain('GUARD_BLOCKED')
    expect(forwardBlocked.error).toContain('DFO Joint Inspection Report has not been uploaded')

    // 6. Complete the external task and forward
    const forwardAllowed = await engine.route({
      processId: proc.id,
      action: 'FORWARD',
      toState: 'GramSabhaConsultation',
      actorId: 99,
      actorRoles: ['DFO'],
      justification: 'DFO field inspection completed and verified with revenue officials.',
      meta: { dfoReportSigned: true },
    })
    expect(forwardAllowed.isSuccess).toBe(true)
    expect(forwardAllowed.value!.toState).toBe('GramSabhaConsultation')

    // 7. Verify RETURN is unblocked and triggers onReturn hook
    // Reset back to JointInspectionPending for testing return
    const returnEdgeProcRes = await engine.createProcess({
      entityType: 'forest_clearance',
      entityId: 'fc-1002',
      flowCode: 'FOREST_CLEARANCE',
      initialState: 'JointInspectionPending',
    })
    const returnProc = returnEdgeProcRes.value!

    const returnRes = await engine.route({
      processId: returnProc.id,
      action: 'RETURN',
      toState: 'Draft',
      actorId: 99,
      actorRoles: ['DFO'],
      justification: 'Discrepancy in forest patch survey, returning to surveyor for realignment.',
    })
    expect(returnRes.isSuccess).toBe(true)
    expect(returnRes.value!.toState).toBe('Draft')
    expect(onReturnCalled).toBe(true)
  }, 25000)

  it('verifies ChecklistVerificationService evaluates mandatory items and DEC-18 return exemptions', async () => {
    const mockPrisma = {
      checklist_submission: {
        findMany: vi.fn(async () => [
          {
            status: 'PENDING',
            checklist_requirement_rule: {
              is_mandatory: true,
              item_label: 'Collector NOC Certificate',
            },
          },
        ]),
      },
    }

    const service = new ChecklistVerificationService(mockPrisma)

    // Check normal verification: should fail because 1 mandatory item is PENDING
    const result = await service.verifyMandatoryItems(
      MODULE_CODES.LAND_SCHEDULE,
      'entity-123',
      'INIT'
    )
    expect(result.isSatisfied).toBe(false)
    expect(result.unsatisfiedCount).toBe(1)
    expect(result.missingItems).toContain('Collector NOC Certificate')

    // Check DEC-18 exemption: RETURN action must be exempted
    const returnExempt = await service.verifyMandatoryItems(
      MODULE_CODES.LAND_SCHEDULE,
      'entity-123',
      'INIT',
      'RETURN'
    )
    expect(returnExempt.isSatisfied).toBe(true)
    expect(returnExempt.unsatisfiedCount).toBe(0)
  })

  it('verifies DocumentAttestationService checks unsigned document instances', async () => {
    const mockPrisma = {
      document_instance: {
        findMany: vi.fn(async () => [
          {
            document_instance_id: 'doc-inst-1',
            instance_id: 'doc-inst-1',
            template_code: 'FORM_IV_POSSESSION_CERT',
            status: 'PENDING_SIGNATURE',
          },
        ]),
      },
    }

    const service = new DocumentAttestationService(mockPrisma)

    const result = await service.verifyRequiredSignatures('app-456')
    expect(result.allSigned).toBe(false)
    expect(result.unsignedCount).toBe(1)
    expect(result.pendingDocuments).toContain('FORM_IV_POSSESSION_CERT')
  })
})
