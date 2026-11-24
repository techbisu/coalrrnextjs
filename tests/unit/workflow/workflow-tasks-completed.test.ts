/**
 * tests/unit/workflow/workflow-tasks-completed.test.ts
 *
 * Unit tests for capturing and compiling tasks completed by action user in Workflow Spine:
 * 1. WorkflowSpineEngine.route captures and snapshots completed tasks (checklist, milestone, attachments, gates) in meta.tasks_completed
 * 2. GetWorkflowHistoryUseCase maps tasksCompleted from meta.tasks_completed and supports dynamic fallback
 * 3. UnifiedWorkflowTimeline correctly normalizes tasksCompleted items
 */

import { describe, it, expect, vi } from 'vitest'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { GetWorkflowHistoryUseCase } from '@/application/use-cases/workflow/spine/GetWorkflowHistoryUseCase'
import type { FlowDefinition } from '@/core/workflow/spine/types'

describe('Workflow Action Tasks Completed Tracking (DEC-40)', () => {
  const sampleFlow: FlowDefinition = {
    flowCode: 'TEST_FLOW',
    moduleCode: 'TEST_MODULE',
    initialState: 'Draft',
    states: {
      Draft: { code: 'Draft', label: 'Draft' },
      Review: { code: 'Review', label: 'In Review' },
      Approved: { code: 'Approved', label: 'Approved' },
    },
    transitions: [
      {
        action: 'FORWARD',
        from: 'Draft',
        to: 'Review',
        guards: ['testGateGuard'],
      },
      {
        action: 'APPROVE',
        from: 'Review',
        to: 'Approved',
      },
    ],
  }

  const customGuards = {
    testGateGuard: vi.fn(async () => ({ passed: true })),
  }

  it('snapshots completed tasks in workflow_action.meta.tasks_completed upon routing', async () => {
    const procId = 'proc-uuid-101'
    const mockProcess = {
      id: procId,
      entity_type: 'proposal',
      entity_id: 'prop-123',
      flow_code: 'TEST_FLOW',
      state: 'Draft',
      claimed_by: null,
      state_entered_at: new Date('2026-01-01T10:00:00Z'),
      created_at: new Date('2026-01-01T10:00:00Z'),
    }

    const createdActions: any[] = []

    const mockPrisma: any = {
      $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
      $queryRaw: vi.fn(async () => [mockProcess]),
      process: {
        findUnique: vi.fn(async () => mockProcess),
        update: vi.fn(async () => mockProcess),
      },
      workflow_action: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async ({ data }: any) => {
          const record = { id: 'action-uuid-1', ...data, created_at: new Date() }
          createdActions.push(record)
          return record
        }),
      },
      checklist_submission: {
        findMany: vi.fn(async () => [
          {
            checklist_submission_id: 'sub-001',
            chk_id: 'rule-001',
            status: 'VERIFIED',
            entry_by: '101',
            entry_ts: new Date('2026-01-01T11:00:00Z'),
            checklist_requirement_rule: {
              chk_code: 'CO_LAND_CERT',
              title: 'Verified CO Land Ownership Certificate',
              description: 'Verification of Circle Officer land ownership certificate',
            },
          },
        ]),
      },
      manual_milestone: {
        findMany: vi.fn(async () => [
          {
            id: 'milestone-001',
            milestone_type: 'CMD_SANCTION_ORDER',
            authority_name: 'Chairman & Managing Director',
            reference_no: 'CMD/2026/SEC9/882',
            outcome: 'SANCTIONED',
            entry_by: '101',
            entry_ts: new Date('2026-01-01T11:15:00Z'),
          },
        ]),
      },
      file_attachment: {
        create: vi.fn(async () => ({})),
      },
    }

    const engine = new WorkflowSpineEngine({
      prisma: mockPrisma,
      flows: { TEST_FLOW: sampleFlow },
      guards: customGuards,
      eventBus: { publish: vi.fn(async () => {}) },
    })

    const routeResult = await engine.route({
      processId: procId,
      action: 'FORWARD',
      toState: 'Review',
      actorId: 101,
      actorRoles: ['unit_office'],
      justification: 'All statutory requirements and land ownership certificates have been fully vetted.',
      attachments: [
        {
          fileId: 'file-encumbrance-cert',
          fileName: '4-Signatory Encumbrance-Free Certificate.pdf',
        },
      ],
      tasksCompleted: [
        {
          id: 'custom-gate-1',
          taskType: 'CUSTOM',
          title: 'Form-CL1.1 Anti-Duplication executed',
          status: 'COMPLETED',
        },
      ],
    })

    if (routeResult.isFailure) {
      console.error('Route failure:', routeResult.error)
    }
    expect(routeResult.isSuccess).toBe(true)
    expect(createdActions.length).toBe(1)

    const createdAction = createdActions[0]
    expect(createdAction.meta).toBeDefined()
    expect(createdAction.meta.tasks_completed).toBeDefined()

    const tasks = createdAction.meta.tasks_completed
    expect(Array.isArray(tasks)).toBe(true)
    expect(tasks.length).toBeGreaterThanOrEqual(4)

    // Verify Custom Task
    const customTask = tasks.find((t: any) => t.id === 'custom-gate-1')
    expect(customTask).toBeDefined()
    expect(customTask?.title).toBe('Form-CL1.1 Anti-Duplication executed')

    // Verify Checklist Task
    const chkTask = tasks.find((t: any) => t.code === 'CO_LAND_CERT')
    expect(chkTask).toBeDefined()
    expect(chkTask?.title).toBe('Verified CO Land Ownership Certificate')
    expect(chkTask?.taskType).toBe('CHECKLIST')

    // Verify Milestone Task
    const milestoneTask = tasks.find((t: any) => t.code === 'CMD_SANCTION_ORDER')
    expect(milestoneTask).toBeDefined()
    expect(milestoneTask?.title).toContain('CMD SANCTION ORDER')
    expect(milestoneTask?.referenceNo).toBe('CMD/2026/SEC9/882')
    expect(milestoneTask?.taskType).toBe('MILESTONE')

    // Verify Document Attachment Task
    const docTask = tasks.find((t: any) => t.id === 'doc_file-encumbrance-cert')
    expect(docTask).toBeDefined()
    expect(docTask?.title).toContain('4-Signatory Encumbrance-Free Certificate.pdf')
    expect(docTask?.taskType).toBe('DOCUMENT')

    // Verify Prerequisite Gate Task
    const gateTask = tasks.find((t: any) => t.id === 'gate_testGateGuard')
    expect(gateTask).toBeDefined()
    expect(gateTask?.taskType).toBe('GATE')
  }, 15000)

  it('GetWorkflowHistoryUseCase surfaces tasksCompleted for each timeline action node', async () => {
    const procId = 'proc-uuid-202'
    const snapshottedTasks = [
      {
        id: 'chk_1',
        taskType: 'CHECKLIST',
        title: 'Verified CO Land Ownership Certificate',
        status: 'VERIFIED',
      },
      {
        id: 'doc_1',
        taskType: 'DOCUMENT',
        title: '4-Signatory Encumbrance-Free Certificate attached',
        status: 'ATTACHED',
      },
      {
        id: 'gate_1',
        taskType: 'GATE',
        title: 'Solatium 100% calculation reconciled',
        status: 'CLEARED',
      },
    ]

    const mockPrisma: any = {
      process: {
        findUnique: vi.fn(async () => ({
          id: procId,
          entity_type: 'proposal',
          entity_id: 'prop-456',
          state: 'Review',
          claimed_by: null,
        })),
      },
      workflow_action: {
        findMany: vi.fn(async () => [
          {
            id: 'action-uuid-10',
            process_id: procId,
            action: 'FORWARD',
            from_state: 'Draft',
            to_state: 'Review',
            actor_id: 101,
            justification: 'Completed statutory review and forward to area office for verification.',
            recommendation: null,
            in_reply_to: null,
            meta: {
              tasks_completed: snapshottedTasks,
            },
            created_at: new Date('2026-01-02T12:00:00Z'),
          },
        ]),
      },
      user: {
        findMany: vi.fn(async () => [
          { user_id: 101, full_name: 'Rajesh Kumar', email: 'rajesh.k@coal.in' },
        ]),
      },
      file_attachment: {
        findMany: vi.fn(async () => []),
      },
      file_record: {
        findMany: vi.fn(async () => []),
      },
    }

    const useCase = new GetWorkflowHistoryUseCase({ prisma: mockPrisma })
    const result = await useCase.execute({ processId: procId })

    expect(result.isSuccess).toBe(true)
    if (!result.isSuccess) throw new Error('Expected success')
    const history = result.value
    expect(history.length).toBe(1)

    const action = history[0]
    expect(action.actorName).toBe('Rajesh Kumar')
    expect(action.tasksCompleted).toBeDefined()
    expect(action.tasksCompleted?.length).toBe(3)
    expect(action.tasksCompleted?.[0].title).toBe('Verified CO Land Ownership Certificate')
    expect(action.tasksCompleted?.[1].title).toBe('4-Signatory Encumbrance-Free Certificate attached')
    expect(action.tasksCompleted?.[2].title).toBe('Solatium 100% calculation reconciled')
  })

  it('GetWorkflowHistoryUseCase dynamically compiles fallback tasks for legacy un-snapshotted actions', async () => {
    const procId = 'proc-uuid-legacy-303'
    const mockPrisma: any = {
      process: {
        findUnique: vi.fn(async () => ({
          id: procId,
          entity_type: 'proposal',
          entity_id: 'prop-legacy-789',
          state: 'Review',
          claimed_by: null,
        })),
      },
      workflow_action: {
        findMany: vi.fn(async () => [
          {
            id: 'legacy-action-1',
            process_id: procId,
            action: 'FORWARD',
            from_state: 'Draft',
            to_state: 'Review',
            actor_id: 101,
            justification: 'Legacy action recorded prior to snapshot feature release.',
            meta: {}, // No tasks_completed snapshot
            created_at: new Date('2026-01-01T12:00:00Z'),
          },
        ]),
      },
      user: {
        findMany: vi.fn(async () => [
          { user_id: 101, full_name: 'Anita Sharma', email: 'anita.s@coal.in' },
        ]),
      },
      checklist_submission: {
        findMany: vi.fn(async () => [
          {
            checklist_submission_id: 'legacy-sub-1',
            chk_id: 'rule-legacy-1',
            status: 'VERIFIED',
            entry_by: '101',
            updt_by: '101',
            entry_ts: new Date('2026-01-01T11:00:00Z'),
            checklist_requirement_rule: {
              chk_code: 'LEGACY_CHECKLIST',
              title: 'Legacy Statutory Verification Rule',
            },
          },
        ]),
      },
      manual_milestone: {
        findMany: vi.fn(async () => [
          {
            id: 'legacy-milestone-1',
            milestone_type: 'BOARD_SANCTION',
            authority_name: 'Board of Directors',
            reference_no: 'BOD/2026/04',
            outcome: 'APPROVED',
            entry_by: '101',
            entry_ts: new Date('2026-01-01T11:30:00Z'),
          },
        ]),
      },
      file_attachment: {
        findMany: vi.fn(async () => []),
      },
      file_record: {
        findMany: vi.fn(async () => []),
      },
    }

    const useCase = new GetWorkflowHistoryUseCase({ prisma: mockPrisma })
    const result = await useCase.execute({ processId: procId })

    expect(result.isSuccess).toBe(true)
    if (!result.isSuccess) throw new Error('Expected success')
    const history = result.value
    expect(history.length).toBe(1)

    const action = history[0]
    expect(action.tasksCompleted).toBeDefined()
    expect(action.tasksCompleted?.length).toBe(2)

    const chk = action.tasksCompleted?.find((t) => t.taskType === 'CHECKLIST')
    expect(chk).toBeDefined()
    expect(chk?.title).toBe('Legacy Statutory Verification Rule')

    const ms = action.tasksCompleted?.find((t) => t.taskType === 'MILESTONE')
    expect(ms).toBeDefined()
    expect(ms?.title).toContain('BOARD SANCTION (Ref: BOD/2026/04)')
  })

  it('invokes WorkflowModulePlugin.getCustomTasks() and snapshots module custom clearances into meta.tasks_completed', async () => {
    const procId = 'proc-plugin-custom-404'
    const mockProcess = {
      id: procId,
      entity_type: 'proposal',
      entity_id: 'prop-custom-1',
      flow_code: 'TEST_FLOW',
      state: 'Draft',
      claimed_by: null,
      state_entered_at: new Date('2026-01-01T10:00:00Z'),
      created_at: new Date('2026-01-01T10:00:00Z'),
    }

    const createdActions: any[] = []

    const mockPrisma: any = {
      $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
      $queryRaw: vi.fn(async () => []),
      process: {
        findUnique: vi.fn(async () => mockProcess),
        update: vi.fn(async () => mockProcess),
      },
      workflow_action: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async ({ data }: any) => {
          const record = { id: 'action-custom-1', ...data, created_at: new Date() }
          createdActions.push(record)
          return record
        }),
      },
      checklist_submission: {
        findMany: vi.fn(async () => []),
      },
      manual_milestone: {
        findMany: vi.fn(async () => []),
      },
    }

    const testPlugin = {
      moduleCode: 'TEST_MODULE',
      flowCode: 'TEST_FLOW',
      flow: sampleFlow,
      guards: customGuards,
      getCustomTasks: vi.fn(async () => [
        {
          id: 'br9_invariant_custom',
          taskType: 'CUSTOM' as const,
          title: 'BR-9 Golden Invariant Reconciled: B + C ≡ T across 50.0000 acres',
          status: 'RECONCILED',
        },
      ]),
    }

    const engine = new WorkflowSpineEngine({
      prisma: mockPrisma,
      flows: { TEST_FLOW: sampleFlow },
      guards: customGuards,
      plugins: [testPlugin],
      eventBus: { publish: vi.fn(async () => {}) },
    })

    const routeResult = await engine.route({
      processId: procId,
      action: 'FORWARD',
      toState: 'Review',
      actorId: 201,
      actorRoles: ['unit_office'],
      justification: 'Completed domain clearance verification and forward proposal to next review stage.',
    })

    expect(routeResult.isSuccess).toBe(true)
    expect(testPlugin.getCustomTasks).toHaveBeenCalledTimes(1)
    expect(createdActions.length).toBe(1)

    const tasks = createdActions[0].meta.tasks_completed
    expect(Array.isArray(tasks)).toBe(true)
    const customTask = tasks.find((t: any) => t.id === 'br9_invariant_custom')
    expect(customTask).toBeDefined()
    expect(customTask?.title).toBe('BR-9 Golden Invariant Reconciled: B + C ≡ T across 50.0000 acres')
    expect(customTask?.status).toBe('RECONCILED')
  })
})
