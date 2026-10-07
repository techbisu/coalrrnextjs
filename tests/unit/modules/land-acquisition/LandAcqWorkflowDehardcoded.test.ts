import { describe, it, expect, vi, beforeEach } from 'vitest'
import { LandAcqWorkflowService } from '@/modules/land-acquisition/services/LandAcqWorkflowService'
import { clearMilestoneHooks, getMilestoneHook, registerMilestoneHook } from '@/core/workflow/interfaces/IWorkflowMilestoneHook'
import { Ok } from '@/core'
import { db } from '@/lib/db'

/**
 * Unit tests for DB-driven checklist task resolution in
 * LandAcqWorkflowService.onChecklistSatisfied() and the
 * WorkflowMilestoneHook registry (dependency inversion).
 *
 * The old behavior (hardcoded stage→checklist map + "match ANY pending
 * CHECKLIST task" catch-all) is replaced by phase-declared codes read
 * from process_step_definition.metadata_json.
 */

vi.mock('@/lib/db', () => ({
  db: {
    process_instance: {
      findFirst: vi.fn(),
    },
    process_step_definition: {
      findMany: vi.fn(),
    },
    workflow_task: {
      findFirst: vi.fn(),
    },
    acqu_mode: {
      findUnique: vi.fn(),
    },
    // initProposalWorkflow persists the BR-21 workflow_code invariant and
    // syncs current_stage_cd on the proposal row.
    acq_proposal: {
      findUnique: vi.fn(),
      update: vi.fn(async ({ where, data }: any) => ({ proposal_id: where?.proposal_id, ...data })),
    },
    process_step_group: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
  },
}))

vi.mock('@/core/workflow/TaskWorkflowEngine', () => ({
  taskWorkflowEngine: {
    completeTask: vi.fn(async () => Ok(undefined)),
    spawnPhaseTasks: vi.fn(async () => Ok({ spawned: 0 })),
    transitionPhase: vi.fn(),
    spawnAdHocTask: vi.fn(),
    getPendingTasksForUser: vi.fn(),
    canTransition: vi.fn(),
  },
}))

vi.mock('@/core/config/cache/ConfigCacheService', () => ({
  ConfigCacheService: {
    getTerminalStates: vi.fn(async () => new Set<string>(['FinalApproved', 'Published'])),
  },
}))

vi.mock('@/core/workflow/services/ProcessInstanceService', () => ({
  processInstanceService: {
    getOrCreateInstance: vi.fn(),
  },
}))

const mockedDb = db as unknown as {
  process_instance: { findFirst: ReturnType<typeof vi.fn> }
  process_step_definition: { findMany: ReturnType<typeof vi.fn> }
  workflow_task: { findFirst: ReturnType<typeof vi.fn> }
  acqu_mode: { findUnique: ReturnType<typeof vi.fn> }
  acq_proposal: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> }
  process_step_group: { findFirst: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn> }
}

describe('onChecklistSatisfied — DB-driven checklist code resolution', () => {
  let service: LandAcqWorkflowService

  beforeEach(() => {
    vi.clearAllMocks()
    service = new LandAcqWorkflowService()

    mockedDb.process_instance.findFirst.mockResolvedValue({
      id: 'inst-1',
      entity_type: 'acq_land_schedule',
      entity_id: 'prop-1',
      status: 'ACTIVE',
      current_phase: 'CBA_PREPARATION',
    })
  })

  it('completes the task whose checklist_code is declared by the current phase steps', async () => {
    mockedDb.process_step_definition.findMany.mockResolvedValue([
      { metadata_json: { checklist_code: 'CL_1' } },
    ])
    mockedDb.workflow_task.findFirst.mockResolvedValue({
      id: 'task-CL_1',
      metadata_json: { checklist_code: 'CL_1' },
    })

    const result = await service.onChecklistSatisfied('prop-1', 'CBA_PREPARATION', 42)

    expect(result.isSuccess).toBe(true)
    // The metadata filter must be restricted to the declared codes — no catch-all
    const whereArg = mockedDb.workflow_task.findFirst.mock.calls[0][0].where
    expect(whereArg.task_type).toBe('CHECKLIST')
    expect(JSON.stringify(whereArg.OR)).toContain('CL_1')
    const { taskWorkflowEngine } = await import('@/core/workflow/TaskWorkflowEngine')
    expect(taskWorkflowEngine.completeTask).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: 'task-CL_1' })
    )
  })

  it('matches any declared code in a single OR query, deriving the matched code from the task', async () => {
    mockedDb.process_step_definition.findMany.mockResolvedValue([
      { metadata_json: { checklist_code: 'CL_A' } },
      { metadata_json: { checklist_code: 'CL_B' } },
    ])
    mockedDb.workflow_task.findFirst.mockResolvedValue({
      id: 'task-CL_B',
      metadata_json: { checklist_code: 'CL_B' },
    })

    const result = await service.onChecklistSatisfied('prop-1', 'CBA_PREPARATION', 42)

    expect(result.isSuccess).toBe(true)
    expect(mockedDb.workflow_task.findFirst).toHaveBeenCalledTimes(1)
    const orArg = mockedDb.workflow_task.findFirst.mock.calls[0][0].where.OR
    expect(orArg).toHaveLength(2)
    expect(JSON.stringify(orArg)).toContain('CL_A')
    expect(JSON.stringify(orArg)).toContain('CL_B')
    const { taskWorkflowEngine } = await import('@/core/workflow/TaskWorkflowEngine')
    expect(taskWorkflowEngine.completeTask).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: 'task-CL_B',
        justification: expect.stringContaining('CL_B'),
      })
    )
  })

  it('does NOT complete an unrelated pending CHECKLIST task when no declared code matches (no catch-all)', async () => {
    mockedDb.process_step_definition.findMany.mockResolvedValue([
      { metadata_json: { checklist_code: 'CL_1' } },
    ])
    // An unrelated pending CHECKLIST task exists with a different code
    mockedDb.workflow_task.findFirst.mockResolvedValue(null)

    const { taskWorkflowEngine } = await import('@/core/workflow/TaskWorkflowEngine')
    const result = await service.onChecklistSatisfied('prop-1', 'CBA_PREPARATION', 42)

    expect(result.isSuccess).toBe(true) // soft no-op, unchanged contract
    expect(taskWorkflowEngine.completeTask).not.toHaveBeenCalled()
  })

  it('falls back to the stageCode group when instance has no current_phase yet', async () => {
    mockedDb.process_instance.findFirst.mockResolvedValue({
      id: 'inst-1',
      status: 'ACTIVE',
      current_phase: null,
    })
    mockedDb.process_step_definition.findMany.mockResolvedValue([
      { metadata_json: { checklist_code: 'CL_1' } },
    ])
    mockedDb.workflow_task.findFirst.mockResolvedValue({ id: 'task-1' })

    await service.onChecklistSatisfied('prop-1', 'DP_PREPARATION', 42)

    const whereArg = mockedDb.process_step_definition.findMany.mock.calls[0][0].where
    expect(whereArg.process_step_group.group_code.in).toEqual(['DP_PREPARATION'])
  })

  it('ignores steps whose metadata has no checklist_code', async () => {
    mockedDb.process_step_definition.findMany.mockResolvedValue([
      { metadata_json: null },
      { metadata_json: {} },
      { metadata_json: { other: 'x' } },
    ])

    const result = await service.onChecklistSatisfied('prop-1', 'CBA_PREPARATION', 42)

    expect(result.isSuccess).toBe(true)
    expect(mockedDb.workflow_task.findFirst).not.toHaveBeenCalled()
  })
})

describe('resolveInitialPhase — DB-driven via master.acqu_mode', () => {
  let service: LandAcqWorkflowService

  beforeEach(() => {
    vi.clearAllMocks()
    service = new LandAcqWorkflowService()
  })

  it('fails with NO_INITIAL_PHASE when the mode row has no initial_phase_cd (fail-loud, wrapped as Fail)', async () => {
    mockedDb.acqu_mode.findUnique.mockResolvedValue({ initial_phase_cd: null })

    // initProposalWorkflow never throws — it wraps errors via Result
    const result = await service.initProposalWorkflow('prop-1', 7, 1)

    expect(result.isSuccess).toBe(false)
    expect(String(result.error)).toMatch(/NO_INITIAL_PHASE/)
  })

  it('uses the seeded initial_phase_cd from master.acqu_mode', async () => {
    mockedDb.acqu_mode.findUnique.mockResolvedValue({ initial_phase_cd: 'CBA_PREPARATION' })
    const { processInstanceService } = await import('@/core/workflow/services/ProcessInstanceService')
    ;(processInstanceService.getOrCreateInstance as ReturnType<typeof vi.fn>).mockResolvedValue({
      isSuccess: true,
      value: { id: 'inst-9' },
    })

    await service.initProposalWorkflow('prop-1', 1, 1)

    expect(mockedDb.acqu_mode.findUnique).toHaveBeenCalledWith({
      where: { acq_mode_id: BigInt(1) },
      select: { initial_phase_cd: true },
    })
    // The DB-provided phase (not a hardcoded default) drives instance creation
    expect(processInstanceService.getOrCreateInstance).toHaveBeenCalledWith(
      'acq_land_schedule',
      'prop-1',
      'LAND_SCHEDULE',
      'CBA_PREPARATION',
      '1'
    )
  })
})

describe('WorkflowMilestoneHook registry — dependency inversion', () => {
  beforeEach(() => {
    clearMilestoneHooks()
  })

  it('returns undefined when no hook is registered for the entity type', () => {
    expect(getMilestoneHook('unknown_entity')).toBeUndefined()
  })

  it('registers and retrieves a hook by entity type', async () => {
    const calls: Array<[string, string, number]> = []
    registerMilestoneHook('proposal', {
      onMilestoneRecorded: async (entityId, milestoneCode, actorUserId) => {
        calls.push([entityId, milestoneCode, actorUserId])
        return { id: 'task-1' }
      },
    })

    const hook = getMilestoneHook('proposal')
    expect(hook).toBeDefined()

    await hook!.onMilestoneRecorded('prop-1', 'SECTION_4_NOTIFICATION', 7)
    expect(calls).toEqual([['prop-1', 'SECTION_4_NOTIFICATION', 7]])
  })

  it('re-registration is idempotent (Map semantics)', () => {
    const first = { onMilestoneRecorded: async () => undefined }
    const second = { onMilestoneRecorded: async () => undefined }
    registerMilestoneHook('proposal', first)
    registerMilestoneHook('proposal', second)
    expect(getMilestoneHook('proposal')).toBe(second)
  })
})
